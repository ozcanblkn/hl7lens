/**
 * Realistic *fake* test messages. Every value is synthetic: names come from the
 * anonymizer's lists, IDs and dates are random. A fresh message on each call;
 * pass `rng` for deterministic output in tests.
 */
import { FAMILY, GIVEN, STREETS } from './anonymize';

export type GeneratedType = 'ADT^A01' | 'ADT^A03' | 'ADT^A08' | 'ORU^R01';
export const GENERATED_TYPES: GeneratedType[] = ['ADT^A01', 'ADT^A03', 'ADT^A08', 'ORU^R01'];

export interface GenerateOptions {
  rng?: () => number;
  /** "Now" for MSH-7 etc. Default: current time. */
  now?: Date;
}

const CITIES = ['Springfield^^12345^US', 'Rivertown^^40210^US', 'Lakeside^^90311^US', 'Northbridge^^60601^US'];
const WARDS = ['ICU', 'MED', 'SURG', 'CARD', 'NEU'];
const DOCTORS = ['D1001', 'D2040', 'D3307', 'D4518'];
const DIAGNOSES = [
  ['J18.9', 'Pneumonia, unspecified organism'],
  ['I21.4', 'Non-ST elevation myocardial infarction'],
  ['N39.0', 'Urinary tract infection, site not specified'],
  ['K35.80', 'Unspecified acute appendicitis'],
  ['E11.65', 'Type 2 diabetes mellitus with hyperglycemia'],
];
/** code, name, units, low, high, decimals */
const LABS: [string, string, string, number, number, number][] = [
  ['6690-2', 'Leukocytes [#/volume] in Blood', '10*3/uL', 4.0, 11.0, 1],
  ['718-7', 'Hemoglobin [Mass/volume] in Blood', 'g/dL', 12.0, 16.0, 1],
  ['777-3', 'Platelets [#/volume] in Blood', '10*3/uL', 150, 400, 0],
  ['2951-2', 'Sodium [Moles/volume] in Serum or Plasma', 'mmol/L', 136, 145, 0],
  ['2823-3', 'Potassium [Moles/volume] in Serum or Plasma', 'mmol/L', 3.5, 5.1, 1],
  ['2160-0', 'Creatinine [Mass/volume] in Serum or Plasma', 'mg/dL', 0.6, 1.2, 2],
  ['2345-7', 'Glucose [Mass/volume] in Serum or Plasma', 'mg/dL', 70, 99, 0],
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export function hl7Ts(d: Date, seconds = true): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${seconds ? pad(d.getUTCSeconds()) : ''}+0000`;
}

export function generateMessage(type: GeneratedType, opts: GenerateOptions = {}): string {
  const rnd = opts.rng ?? Math.random;
  const now = opts.now ?? new Date();
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join('');
  const minus = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  const sex = pick(['F', 'M']);
  const family = pick(FAMILY);
  const given = pick(GIVEN);
  const middle = pick(GIVEN);
  const dob = `${int(1940, 2010)}${pad(int(1, 12))}${pad(int(1, 28))}`;
  const mrn = digits(8);
  const visit = `V${digits(7)}`;
  const address = `${int(1, 250)} ${pick(STREETS)}^^${pick(CITIES)}`;
  const phone = `^PRN^PH^^1^555^${digits(7)}`;
  const doc = `${pick(DOCTORS)}^${pick(FAMILY)}^${pick(GIVEN)}^^^Dr.`;
  const ward = pick(WARDS);
  const location = `${ward}^${pad(int(1, 30))}^${pick(['A', 'B'])}^GENHOSP`;
  const admit = minus(int(60, 60 * 24 * 5));
  const [code, trigger] = type.split('^');
  const ctrl = `${code}${digits(10)}`;
  const structure = code === 'ORU' ? 'ORU_R01' : 'ADT_A01';

  const msh = `MSH|^~\\&|${code === 'ORU' ? 'LIS^^L' : 'ADT^^L'}|GENHOSP|EMR|GENHOSP|${hl7Ts(now)}||${type}^${type === 'ADT^A03' ? 'ADT_A03' : structure}|${ctrl}|T|2.5.1|||AL|NE`;
  const pid = `PID|1||${mrn}^^^GENHOSP^MR||${family}^${given}^${middle}||${dob}|${sex}|||${address}||${phone}|||${pick(['S', 'M', 'W'])}||${visit}^^^GENHOSP^VN`;
  const pv1Class = code === 'ORU' ? pick(['I', 'O', 'E']) : 'I';
  const lines = [msh];

  if (code === 'ADT') {
    lines.push(`EVN|${trigger}|${hl7Ts(now)}`);
    lines.push(pid);
    lines.push(`NK1|1|${family}^${pick(GIVEN)}|${pick(['SPO', 'CHD', 'MTH', 'FTH', 'SIB'])}|${address}|${phone}`);
    const discharge = trigger === 'A03' ? hl7Ts(now) : '';
    const fields = [
      'PV1', '1', pv1Class, location, pick(['E', 'R', 'U']), '', '', doc, '', '', ward, '', '', '', pick(['1', '7']), '', '', doc, 'IN', visit,
    ];
    while (fields.length < 45) fields.push('');
    fields[36] = trigger === 'A03' ? pick(['01', '02', '07']) : '';
    fields[44] = hl7Ts(admit);
    fields.push(discharge);
    lines.push(fields.join('|').replace(/\|+$/, ''));
    if (trigger !== 'A03' && rnd() < 0.6) lines.push(`AL1|1|DA|${pick(['70618^Penicillin', '1191^Aspirin', '2670^Codeine'])}^RXNORM|${pick(['SV', 'MO', 'MI'])}|${pick(['Rash', 'Anaphylaxis', 'Hives'])}`);
    const [dx, dxName] = pick(DIAGNOSES);
    lines.push(`DG1|1||${dx}^${dxName}^I10||${hl7Ts(admit, false)}|${trigger === 'A03' ? 'F' : 'A'}`);
  } else {
    lines.push(pid);
    lines.push(`PV1|1|${pv1Class}|${location}`);
    const order = digits(8);
    const collected = minus(int(30, 240));
    lines.push(`ORC|RE|${order}^EMR|${order}^LIS||CM`);
    lines.push(`OBR|1|${order}^EMR|${order}^LIS|24323-8^Comprehensive metabolic and CBC panel^LN|||${hl7Ts(collected)}|||||||||${doc}||||||${hl7Ts(now)}|||F`);
    const count = int(4, LABS.length);
    const chosen = [...LABS].sort(() => rnd() - 0.5).slice(0, count);
    chosen.forEach(([loinc, name, units, lo, hi, dec], i) => {
      const span = hi - lo;
      const roll = rnd();
      const value = roll < 0.15 ? lo - span * (0.1 + rnd() * 0.4) : roll < 0.3 ? hi + span * (0.1 + rnd() * 0.6) : lo + span * rnd();
      const flag = value < lo ? (value < lo - span * 0.4 ? 'LL' : 'L') : value > hi ? (value > hi + span * 0.5 ? 'HH' : 'H') : 'N';
      lines.push(`OBX|${i + 1}|NM|${loinc}^${name}^LN||${Math.max(0, value).toFixed(dec)}|${units}^${units}^UCUM|${lo.toFixed(dec)}-${hi.toFixed(dec)}|${flag}|||F|||${hl7Ts(collected)}`);
    });
  }
  return lines.join('\r');
}
