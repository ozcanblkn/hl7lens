/** One row per OBX: the lab/vitals results table. */
import { getValue, type Hl7Message } from './parser';

export type FlagLevel = 'normal' | 'low' | 'high' | 'critical' | 'abnormal' | 'none';

export interface ResultRow {
  line: number;
  setId: string;
  /** Text of the preceding OBR-4, if any. */
  panel: string;
  code: string;
  name: string;
  system: string;
  valueType: string;
  value: string;
  units: string;
  range: string;
  flag: string;
  level: FlagLevel;
  status: string;
  time: string;
  device: string;
}

export function flagLevel(flag: string): FlagLevel {
  const f = flag.trim().toUpperCase();
  if (!f) return 'none';
  if (f === 'N') return 'normal';
  if (f === 'HH' || f === 'LL' || f === 'AA' || f === '>' || f === '<') return 'critical';
  if (f === 'H' || f === 'HU') return 'high';
  if (f === 'L' || f === 'LU') return 'low';
  return 'abnormal';
}

export function extractResults(msg: Hl7Message): ResultRow[] {
  const rows: ResultRow[] = [];
  const d = msg.delimiters;
  let panel = '';
  for (const seg of msg.segments) {
    if (seg.name === 'OBR') panel = getValue(seg, 4, 2) || getValue(seg, 4, 1);
    if (seg.name !== 'OBX') continue;
    const valueType = getValue(seg, 2);
    const reps = seg.fields[4]?.repetitions ?? [];
    const value = reps
      .map((rep) => {
        if (['CE', 'CWE', 'CNE', 'CF'].includes(valueType)) return rep[1]?.[0] || rep[0]?.[0] || '';
        if (valueType === 'SN') return rep.map((c) => c.join(d.subcomponent)).join('');
        return rep.map((c) => c.join(d.subcomponent)).filter(Boolean).join(' ');
      })
      .filter(Boolean)
      .join(', ');
    const flag = (seg.fields[7]?.repetitions ?? []).map((r) => r[0]?.[0] ?? '').filter(Boolean).join(',');
    rows.push({
      line: seg.line,
      setId: getValue(seg, 1),
      panel,
      code: getValue(seg, 3, 1),
      name: getValue(seg, 3, 2) || getValue(seg, 3, 1),
      system: getValue(seg, 3, 3),
      valueType,
      value,
      units: getValue(seg, 6, 2) || getValue(seg, 6, 1),
      range: getValue(seg, 7),
      flag,
      level: flagLevel(flag.split(',')[0] ?? ''),
      status: getValue(seg, 11),
      time: getValue(seg, 14),
      device: getValue(seg, 18),
    });
  }
  return rows;
}
