/** Lightweight, explainable checks — the things that actually break interfaces. */
import { SEGMENTS, TABLES, describeMessageType } from './dictionary';
import { isValidTs } from './datetime';
import { findSegments, getValue, type Hl7Message } from './parser';

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: Severity;
  /** 0-based line, if the issue points at a segment. */
  line?: number;
  /** e.g. "PID-7" */
  location?: string;
  message: string;
}

const REQUIRED: Record<string, number[]> = {
  MSH: [9, 10, 11, 12],
  PID: [3, 5],
  OBX: [3, 11],
  OBR: [4],
  MSA: [1, 2],
};

const TS_TYPES = new Set(['TS', 'DTM', 'DT']);

export function validate(msg: Hl7Message): Issue[] {
  const issues: Issue[] = [];
  const push = (severity: Severity, message: string, line?: number, location?: string) =>
    issues.push({ severity, message, line, location });

  const first = msg.segments[0];
  if (first?.name !== 'MSH') push('error', 'The first segment must be MSH.', first?.line);

  const msh = findSegments(msg, 'MSH')[0];
  if (msh) {
    const code = getValue(msh, 9, 1);
    const trigger = getValue(msh, 9, 2);
    if (code && !describeMessageType(code, trigger)) {
      push('info', `Message type ${code}^${trigger} is not in the built-in dictionary.`, msh.line, 'MSH-9');
    }
    const version = getValue(msh, 12);
    if (version && !/^2\.\d(\.\d)?$/.test(version)) push('warning', `Unexpected version "${version}".`, msh.line, 'MSH-12');
    if (msg.delimiters.component !== '^' || msg.delimiters.repetition !== '~' || msg.delimiters.escape !== '\\' || msg.delimiters.subcomponent !== '&') {
      push('info', 'Non-standard encoding characters. Valid, but many systems assume ^~\\&.', msh.line, 'MSH-2');
    }
  }

  const seenSetIds = new Map<string, number>();

  for (const seg of msg.segments) {
    if (!/^[A-Z][A-Z0-9]{2}$/.test(seg.name)) {
      push('error', `"${seg.name}" is not a valid segment name.`, seg.line);
      continue;
    }
    const def = SEGMENTS[seg.name];
    if (!def) {
      if (seg.name.startsWith('Z')) push('info', `${seg.name} is a custom (Z) segment.`, seg.line);
      else push('info', `${seg.name} is valid but not described by hl7lens yet.`, seg.line);
      continue;
    }

    for (const req of REQUIRED[seg.name] ?? []) {
      if (!getValue(seg, req)) push('error', `${def.fields[req]?.name ?? 'Field'} is required.`, seg.line, `${seg.name}-${req}`);
    }

    for (const field of seg.fields) {
      const fd = def.fields[field.index];
      if (!fd || field.literal) continue;
      const loc = `${seg.name}-${field.index}`;
      field.repetitions.forEach((rep) => {
        const v = rep[0]?.[0] ?? '';
        if (!v) return;
        if (TS_TYPES.has(fd.type) && !isValidTs(v)) {
          push('error', `"${v}" is not a valid HL7 date/time (YYYYMMDDHHMMSS[+ZZZZ]).`, seg.line, loc);
        }
        if (fd.type === 'NM' && !/^[+-]?\d*\.?\d+$/.test(v)) push('error', `"${v}" is not numeric.`, seg.line, loc);
        if (fd.table && TABLES[fd.table] && !TABLES[fd.table][v]) {
          push('warning', `"${v}" is not a standard value of HL7 table ${fd.table} (${fd.name}).`, seg.line, loc);
        }
      });
    }

    // Set ID sequencing (OBX-1, NTE-1, AL1-1, DG1-1, NK1-1)
    if (['OBX', 'AL1', 'DG1', 'NK1'].includes(seg.name)) {
      const v = getValue(seg, 1);
      if (v) {
        const expected = (seenSetIds.get(seg.name) ?? 0) + 1;
        if (Number(v) !== expected) push('warning', `Set ID is ${v}, expected ${expected}.`, seg.line, `${seg.name}-1`);
        seenSetIds.set(seg.name, Number(v));
      }
    }
    if (seg.name === 'OBR') seenSetIds.set('OBX', 0);

    if (seg.name === 'OBX') {
      const type = getValue(seg, 2);
      const value = getValue(seg, 5);
      if (value && !type) push('error', 'OBX-5 has a value but OBX-2 (value type) is empty.', seg.line, 'OBX-2');
      if (type === 'NM' && value && !/^[+-]?\d*\.?\d+$/.test(value)) {
        push('error', `Value type is NM but OBX-5 is "${value}".`, seg.line, 'OBX-5');
      }
      if ((type === 'TS' || type === 'DT' || type === 'DTM') && value && !isValidTs(value)) {
        push('error', `Value type is ${type} but OBX-5 "${value}" is not a valid date/time.`, seg.line, 'OBX-5');
      }
    }
  }

  if (msh) {
    const code = getValue(msh, 9, 1);
    if ((code === 'ADT' || code === 'ORU' || code === 'ORM') && !findSegments(msg, 'PID').length) {
      push('error', `${code} messages need a PID segment.`);
    }
    if (code === 'ORU' && !findSegments(msg, 'OBX').length) push('warning', 'ORU message without any OBX results.');
  }

  return issues;
}
