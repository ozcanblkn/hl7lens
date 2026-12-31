import { describe, expect, it } from 'vitest';
import { parse, getValue, findSegments } from './parser';
import { analyze, locate, rangeOf, detectDelimiters } from './locate';
import { parsePath, search, formatPath } from './search';
import { extractResults, flagLevel } from './results';
import { diffMessages } from './diff';
import { splitBatch, messagesOf, joinBatch } from './batch';
import { generateMessage, GENERATED_TYPES } from './generate';
import { buildAck } from './ack';
import { snippets, pythonKey } from './snippets';
import { validate } from './validate';
import { SAMPLES } from '../samples';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.text.replace(/\r/g, '\n');
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

describe('locate (offset ↔ field path)', () => {
  const text = 'MSH|^~\\&|APP|FAC\nPID|1||123^^^H^MR~456||Doe^Jane&Q';
  const a = analyze(text);

  it('maps offsets to fields, MSH numbering included', () => {
    expect(locate(a, text.indexOf('APP') + 1)).toMatchObject({ segment: 'MSH', field: 3, line: 0 });
    expect(locate(a, 3)).toMatchObject({ segment: 'MSH', field: 0 }); // on the name / boundary
    expect(locate(a, 5)).toMatchObject({ segment: 'MSH', field: 2 });
    expect(locate(a, text.indexOf('Doe') + 1)).toMatchObject({ segment: 'PID', field: 5, comp: 1, line: 1 });
    expect(locate(a, text.indexOf('Q'))).toMatchObject({ field: 5, comp: 2, sub: 2 });
    expect(locate(a, text.indexOf('456') + 1)).toMatchObject({ field: 3, rep: 1, comp: 1 });
    expect(locate(a, text.indexOf('MR') + 1)).toMatchObject({ field: 3, rep: 0, comp: 5 });
  });

  it('returns field ranges', () => {
    const [s, e] = rangeOf(a, 1, 3)!;
    expect(text.slice(s, e)).toBe('123^^^H^MR~456');
    const [s2, e2] = rangeOf(a, 1, 5, 0, 2)!;
    expect(text.slice(s2, e2)).toBe('Jane&Q');
    expect(rangeOf(a, 1, 9)).toBeNull();
  });

  it('skips blank lines and MLLP bytes like the parser', () => {
    const t = '\x0bMSH|^~\\&|A\r\n\r\nPID|1||42\x1c\r';
    const an = analyze(t);
    expect(an.lines.map((l) => l.segment)).toEqual(['MSH', 'PID']);
    expect(locate(an, t.indexOf('42'))).toMatchObject({ segment: 'PID', line: 1, field: 3 });
  });

  it('tokenizes separators and escapes', () => {
    const an = analyze('MSH|^~\\&|A\nNTE|1||a\\T\\b^c');
    const kinds = an.lines[1].tokens.map((t) => t.kind);
    expect(kinds).toEqual(['seg', 'fs', 'fs', 'fs', 'esc', 'cs']);
    expect(detectDelimiters('MSH#$*!@#X').component).toBe('$');
  });
});

describe('search', () => {
  const msg = parse(sample('oru-lab'));
  it('parses paths in several notations', () => {
    expect(parsePath('PID-5.1')).toEqual({ segment: 'PID', field: 5, comp: 1, occurrence: undefined, rep: undefined, sub: undefined });
    expect(parsePath('OBX[2]-5')).toMatchObject({ segment: 'OBX', occurrence: 2, field: 5 });
    expect(parsePath('pid-3[2].1')).toMatchObject({ segment: 'PID', field: 3, rep: 1, comp: 1 });
    expect(parsePath('PID-5-1')).toMatchObject({ field: 5, comp: 1 });
    expect(parsePath('age')).toBeNull();
    expect(parsePath('birth date')).toBeNull();
    expect(formatPath({ segment: 'OBX', occurrence: 2, field: 5, comp: 1 })).toBe('OBX[2]-5.1');
  });
  it('jumps to a path', () => {
    const hits = search(msg, 'OBX[2]-5');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ segment: 'OBX', field: 5, line: 6 });
    expect(search(msg, 'OBX-5')).toHaveLength(4);
  });
  it('finds by field name and by value', () => {
    expect(search(msg, 'birth')[0]).toMatchObject({ segment: 'PID', field: 7, reason: 'name' });
    expect(search(msg, 'yilmaz')[0]).toMatchObject({ segment: 'PID', field: 5, comp: 1, reason: 'value' });
    expect(search(msg, 'zzzz')).toEqual([]);
  });
});

describe('results table', () => {
  it('extracts one row per OBX with flags', () => {
    const rows = extractResults(parse(sample('oru-lab')));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ code: '6690-2', value: '14.2', units: '10*3/uL', range: '4.0-11.0', flag: 'H', level: 'high', status: 'F', panel: 'CBC panel - Blood by Automated count' });
    expect(rows[3]).toMatchObject({ value: '>90', level: 'critical' });
    const icu = extractResults(parse(sample('oru-icu')));
    expect(icu[5]).toMatchObject({ name: 'MDC_TEMP_BODY', units: 'Cel', device: 'MON-ICU04-B', time: '20261229120000+0300' });
  });
  it('classifies flags', () => {
    expect(['N', 'L', 'H', 'LL', 'A', ''].map(flagLevel)).toEqual(['normal', 'low', 'high', 'critical', 'abnormal', 'none']);
  });
});

describe('diff', () => {
  const a = parse('MSH|^~\\&|A|B|C|D|20260101||ORU^R01|1|P|2.5\nPID|1||42||Doe^Jane\nOBX|1|NM|HR||80\nOBX|2|NM|RR||16');
  const b = parse('MSH|^~\\&|A|B|C|D|20260102||ORU^R01|2|P|2.5\nPID|1||42||Doe^Janet|||F\nOBX|1|NM|HR||80\nOBX|2|NM|RR||18');
  it('reports changed, added and removed fields aligned by occurrence', () => {
    const d = diffMessages(a, b);
    const paths = d.map((x) => `${x.kind}:${x.path}`);
    expect(paths).toEqual(['changed:MSH-7', 'changed:MSH-10', 'changed:PID-5.2', 'added:PID-8', 'changed:OBX[2]-5']);
    expect(d.find((x) => x.path === 'OBX[2]-5')).toMatchObject({ left: '16', right: '18' });
  });
  it('can ignore MSH-7 and MSH-10', () => {
    const d = diffMessages(a, b, { ignore: ['MSH-7', 'MSH-10'] });
    expect(d.map((x) => x.path)).toEqual(['PID-5.2', 'PID-8', 'OBX[2]-5']);
    const r = diffMessages(b, a, { ignore: ['MSH-7', 'MSH-10'] });
    expect(r.find((x) => x.path === 'PID-8')?.kind).toBe('removed');
  });
  it('reports a whole missing segment once', () => {
    const c = parse('MSH|^~\\&|A|B|C|D|20260101||ORU^R01|1|P|2.5\nPID|1||42||Doe^Jane\nOBX|1|NM|HR||80');
    const d = diffMessages(a, c, { ignore: ['MSH-7', 'MSH-10'] });
    expect(d).toEqual([expect.objectContaining({ kind: 'removed', path: 'OBX[2]', field: 0, left: 'OBX|2|NM|RR||16', leftLine: 3 })]);
    expect(diffMessages(c, a)[0]).toMatchObject({ kind: 'added', path: 'OBX[2]', right: 'OBX|2|NM|RR||16' });
  });
  it('identical messages have no diff', () => {
    expect(diffMessages(a, parse('MSH|^~\\&|A|B|C|D|20260101||ORU^R01|1|P|2.5\r\nPID|1||42||Doe^Jane\nOBX|1|NM|HR||80\nOBX|2|NM|RR||16'))).toEqual([]);
  });
});

describe('batch', () => {
  it('splits back-to-back messages and FHS/BHS wrappers', () => {
    const text = 'FHS|^~\\&|A\nBHS|^~\\&|A\nMSH|^~\\&|A|||||||1\nPID|1\n\nMSH|^~\\&|A|||||||2\nPID|2\nOBX|1\nBTS|2\nFTS|1';
    const parts = splitBatch(text);
    expect(parts.map((p) => p.kind)).toEqual(['wrapper', 'wrapper', 'message', 'message', 'wrapper', 'wrapper']);
    const msgs = messagesOf(parts);
    expect(msgs[1]).toMatchObject({ firstLine: 4, lineCount: 3 });
    expect(getValue(parse(msgs[1].text).segments[0], 10)).toBe('2');
    expect(joinBatch(parts)).toBe(text.replace('\n\n', '\n'));
  });
  it('a single message is one part', () => {
    expect(messagesOf(splitBatch(sample('adt-a01')))).toHaveLength(1);
  });
});

describe('generator', () => {
  it('produces valid, parseable messages of each type', () => {
    for (const t of GENERATED_TYPES) {
      const text = generateMessage(t, { rng: seeded(7), now: new Date(Date.UTC(2026, 11, 30, 9, 0, 0)) });
      const msg = parse(text);
      const msh = msg.segments[0];
      expect(`${getValue(msh, 9, 1)}^${getValue(msh, 9, 2)}`).toBe(t);
      expect(validate(msg).filter((i) => i.severity === 'error')).toEqual([]);
      if (t === 'ORU^R01') expect(extractResults(msg).length).toBeGreaterThanOrEqual(4);
      if (t === 'ADT^A03') expect(getValue(findSegments(msg, 'PV1')[0], 45)).toBe('20261230090000+0000');
    }
  });
  it('passes validation without warnings across many seeds', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const t of GENERATED_TYPES) {
        const issues = validate(parse(generateMessage(t, { rng: seeded(seed) }))).filter((i) => i.severity !== 'info');
        expect(issues, `${t} seed ${seed}`).toEqual([]);
      }
    }
  });
  it('is different on each call', () => {
    expect(generateMessage('ADT^A01')).not.toBe(generateMessage('ADT^A01'));
  });
});

describe('ACK', () => {
  it('swaps sender/receiver and echoes the control id', () => {
    const msg = parse(sample('adt-a01'));
    const ack = parse(buildAck(msg, { code: 'AE', text: 'Bad | PID', controlId: 'X9', now: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) }));
    const [msh, msa] = ack.segments;
    expect([getValue(msh, 3), getValue(msh, 4), getValue(msh, 5), getValue(msh, 6)]).toEqual(['EMR', 'CITYGEN', 'REGADT', 'CITYGEN']);
    expect(`${getValue(msh, 9, 1)}^${getValue(msh, 9, 2)}`).toBe('ACK^A01');
    expect(getValue(msh, 7)).toBe('20260102030405+0000');
    expect(getValue(msh, 10)).toBe('X9');
    expect(getValue(msh, 12)).toBe('2.5');
    expect(msa.name).toBe('MSA');
    expect([getValue(msa, 1), getValue(msa, 2), getValue(msa, 3)]).toEqual(['AE', 'MSG00001', 'Bad | PID']);
  });
});

describe('snippets', () => {
  it('builds Terser and python-hl7 paths', () => {
    const s = snippets({ segment: 'PID', occurrence: 1, field: 5, comp: 1 });
    expect(s.find((x) => x.id === 'nhapi')!.code).toContain('terser.Get("/.PID-5-1")');
    expect(s.find((x) => x.id === 'hapi')!.code).toContain('terser.get("/.PID-5-1")');
    expect(s.find((x) => x.id === 'python')!.code).toContain('msg["PID.F5.R1.C1"]');
    expect(s.find((x) => x.id === 'hl7lens')!.code).toContain("getValue(findSegments(msg, 'PID')[0], 5, 1)");
    expect(pythonKey({ segment: 'OBX', occurrence: 2, field: 5 })).toBe('OBX2.F5');
    expect(pythonKey({ segment: 'PID', occurrence: 1, field: 3, rep: 1, comp: 1 })).toBe('PID.F3.R2.C1');
    const rep = snippets({ segment: 'PID', occurrence: 1, field: 3, rep: 1, comp: 4, sub: 2 });
    expect(rep[0].code).toContain('"/.PID-3(1)-4-2"');
    expect(snippets({ segment: 'OBX', occurrence: 3, field: 5 })[0].code).toContain('terser.Get("/.OBSERVATION(2)/OBX-5")');
    expect(snippets({ segment: 'NK1', occurrence: 2, field: 2, comp: 1 })[1].code).toContain('terser.get("/.NK1(1)-2-1")');
    expect(rep[3].code).toContain('getValue(findSegments(msg, \'PID\')[0], 3, 4, 2, 1)');
  });
});
