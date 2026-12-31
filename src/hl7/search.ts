/**
 * Field search: accepts HL7 paths ("PID-5.1", "OBX[2]-5", "PID-3[2].1", Terser-style
 * "PID-5-1") or free text matched against field names, component names and values.
 */
import { componentName, fieldDef } from './dictionary';
import type { Hl7Message } from './parser';

export interface FieldPath {
  segment: string;
  /** 1-based occurrence of the segment, if given. */
  occurrence?: number;
  field?: number;
  /** 0-based repetition, if given. */
  rep?: number;
  comp?: number;
  sub?: number;
}

export interface SearchHit {
  line: number;
  segment: string;
  field: number;
  rep?: number;
  comp?: number;
  reason: 'path' | 'segment' | 'name' | 'value';
}

const PATH_RE = /^([A-Za-z][A-Za-z0-9]{2})(?:\[(\d+)\])?(?:[-.](\d+)(?:\[(\d+)\])?(?:[-.](\d+)(?:[-.](\d+))?)?)?$/;

export function parsePath(query: string): FieldPath | null {
  const q = query.trim();
  const m = PATH_RE.exec(q);
  if (!m) return null;
  const [, seg, occ, field, rep, comp, sub] = m;
  // a bare 3-letter word is only a path when written in capitals ("PID", not "age")
  if (!field && seg !== seg.toUpperCase()) return null;
  return {
    segment: seg.toUpperCase(),
    occurrence: occ ? Number(occ) : undefined,
    field: field ? Number(field) : undefined,
    rep: rep ? Number(rep) - 1 : undefined,
    comp: comp ? Number(comp) : undefined,
    sub: sub ? Number(sub) : undefined,
  };
}

export function formatPath(p: { segment: string; occurrence?: number; field?: number; rep?: number; comp?: number; sub?: number }): string {
  let s = p.segment;
  if (p.occurrence && p.occurrence > 1) s += `[${p.occurrence}]`;
  if (p.field) {
    s += `-${p.field}`;
    if (p.rep) s += `[${p.rep + 1}]`;
    if (p.comp) s += `.${p.comp}`;
    if (p.sub && p.sub > 1) s += `.${p.sub}`;
  }
  return s;
}

const hasValue = (reps: string[][][]) => reps.some((r) => r.some((c) => c.some((s) => s !== '')));

export function search(msg: Hl7Message, query: string): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const hits: SearchHit[] = [];
  const path = parsePath(q);

  if (path) {
    let occurrence = 0;
    for (const seg of msg.segments) {
      if (seg.name !== path.segment) continue;
      occurrence++;
      if (path.occurrence && occurrence !== path.occurrence) continue;
      if (path.field) {
        hits.push({ line: seg.line, segment: seg.name, field: path.field, rep: path.rep, comp: path.comp, reason: 'path' });
      } else {
        for (const f of seg.fields) if (hasValue(f.repetitions)) hits.push({ line: seg.line, segment: seg.name, field: f.index, reason: 'segment' });
      }
    }
    if (hits.length || path.field) return hits;
  }

  const needle = q.toLowerCase();
  for (const seg of msg.segments) {
    for (const f of seg.fields) {
      if (!hasValue(f.repetitions)) continue;
      const def = fieldDef(seg.name, f.index);
      if (def?.name.toLowerCase().includes(needle)) {
        hits.push({ line: seg.line, segment: seg.name, field: f.index, reason: 'name' });
        continue;
      }
      let found: SearchHit | undefined;
      f.repetitions.forEach((rep, ri) =>
        rep.forEach((comp, ci) => {
          if (found) return;
          const value = comp.join(' ').toLowerCase();
          const cname = def ? componentName(def.type, ci + 1)?.toLowerCase() : undefined;
          if (value.includes(needle)) found = { line: seg.line, segment: seg.name, field: f.index, rep: ri, comp: ci + 1, reason: 'value' };
          else if (cname?.includes(needle) && comp.some((s) => s)) found = { line: seg.line, segment: seg.name, field: f.index, rep: ri, comp: ci + 1, reason: 'name' };
        }),
      );
      if (found) hits.push(found);
    }
  }
  return hits;
}
