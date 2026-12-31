/**
 * Text-level analysis of raw HL7: maps character offsets <-> field paths.
 * Powers syntax highlighting, "where is my caret" and "select this field".
 *
 * Line numbering matches the parser: MLLP bytes are ignored and blank lines
 * are skipped, so `line` here === `Hl7Segment.line` for single messages and
 * === the global line index used by batch.ts for multi-message input.
 */
import { DEFAULT_DELIMITERS, type Delimiters } from './parser';

export type TokenKind = 'seg' | 'fs' | 'cs' | 'rs' | 'ss' | 'esc' | 'enc';

export interface Token {
  kind: TokenKind;
  start: number;
  end: number;
}

/** A value between delimiters. comp/sub are 1-based, rep is 0-based. */
export interface Unit {
  field: number;
  rep: number;
  comp: number;
  sub: number;
  start: number;
  end: number;
}

export interface LineAnalysis {
  /** Parser line index (non-blank lines only). */
  line: number;
  segment: string;
  start: number;
  end: number;
  tokens: Token[];
  units: Unit[];
}

export interface RawLine {
  start: number;
  end: number;
  /** Index into `lines`, or -1 for blank/MLLP-only lines. */
  analysed: number;
}

export interface Analysis {
  text: string;
  delimiters: Delimiters;
  rawLines: RawLine[];
  lines: LineAnalysis[];
}

export interface FieldLoc {
  line: number;
  segment: string;
  /** 0 = caret is on the segment name. */
  field: number;
  rep: number;
  comp: number;
  sub: number;
  start: number;
  end: number;
}

const HEADER = new Set(['MSH', 'FHS', 'BHS']);

export function detectDelimiters(text: string): Delimiters {
  const m = /(?:^|[\r\n\x0b])(MSH|FHS|BHS)(.)(.{0,4})/.exec(text);
  if (!m) return DEFAULT_DELIMITERS;
  const field = m[2];
  const enc = m[3].split(field)[0];
  return {
    field,
    component: enc[0] ?? DEFAULT_DELIMITERS.component,
    repetition: enc[1] ?? DEFAULT_DELIMITERS.repetition,
    escape: enc[2] ?? DEFAULT_DELIMITERS.escape,
    subcomponent: enc[3] ?? DEFAULT_DELIMITERS.subcomponent,
  };
}

function analyseLine(c: string, base: number, d: Delimiters, line: number): LineAnalysis {
  const tokens: Token[] = [];
  const units: Unit[] = [];
  let segEnd = c.indexOf(d.field);
  if (segEnd < 0) segEnd = c.length;
  const segment = c.slice(0, segEnd);
  tokens.push({ kind: 'seg', start: base, end: base + segEnd });

  let i = segEnd;
  let field = 0;
  if (HEADER.has(segment) && i < c.length) {
    tokens.push({ kind: 'fs', start: base + i, end: base + i + 1 });
    units.push({ field: 1, rep: 0, comp: 1, sub: 1, start: base + i, end: base + i + 1 });
    i++;
    let encEnd = c.indexOf(d.field, i);
    if (encEnd < 0) encEnd = c.length;
    tokens.push({ kind: 'enc', start: base + i, end: base + encEnd });
    units.push({ field: 2, rep: 0, comp: 1, sub: 1, start: base + i, end: base + encEnd });
    i = encEnd;
    field = 2;
  }

  while (i < c.length) {
    // c[i] is a field separator
    tokens.push({ kind: 'fs', start: base + i, end: base + i + 1 });
    field++;
    i++;
    let rep = 0, comp = 1, sub = 1, valStart = i;
    while (i < c.length && c[i] !== d.field) {
      const ch = c[i];
      if (ch === d.escape) {
        const close = c.indexOf(d.escape, i + 1);
        const nextField = c.indexOf(d.field, i + 1);
        if (close > i && (nextField < 0 || close < nextField)) {
          tokens.push({ kind: 'esc', start: base + i, end: base + close + 1 });
          i = close + 1;
          continue;
        }
      }
      if (ch === d.repetition || ch === d.component || ch === d.subcomponent) {
        units.push({ field, rep, comp, sub, start: base + valStart, end: base + i });
        tokens.push({ kind: ch === d.repetition ? 'rs' : ch === d.component ? 'cs' : 'ss', start: base + i, end: base + i + 1 });
        if (ch === d.repetition) { rep++; comp = 1; sub = 1; }
        else if (ch === d.component) { comp++; sub = 1; }
        else sub++;
        i++;
        valStart = i;
        continue;
      }
      i++;
    }
    units.push({ field, rep, comp, sub, start: base + valStart, end: base + i });
  }
  return { line, segment, start: base, end: base + c.length, tokens, units };
}

export function analyze(text: string): Analysis {
  const d = detectDelimiters(text);
  const rawLines: RawLine[] = [];
  const lines: LineAnalysis[] = [];
  const re = /\r\n|\r|\n/g;
  let pos = 0;
  let parserLine = 0;
  for (;;) {
    const m = re.exec(text);
    const end = m ? m.index : text.length;
    let start = pos;
    while (start < end && (text[start] === '\x0b' || text[start] === '\x1c')) start++;
    const content = text.slice(start, end).replace(/[\x1c\s]+$/, '');
    if (content.length) {
      rawLines.push({ start: pos, end, analysed: lines.length });
      lines.push(analyseLine(content, start, d, parserLine++));
    } else {
      rawLines.push({ start: pos, end, analysed: -1 });
    }
    if (!m) break;
    pos = m.index + m[0].length;
  }
  return { text, delimiters: d, rawLines, lines };
}

/** Which field/component is at this character offset? */
export function locate(a: Analysis, offset: number): FieldLoc | null {
  const raw = a.rawLines.find((r) => offset >= r.start && offset <= r.end);
  if (!raw || raw.analysed < 0) return null;
  const la = a.lines[raw.analysed];
  if (offset <= la.start + la.segment.length) {
    return { line: la.line, segment: la.segment, field: 0, rep: 0, comp: 0, sub: 0, start: la.start, end: la.start + la.segment.length };
  }
  // prefer the unit that strictly contains the offset; at a boundary take the unit to the left
  let hit: Unit | undefined;
  for (const u of la.units) {
    if (offset >= u.start && offset <= u.end) {
      hit = u;
      if (offset < u.end) break;
    }
  }
  if (!hit) {
    // caret sits right after a delimiter at end-of-line or between units
    hit = [...la.units].reverse().find((u) => u.start <= offset);
    if (!hit) return null;
  }
  return { line: la.line, segment: la.segment, field: hit.field, rep: hit.rep, comp: hit.comp, sub: hit.sub, start: hit.start, end: hit.end };
}

/** Character range of a field (or one repetition/component/subcomponent of it). */
export function rangeOf(
  a: Analysis,
  line: number,
  field: number,
  rep?: number,
  comp?: number,
  sub?: number,
): [number, number] | null {
  const la = a.lines.find((l) => l.line === line);
  if (!la) return null;
  if (field === 0) return [la.start, la.start + la.segment.length];
  const units = la.units.filter(
    (u) => u.field === field && (rep === undefined || u.rep === rep) && (comp === undefined || u.comp === comp) && (sub === undefined || u.sub === sub),
  );
  if (!units.length) return null;
  return [Math.min(...units.map((u) => u.start)), Math.max(...units.map((u) => u.end))];
}

/** Index into rawLines (0-based visual line) and column for an offset. */
export function lineCol(a: Analysis, offset: number): { row: number; col: number } {
  let row = 0;
  for (let i = 0; i < a.rawLines.length; i++) {
    if (a.rawLines[i].start <= offset) row = i;
    else break;
  }
  return { row, col: offset - a.rawLines[row].start };
}
