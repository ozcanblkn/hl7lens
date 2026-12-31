/** HL7 TS/DTM (YYYY[MM[DD[HH[MM[SS[.S+]]]]]][+/-ZZZZ]) helpers. */

const TS_RE = /^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\.\d{1,4})?([+-]\d{4})?$/;

export interface ParsedTs {
  year: string;
  month?: string;
  day?: string;
  hour?: string;
  minute?: string;
  second?: string;
  fraction?: string;
  /** e.g. "+0300" */
  offset?: string;
}

export function parseTs(value: string): ParsedTs | null {
  const m = TS_RE.exec(value.trim());
  if (!m) return null;
  const [, year, month, day, hour, minute, second, fraction, offset] = m;
  if (month && (+month < 1 || +month > 12)) return null;
  if (day) {
    const daysInMonth = new Date(Date.UTC(+year, +month!, 0)).getUTCDate(); // day 0 of next month
    if (+day < 1 || +day > daysInMonth) return null;
  }
  if (hour && +hour > 23) return null;
  if (minute && +minute > 59) return null;
  if (second && +second > 59) return null;
  if (hour && !day) return null;
  return { year, month, day, hour, minute, second, fraction, offset };
}

export function isValidTs(value: string): boolean {
  return parseTs(value) !== null;
}

export interface FhirDateResult {
  value: string;
  /** Set when the conversion had to assume something. */
  note?: string;
}

/**
 * Convert to a FHIR date / dateTime. FHIR requires a time zone whenever a time
 * is present; if HL7 omitted it we assume UTC and say so.
 */
export function toFhirDateTime(value: string): FhirDateResult | null {
  const p = parseTs(value);
  if (!p) return null;
  let out = p.year;
  if (p.month) out += `-${p.month}`;
  if (p.day) out += `-${p.day}`;
  if (!p.hour) return { value: out };

  out += `T${p.hour}:${p.minute ?? '00'}:${p.second ?? '00'}`;
  if (p.fraction) out += p.fraction;
  if (p.offset) return { value: `${out}${p.offset.slice(0, 3)}:${p.offset.slice(3)}` };
  return { value: `${out}Z`, note: `"${value}" has no time zone; assumed UTC.` };
}

/** FHIR "date" (no time part) — used for birthDate. */
export function toFhirDate(value: string): string | null {
  const p = parseTs(value);
  if (!p) return null;
  return [p.year, p.month, p.day].filter(Boolean).join('-');
}

export function formatTsHuman(value: string): string | null {
  const p = parseTs(value);
  if (!p) return null;
  let out = [p.year, p.month, p.day].filter(Boolean).join('-');
  if (p.hour) out += ` ${p.hour}:${p.minute ?? '00'}${p.second ? `:${p.second}` : ''}`;
  if (p.offset) out += ` (UTC${p.offset.slice(0, 3)}:${p.offset.slice(3)})`;
  return out;
}
