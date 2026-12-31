import { describe, expect, it } from 'vitest';
import { parse, serialize, getValue, getComponents, findSegments, Hl7ParseError } from './parser';
import { toFhir } from './fhir';
import { anonymize } from './anonymize';
import { validate } from './validate';
import { toFhirDateTime, toFhirDate } from './datetime';
import { SAMPLES } from '../samples';
import { encodeShare, decodeShare } from '../share';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.text;
const seqIds = () => { let i = 0; return () => `id-${++i}`; };

describe('parser', () => {
  it('reads delimiters and MSH numbering', () => {
    const m = parse(sample('adt-a01'));
    const msh = m.segments[0];
    expect(getValue(msh, 1)).toBe('|');
    expect(getValue(msh, 2)).toBe('^~\\&');
    expect(getValue(msh, 3)).toBe('REGADT');
    expect(getValue(msh, 9, 1)).toBe('ADT');
    expect(getValue(msh, 9, 2)).toBe('A01');
    expect(getValue(msh, 12)).toBe('2.5');
  });

  it('handles repetitions and components', () => {
    const pid = findSegments(parse(sample('adt-a01')), 'PID')[0];
    expect(getComponents(pid, 3, 0)).toEqual(['100234567', '', '', 'CITYGEN', 'MR']);
    expect(getValue(pid, 3, 1, 1, 1)).toBe('55512345678');
    expect(getComponents(pid, 5)).toEqual(['Yilmaz', 'Ayse', 'Nur', '', 'Mrs.']);
  });

  it('accepts \\n, \\r\\n, MLLP framing and blank lines', () => {
    const text = `\x0bMSH|^~\\&|A|B|C|D|20260101||ADT^A08|1|P|2.5\r\n\r\nPID|1||42\n\x1c\r`;
    const m = parse(text);
    expect(m.segments.map((s) => s.name)).toEqual(['MSH', 'PID']);
    expect(getValue(m.segments[1], 3)).toBe('42');
  });

  it('unescapes and re-escapes', () => {
    const m = parse('MSH|^~\\&|A\nNTE|1||Tom \\T\\ Jerry \\F\\ 50\\S\\50 \\E\\ ok\\.br\\next \\X41\\');
    expect(getValue(m.segments[1], 3)).toBe('Tom & Jerry | 50^50 \\ ok\nnext A');
    expect(serialize(m)).toBe('MSH|^~\\&|A\rNTE|1||Tom \\T\\ Jerry \\F\\ 50\\S\\50 \\E\\ ok\\.br\\next A');
  });

  it('round-trips every sample', () => {
    for (const s of SAMPLES) {
      const once = serialize(parse(s.text));
      expect(serialize(parse(once))).toBe(once);
      expect(once).toBe(s.text);
    }
  });

  it('supports non-standard delimiters', () => {
    const m = parse('MSH#$*!@#APP\nPID#1##123$$$HOSP*456');
    expect(m.delimiters).toMatchObject({ field: '#', component: '$', repetition: '*', escape: '!', subcomponent: '@' });
    expect(getValue(m.segments[1], 3, 4)).toBe('HOSP');
    expect(getValue(m.segments[1], 3, 1, 1, 1)).toBe('456');
  });

  it('rejects input without MSH', () => {
    expect(() => parse('PID|1')).toThrow(Hl7ParseError);
    expect(() => parse('   ')).toThrow(Hl7ParseError);
  });
});

describe('datetime', () => {
  it('converts precision and zones', () => {
    expect(toFhirDateTime('2026')?.value).toBe('2026');
    expect(toFhirDateTime('20261229')?.value).toBe('2026-12-29');
    expect(toFhirDateTime('202612291030+0300')?.value).toBe('2026-12-29T10:30:00+03:00');
    expect(toFhirDateTime('20261229103015.25-0500')?.value).toBe('2026-12-29T10:30:15.25-05:00');
    const noZone = toFhirDateTime('20261229103015');
    expect(noZone?.value).toBe('2026-12-29T10:30:15Z');
    expect(noZone?.note).toMatch(/no time zone/);
    expect(toFhirDate('19780412')).toBe('1978-04-12');
  });
  it('rejects garbage', () => {
    expect(toFhirDateTime('2026-12-29')).toBeNull();
    expect(toFhirDateTime('20261329')).toBeNull();
  });
});

describe('FHIR conversion', () => {
  it('maps ADT^A01 to Patient, Encounter, AllergyIntolerance, Condition', () => {
    const { bundle, notes } = toFhir(parse(sample('adt-a01')), { newId: seqIds() });
    const res = (bundle.entry as { resource: Record<string, any> }[]).map((e) => e.resource);
    const types = res.map((r) => r.resourceType);
    expect(types).toEqual(['Patient', 'Encounter', 'AllergyIntolerance', 'Condition']);

    const patient = res[0];
    expect(patient.name[0]).toEqual({ family: 'Yilmaz', given: ['Ayse', 'Nur'], prefix: ['Mrs.'] });
    expect(patient.gender).toBe('female');
    expect(patient.birthDate).toBe('1978-04-12');
    expect(patient.identifier).toHaveLength(2);
    expect(patient.identifier[0]).toMatchObject({ value: '100234567', assigner: { display: 'CITYGEN' } });
    expect(patient.address[0]).toMatchObject({ city: 'Istanbul', postalCode: '34000', country: 'TR' });
    expect(patient.telecom[0]).toMatchObject({ system: 'phone', value: '+90 212 5550101', use: 'home' });

    const enc = res[1];
    expect(enc.class.code).toBe('IMP');
    expect(enc.status).toBe('in-progress');
    expect(enc.period.start).toBe('2026-12-29T08:00:00+03:00');
    expect(enc.location[0].location.display).toBe('ICU / 04 / B (CITYGEN)');
    expect(enc.participant[0].individual.display).toBe('Dr. Deniz Kaya');
    expect(enc.subject.reference).toBe('urn:uuid:id-1');

    expect(res[2]).toMatchObject({ category: ['medication'], criticality: 'high' });
    expect(res[3].code.coding[0]).toMatchObject({ system: 'http://hl7.org/fhir/sid/icd-10', code: 'J18.9' });
    expect(notes).toEqual(['Not converted: NK1.']);
  });

  it('maps ORU lab results with quantities, ranges, interpretation and report', () => {
    const { bundle } = toFhir(parse(sample('oru-lab')), { newId: seqIds() });
    const res = (bundle.entry as { resource: Record<string, any> }[]).map((e) => e.resource);
    const obs = res.filter((r) => r.resourceType === 'Observation');
    expect(obs).toHaveLength(4);
    expect(obs[0].code.coding[0]).toMatchObject({ system: 'http://loinc.org', code: '6690-2' });
    expect(obs[0].valueQuantity).toEqual({ value: 14.2, unit: '10*3/uL', system: 'http://unitsofmeasure.org', code: '10*3/uL' });
    expect(obs[0].referenceRange[0].low.value).toBe(4);
    expect(obs[0].referenceRange[0].high.value).toBe(11);
    expect(obs[0].interpretation[0].coding[0].code).toBe('H');
    expect(obs[0].effectiveDateTime).toBe('2026-12-29T09:30:00+03:00'); // from OBR-7
    expect(obs[3].valueString).toBe('>90');

    const report = res.find((r) => r.resourceType === 'DiagnosticReport')!;
    expect(report.status).toBe('final');
    expect(report.result).toHaveLength(4);
    expect(report.issued).toBe('2026-12-29T10:14:00+03:00');
  });

  it('keeps device identity and MDC codes for bedside vitals', () => {
    const { bundle } = toFhir(parse(sample('oru-icu')), { newId: seqIds() });
    const obs = (bundle.entry as { resource: Record<string, any> }[]).map((e) => e.resource).filter((r) => r.resourceType === 'Observation');
    expect(obs).toHaveLength(6);
    expect(obs[0].code.coding[0]).toMatchObject({ system: 'urn:iso:std:iso:11073:10101', code: '147842' });
    expect(obs[0].device).toEqual({ display: 'MON-ICU04-B' });
    expect(obs[3].valueQuantity).toMatchObject({ value: 96, unit: 'mmHg', code: 'mm[Hg]' });
  });

  it('does not invent UCUM when units have no coding system', () => {
    const { bundle } = toFhir(parse('MSH|^~\\&|A|B|C|D|20260101||ORU^R01|1|P|2.5\rPID|1||1||X^Y\rOBX|1|NM|1^HR||80|bpm|||||F'), { newId: seqIds() });
    const obs = (bundle.entry as { resource: Record<string, any> }[])[1].resource;
    expect(obs.valueQuantity).toEqual({ value: 80, unit: 'bpm' });
  });
});

describe('anonymize', () => {
  it('replaces identifiers consistently and keeps clinical data', () => {
    const src = parse(sample('adt-a01') + '\rMRG|100234567^^^CITYGEN^MR');
    const { message, replaced } = anonymize(src, { salt: 'test' });
    const pid = findSegments(message, 'PID')[0];
    const mrg = findSegments(message, 'MRG')[0];

    expect(replaced).toBeGreaterThan(8);
    expect(getValue(pid, 5, 1)).not.toBe('Yilmaz');
    expect(getValue(pid, 3)).not.toBe('100234567');
    expect(getValue(pid, 3)).toMatch(/^\d{9}$/);           // shape preserved
    expect(getValue(mrg, 1)).toBe(getValue(pid, 3));        // consistency across segments
    expect(getValue(pid, 3, 4)).toBe('CITYGEN');            // assigning authority kept
    expect(getValue(pid, 7)).toBe('1978');                  // DOB -> year
    expect(getValue(pid, 8)).toBe('F');                     // clinical/demographic codes kept
    expect(getValue(pid, 11, 3)).toBe('Istanbul');          // city kept, street replaced
    expect(getValue(pid, 11, 1)).not.toContain('Ataturk');
    expect(findSegments(message, 'DG1')[0].fields[2].repetitions[0][0][0]).toBe('J18.9');
  });

  it('is deterministic for a given salt and does not mutate the input', () => {
    const src = parse(sample('adt-a01'));
    const before = serialize(src);
    const a = serialize(anonymize(src, { salt: 's1' }).message);
    const b = serialize(anonymize(src, { salt: 's1' }).message);
    const c = serialize(anonymize(src, { salt: 's2' }).message);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(serialize(src)).toBe(before);
  });

  it('only touches clinicians when asked', () => {
    const src = parse(sample('adt-a01'));
    expect(getValue(findSegments(anonymize(src, { salt: 'x' }).message, 'PV1')[0], 7, 2)).toBe('Kaya');
    expect(getValue(findSegments(anonymize(src, { salt: 'x', includeProviders: true }).message, 'PV1')[0], 7, 2)).not.toBe('Kaya');
  });

  it('flags free text for review', () => {
    const { reviewLines } = anonymize(parse(sample('oru-lab')), { salt: 'x' });
    expect(reviewLines).toContain(9); // NTE line
  });
});

describe('validate', () => {
  it('finds no errors in the clean samples', () => {
    for (const id of ['adt-a01', 'oru-lab', 'oru-icu']) {
      const errors = validate(parse(sample(id))).filter((i) => i.severity === 'error');
      expect(errors, id).toEqual([]);
    }
  });

  it('explains what is wrong with the broken sample', () => {
    const issues = validate(parse(sample('broken')));
    const at = (loc: string) => issues.filter((i) => i.location === loc).map((i) => i.severity);
    expect(at('MSH-7')).toContain('error');      // ISO date instead of HL7 TS
    expect(at('PID-3')).toContain('error');      // required
    expect(at('PID-7')).toContain('error');      // Feb 31
    expect(at('PID-8')).toContain('warning');    // sex "Q"
    expect(at('OBX-5')).toContain('error');      // "ninety" as NM
    expect(at('OBX-2')).toContain('error');      // value without type
    expect(at('OBX-1')).toContain('warning');    // set id 3 after 1
    expect(issues.some((i) => i.message.includes('ZXY'))).toBe(true);
  });
});

describe('share links', () => {
  it('round-trips through the URL fragment encoding', async () => {
    const text = sample('oru-icu');
    const enc = await encodeShare(text);
    expect(enc).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(enc.length).toBeLessThan(text.length);
    expect(await decodeShare(enc)).toBe(text);
  });
});
