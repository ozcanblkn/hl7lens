/**
 * Split input that contains several messages (back-to-back MSH, or FHS/BHS batch
 * files) into individual messages, keeping wrapper segments so the text can be
 * rebuilt after e.g. anonymization.
 */

export interface BatchPart {
  kind: 'message' | 'wrapper';
  text: string;
  /** Global (parser-style, non-blank) line index of the part's first line. */
  firstLine: number;
  lineCount: number;
}

const WRAPPERS = new Set(['FHS', 'FTS', 'BHS', 'BTS']);

export function splitBatch(text: string): BatchPart[] {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.replace(/[\x0b\x1c]/g, '').replace(/\s+$/, ''))
    .filter((l) => l.length > 0);

  const parts: BatchPart[] = [];
  let current: BatchPart | null = null;
  lines.forEach((line, i) => {
    const name = line.slice(0, 3);
    if (WRAPPERS.has(name)) {
      current = null;
      parts.push({ kind: 'wrapper', text: line, firstLine: i, lineCount: 1 });
    } else if (name === 'MSH' || !current) {
      current = { kind: name === 'MSH' ? 'message' : 'wrapper', text: line, firstLine: i, lineCount: 1 };
      parts.push(current);
      if (name !== 'MSH') current = null; // stray line before any MSH
    } else {
      current.text += `\n${line}`;
      current.lineCount++;
    }
  });
  return parts;
}

export const messagesOf = (parts: BatchPart[]) => parts.filter((p) => p.kind === 'message');

export function joinBatch(parts: BatchPart[], separator = '\n'): string {
  return parts.map((p) => p.text.replace(/\n/g, separator)).join(separator);
}
