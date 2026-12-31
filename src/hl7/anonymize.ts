/**
 * De-identify an HL7 v2 message so it can be shared in a ticket, forum or test suite.
 *
 * - Replacement is *consistent*: the same original value maps to the same fake
 *   value everywhere in the message (and across messages using the same salt),
 *   so joins between PID-3 / MRG-1 etc. keep working.
 * - Structure, lengths of IDs and the clinical content of OBX are preserved.
 * - Dates of birth are reduced to the year (HIPAA Safe Harbor style).
 *
 * Free text (NTE, OBX TX/FT) may still contain identifiers; those segments are
 * reported back so the user can review them.
 */
import { getField, type Hl7Message, type Hl7Segment } from './parser';

export const FAMILY = ['Rivera', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Novak', 'Haddad', 'Silva', 'Kowalski', 'Demir', 'Petrov', 'Nguyen', 'Fischer', 'Romano', 'Jansen', 'Costa', 'Ivanova', 'Kaya', 'Murphy', 'Larsen'];
export const GIVEN = ['Alex', 'Sam', 'Robin', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Jamie', 'Riley', 'Avery', 'Quinn', 'Rowan', 'Elif', 'Deniz', 'Noa', 'Kai', 'Mira', 'Lena', 'Ari', 'Sasha'];
export const STREETS = ['Maple St', 'Harbor Rd', 'Cedar Ave', 'Station Ln', 'Hill Way', 'Lake Dr', 'Mill Rd', 'Park Ave'];

export interface AnonymizeOptions {
  /** Same salt => same fake values. Random by default. */
  salt?: string;
  /** Also replace clinician names/IDs (PV1-7/8/9/17, ORC-12, OBR-16, OBX-16). */
  includeProviders?: boolean;
}

export interface AnonymizeResult {
  message: Hl7Message;
  /** Number of values replaced. */
  replaced: number;
  /** Segments containing free text that a human should review. */
  reviewLines: number[];
}

/** FNV-1a 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

type Kind = 'family' | 'given' | 'id' | 'phone' | 'street' | 'zip' | 'text';

function fake(kind: Kind, original: string, salt: string): string {
  if (!original) return original;
  const h = hash(`${salt}|${kind}|${original}`);
  switch (kind) {
    case 'family': return FAMILY[h % FAMILY.length];
    case 'given': return GIVEN[h % GIVEN.length];
    case 'street': return `${(h % 900) + 100} ${STREETS[(h >>> 10) % STREETS.length]}`;
    case 'text': return `REDACTED-${(h % 100000).toString().padStart(5, '0')}`;
    case 'id':
    case 'phone':
    case 'zip': {
      // keep shape: digits -> digits, letters -> letters, separators kept
      let seed = h;
      let out = '';
      for (const ch of original) {
        seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
        if (/\d/.test(ch)) out += String(seed % 10);
        else if (/[A-Z]/.test(ch)) out += String.fromCharCode(65 + (seed % 26));
        else if (/[a-z]/.test(ch)) out += String.fromCharCode(97 + (seed % 26));
        else out += ch;
      }
      return out;
    }
  }
}

/** Which components of which data type to scrub, and how. Component numbers are 1-based. */
const PLANS: Record<string, Record<number, Kind>> = {
  XPN: { 1: 'family', 2: 'given', 3: 'given' },
  CX: { 1: 'id' },
  XCN: { 1: 'id', 2: 'family', 3: 'given', 4: 'given' },
  XAD: { 1: 'street', 2: 'street', 5: 'zip' },
  XTN: { 1: 'phone', 4: 'text', 6: 'phone', 7: 'phone' },
  ST: { 1: 'id' },
  TEXT: { 1: 'text' },
};

const PATIENT_FIELDS: Record<string, Record<number, string>> = {
  PID: { 2: 'CX', 3: 'CX', 4: 'CX', 5: 'XPN', 6: 'XPN', 9: 'XPN', 11: 'XAD', 13: 'XTN', 14: 'XTN', 18: 'CX', 19: 'ST', 20: 'ST', 21: 'CX', 23: 'TEXT' },
  NK1: { 2: 'XPN', 4: 'XAD', 5: 'XTN', 6: 'XTN' },
  PV1: { 5: 'CX', 19: 'CX', 50: 'CX' },
  MRG: { 1: 'CX', 2: 'CX', 3: 'CX', 4: 'CX', 5: 'CX', 6: 'CX', 7: 'XPN' },
  IN1: { 16: 'XPN', 36: 'ST' },
  GT1: { 3: 'XPN', 5: 'XAD', 6: 'XTN', 7: 'XTN' },
};

const PROVIDER_FIELDS: Record<string, Record<number, string>> = {
  PV1: { 7: 'XCN', 8: 'XCN', 9: 'XCN', 17: 'XCN' },
  ORC: { 10: 'XCN', 11: 'XCN', 12: 'XCN' },
  OBR: { 10: 'XCN', 16: 'XCN' },
  OBX: { 16: 'XCN' },
  EVN: { 5: 'XCN' },
};

function scrubField(seg: Hl7Segment, field: number, type: string, salt: string): number {
  const f = getField(seg, field);
  const plan = PLANS[type];
  if (!f || !plan) return 0;
  let n = 0;
  for (const rep of f.repetitions) {
    for (const [compStr, kind] of Object.entries(plan)) {
      const c = rep[Number(compStr) - 1];
      if (!c || !c[0]) continue;
      // email lives in XTN-4: keep it email-shaped
      c[0] = kind === 'text' && type === 'XTN' ? `${fake('given', c[0], salt).toLowerCase()}@example.org` : fake(kind, c[0], salt);
      n++;
    }
  }
  return n;
}

function clone(msg: Hl7Message): Hl7Message {
  return structuredClone(msg);
}

function randomSalt(): string {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return `${a[0].toString(36)}${a[1].toString(36)}`;
}

export function anonymize(input: Hl7Message, opts: AnonymizeOptions = {}): AnonymizeResult {
  const msg = clone(input);
  const salt = opts.salt ?? randomSalt();
  let replaced = 0;
  const reviewLines: number[] = [];

  for (const seg of msg.segments) {
    const plan = { ...PATIENT_FIELDS[seg.name], ...(opts.includeProviders ? PROVIDER_FIELDS[seg.name] : {}) };
    for (const [field, type] of Object.entries(plan)) replaced += scrubField(seg, Number(field), type, salt);

    // Date of birth -> year only
    if (seg.name === 'PID') {
      const dob = getField(seg, 7)?.repetitions[0]?.[0];
      if (dob?.[0] && dob[0].length > 4) { dob[0] = dob[0].slice(0, 4); replaced++; }
    }

    const hasFreeText =
      seg.name === 'NTE' ||
      (seg.name === 'OBX' && ['TX', 'FT', 'ST'].includes(getField(seg, 2)?.repetitions[0]?.[0]?.[0] ?? ''));
    if (hasFreeText) reviewLines.push(seg.line);
  }

  return { message: msg, replaced, reviewLines };
}
