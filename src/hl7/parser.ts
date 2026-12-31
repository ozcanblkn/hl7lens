/**
 * HL7 v2.x parser and serializer.
 *
 * Model: message -> segments -> fields -> repetitions -> components -> subcomponents.
 * Values are stored unescaped; the serializer escapes them again, so
 * parse(serialize(parse(x))) is stable.
 */

export interface Delimiters {
  field: string;
  component: string;
  repetition: string;
  escape: string;
  subcomponent: string;
}

/** repetitions[r][c][s] — all indexes 0-based. */
export type Repetitions = string[][][];

export interface Hl7Field {
  /** HL7 field number (1-based, e.g. PID-5 => 5). */
  index: number;
  repetitions: Repetitions;
  /** True for MSH-1 / MSH-2, which are never split or escaped. */
  literal?: boolean;
}

export interface Hl7Segment {
  name: string;
  /** 0-based line number in the source text. */
  line: number;
  /** fields[i] is field number i+1. */
  fields: Hl7Field[];
}

export interface Hl7Message {
  delimiters: Delimiters;
  segments: Hl7Segment[];
}

export class Hl7ParseError extends Error {}

export const DEFAULT_DELIMITERS: Delimiters = {
  field: '|',
  component: '^',
  repetition: '~',
  escape: '\\',
  subcomponent: '&',
};

/** Strip MLLP framing bytes and split into non-empty segment lines. */
function splitLines(text: string): string[] {
  return text
    .replace(/[\x0b\x1c]/g, '')
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.length > 0);
}

function readDelimiters(firstLine: string): Delimiters {
  if (!/^(MSH|FHS|BHS)/.test(firstLine)) {
    throw new Hl7ParseError('Message must start with an MSH segment.');
  }
  if (firstLine.length < 8) {
    throw new Hl7ParseError('MSH segment is too short to contain encoding characters.');
  }
  const field = firstLine[3];
  const enc = firstLine.slice(4).split(field)[0];
  return {
    field,
    component: enc[0] ?? DEFAULT_DELIMITERS.component,
    repetition: enc[1] ?? DEFAULT_DELIMITERS.repetition,
    escape: enc[2] ?? DEFAULT_DELIMITERS.escape,
    subcomponent: enc[3] ?? DEFAULT_DELIMITERS.subcomponent,
  };
}

export function unescapeValue(value: string, d: Delimiters): string {
  if (!value.includes(d.escape)) return value;
  const e = d.escape.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${e}([^${e}]*)${e}`, 'g');
  return value.replace(re, (whole, seq: string) => {
    switch (seq) {
      case 'F': return d.field;
      case 'S': return d.component;
      case 'R': return d.repetition;
      case 'E': return d.escape;
      case 'T': return d.subcomponent;
      case '.br': return '\n';
    }
    if (/^X[0-9A-Fa-f]+$/.test(seq) && seq.length % 2 === 1) {
      const hex = seq.slice(1);
      let out = '';
      for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      return out;
    }
    return whole; // unknown sequence (e.g. \H\ highlighting) is kept verbatim
  });
}

export function escapeValue(value: string, d: Delimiters): string {
  let out = '';
  for (const ch of value) {
    if (ch === d.escape) out += `${d.escape}E${d.escape}`;
    else if (ch === d.field) out += `${d.escape}F${d.escape}`;
    else if (ch === d.component) out += `${d.escape}S${d.escape}`;
    else if (ch === d.repetition) out += `${d.escape}R${d.escape}`;
    else if (ch === d.subcomponent) out += `${d.escape}T${d.escape}`;
    else if (ch === '\n') out += `${d.escape}.br${d.escape}`;
    else out += ch;
  }
  return out;
}

function parseField(raw: string, index: number, d: Delimiters): Hl7Field {
  const repetitions = raw.split(d.repetition).map((rep) =>
    rep.split(d.component).map((comp) => comp.split(d.subcomponent).map((s) => unescapeValue(s, d))),
  );
  return { index, repetitions };
}

export function parse(text: string): Hl7Message {
  const lines = splitLines(text);
  if (lines.length === 0) throw new Hl7ParseError('Input is empty.');
  const d = readDelimiters(lines[0]);

  const segments: Hl7Segment[] = lines.map((line, lineNo) => {
    const parts = line.split(d.field);
    const name = parts[0];
    const fields: Hl7Field[] = [];
    if (name === 'MSH' || name === 'FHS' || name === 'BHS') {
      fields.push({ index: 1, repetitions: [[[d.field]]], literal: true });
      fields.push({ index: 2, repetitions: [[[parts[1] ?? '']]], literal: true });
      for (let i = 2; i < parts.length; i++) fields.push(parseField(parts[i], i + 1, d));
    } else {
      for (let i = 1; i < parts.length; i++) fields.push(parseField(parts[i], i, d));
    }
    return { name, line: lineNo, fields };
  });

  return { delimiters: d, segments };
}

export function serializeField(f: Hl7Field, d: Delimiters): string {
  if (f.literal) return f.repetitions[0][0][0];
  return f.repetitions
    .map((rep) => rep.map((comp) => comp.map((s) => escapeValue(s, d)).join(d.subcomponent)).join(d.component))
    .join(d.repetition);
}

export function serialize(msg: Hl7Message, segmentSeparator = '\r'): string {
  const d = msg.delimiters;
  return msg.segments
    .map((seg) => {
      const isHeader = seg.name === 'MSH' || seg.name === 'FHS' || seg.name === 'BHS';
      const fields = isHeader ? seg.fields.slice(1) : seg.fields; // MSH-1 *is* the separator
      const body = fields.map((f) => serializeField(f, d)).join(d.field);
      return isHeader ? `${seg.name}${d.field}${body}` : fields.length ? `${seg.name}${d.field}${body}` : seg.name;
    })
    .join(segmentSeparator);
}

// ---------- accessors ----------

export function findSegments(msg: Hl7Message, name: string): Hl7Segment[] {
  return msg.segments.filter((s) => s.name === name);
}

export function getField(seg: Hl7Segment | undefined, field: number): Hl7Field | undefined {
  return seg?.fields[field - 1];
}

/** Get a single value. component/sub are 1-based, rep is 0-based. */
export function getValue(seg: Hl7Segment | undefined, field: number, component = 1, sub = 1, rep = 0): string {
  return getField(seg, field)?.repetitions[rep]?.[component - 1]?.[sub - 1] ?? '';
}

/** Get the components (first subcomponent of each) of one repetition. */
export function getComponents(seg: Hl7Segment | undefined, field: number, rep = 0): string[] {
  return (getField(seg, field)?.repetitions[rep] ?? []).map((c) => c[0] ?? '');
}

export function getRepetitionCount(seg: Hl7Segment | undefined, field: number): number {
  const f = getField(seg, field);
  if (!f) return 0;
  return f.repetitions.filter((r) => r.some((c) => c.some((s) => s !== ''))).length;
}

/** Set a value, growing the structure as needed. component/sub 1-based, rep 0-based. */
export function setValue(seg: Hl7Segment, field: number, value: string, component = 1, sub = 1, rep = 0): void {
  while (seg.fields.length < field) seg.fields.push({ index: seg.fields.length + 1, repetitions: [[['']]] });
  const f = seg.fields[field - 1];
  while (f.repetitions.length <= rep) f.repetitions.push([['']]);
  const r = f.repetitions[rep];
  while (r.length < component) r.push(['']);
  const c = r[component - 1];
  while (c.length < sub) c.push('');
  c[sub - 1] = value;
}

/** Flatten a field to readable text (components joined by ^, repetitions by ~). */
export function fieldText(f: Hl7Field | undefined, d: Delimiters): string {
  return f ? serializeField(f, d) : '';
}
