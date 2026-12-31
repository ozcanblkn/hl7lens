/**
 * Field-level diff of two HL7 messages. Segments are aligned by name + occurrence
 * (2nd OBX in A vs 2nd OBX in B); values are compared per component/subcomponent.
 */
import { serializeField, type Hl7Message } from './parser';

export type DiffKind = 'added' | 'removed' | 'changed';

export interface DiffEntry {
  kind: DiffKind;
  segment: string;
  occurrence: number;
  field: number;
  rep: number;
  comp: number;
  sub: number;
  /** Human path, e.g. "OBX[2]-5" or "PID-5.1". */
  path: string;
  left: string;
  right: string;
  leftLine?: number;
  rightLine?: number;
}

export interface DiffOptions {
  /** Field paths to ignore in any occurrence, e.g. ["MSH-7", "MSH-10"]. */
  ignore?: string[];
}

interface Cell {
  segment: string;
  occurrence: number;
  field: number;
  rep: number;
  comp: number;
  sub: number;
  value: string;
  line: number;
  order: number;
}

interface Flat {
  cells: Map<string, Cell>;
  /** "OBX[2]" -> segment text, line and order */
  segments: Map<string, { segment: string; occurrence: number; text: string; line: number; order: number }>;
}

function flatten(msg: Hl7Message): Flat {
  const out = new Map<string, Cell>();
  const segments: Flat['segments'] = new Map();
  const seen = new Map<string, number>();
  let order = 0;
  for (const seg of msg.segments) {
    const occurrence = (seen.get(seg.name) ?? 0) + 1;
    seen.set(seg.name, occurrence);
    const text = [seg.name, ...seg.fields.slice(seg.name === 'MSH' ? 1 : 0).map((f) => serializeField(f, msg.delimiters))].join(msg.delimiters.field);
    segments.set(`${seg.name}[${occurrence}]`, { segment: seg.name, occurrence, text, line: seg.line, order });
    for (const f of seg.fields) {
      f.repetitions.forEach((rep, r) =>
        rep.forEach((comp, c) =>
          comp.forEach((value, s) => {
            if (!value) return;
            const key = `${seg.name}[${occurrence}]-${f.index}(${r})-${c + 1}.${s + 1}`;
            out.set(key, { segment: seg.name, occurrence, field: f.index, rep: r, comp: c + 1, sub: s + 1, value, line: seg.line, order: order++ });
          }),
        ),
      );
    }
  }
  return { cells: out, segments };
}

export function diffMessages(a: Hl7Message, b: Hl7Message, opts: DiffOptions = {}): DiffEntry[] {
  const fa = flatten(a);
  const fb = flatten(b);
  const left = fa.cells;
  const right = fb.cells;
  const ignore = new Set((opts.ignore ?? []).map((s) => s.toUpperCase()));

  // fields that have more than one component/sub/rep on either side need the long path form
  const complex = new Set<string>();
  for (const cell of [...left.values(), ...right.values()]) {
    if (cell.comp > 1 || cell.sub > 1 || cell.rep > 0) complex.add(`${cell.segment}[${cell.occurrence}]-${cell.field}`);
  }

  const entry = (kind: DiffKind, l: Cell | undefined, r: Cell | undefined): DiffEntry => {
    const c = (l ?? r)!;
    let path = `${c.segment}${c.occurrence > 1 ? `[${c.occurrence}]` : ''}-${c.field}`;
    if (complex.has(`${c.segment}[${c.occurrence}]-${c.field}`)) {
      if (c.rep > 0) path += `[${c.rep + 1}]`;
      path += `.${c.comp}`;
      if (c.sub > 1) path += `.${c.sub}`;
    }
    return {
      kind, segment: c.segment, occurrence: c.occurrence, field: c.field, rep: c.rep, comp: c.comp, sub: c.sub, path,
      left: l?.value ?? '', right: r?.value ?? '', leftLine: l?.line, rightLine: r?.line,
    };
  };

  const results: { e: DiffEntry; order: number }[] = [];
  // a segment that exists on one side only is reported once, not field by field
  const segKey = (c: Cell) => `${c.segment}[${c.occurrence}]`;
  const whole = (kind: DiffKind, s: Flat['segments'] extends Map<string, infer V> ? V : never): DiffEntry => ({
    kind, segment: s.segment, occurrence: s.occurrence, field: 0, rep: 0, comp: 0, sub: 0,
    path: `${s.segment}${s.occurrence > 1 ? `[${s.occurrence}]` : ''}`,
    left: kind === 'removed' ? s.text : '', right: kind === 'added' ? s.text : '',
    leftLine: kind === 'removed' ? s.line : undefined, rightLine: kind === 'added' ? s.line : undefined,
  });
  for (const [k, s] of fa.segments) if (!fb.segments.has(k)) results.push({ e: whole('removed', s), order: s.order - 0.25 });
  for (const [k, s] of fb.segments) if (!fa.segments.has(k)) results.push({ e: whole('added', s), order: s.order + 0.25 });

  for (const [key, l] of left) {
    if (ignore.has(`${l.segment}-${l.field}`) || !fb.segments.has(segKey(l))) continue;
    const r = right.get(key);
    if (!r) results.push({ e: entry('removed', l, undefined), order: l.order });
    else if (r.value !== l.value) results.push({ e: entry('changed', l, r), order: l.order });
  }
  for (const [key, r] of right) {
    if (left.has(key) || ignore.has(`${r.segment}-${r.field}`) || !fa.segments.has(segKey(r))) continue;
    // place additions after the closest preceding cell of A, approximated by B order
    results.push({ e: entry('added', undefined, r), order: r.order + 0.5 });
  }
  return results.sort((x, y) => x.order - y.order).map((x) => x.e);
}
