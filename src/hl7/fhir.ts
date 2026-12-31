/**
 * HL7 v2 -> FHIR R4 conversion (pragmatic subset).
 *
 * PID -> Patient, PV1 -> Encounter, OBR -> DiagnosticReport,
 * OBX -> Observation, AL1 -> AllergyIntolerance, DG1 -> Condition.
 * Loosely follows the HL7 v2-to-FHIR mapping IG; not a certified implementation.
 */
import { findSegments, getComponents, getField, getValue, type Hl7Message, type Hl7Segment } from './parser';
import { toFhirDate, toFhirDateTime } from './datetime';

type Json = Record<string, unknown>;

export interface FhirResult {
  bundle: Json;
  /** Assumptions and things that were skipped. */
  notes: string[];
}

export interface FhirOptions {
  /** Injected for deterministic tests. */
  newId?: () => string;
}

const CODE_SYSTEMS: Record<string, string> = {
  LN: 'http://loinc.org',
  LOINC: 'http://loinc.org',
  SCT: 'http://snomed.info/sct',
  SNM: 'http://snomed.info/sct',
  SNOMED: 'http://snomed.info/sct',
  I10: 'http://hl7.org/fhir/sid/icd-10',
  'ICD-10': 'http://hl7.org/fhir/sid/icd-10',
  I10C: 'http://hl7.org/fhir/sid/icd-10-cm',
  I9C: 'http://hl7.org/fhir/sid/icd-9-cm',
  UCUM: 'http://unitsofmeasure.org',
  RXNORM: 'http://www.nlm.nih.gov/research/umls/rxnorm',
  MDC: 'urn:iso:std:iso:11073:10101',
};

const GENDER: Record<string, string> = { M: 'male', F: 'female', O: 'other', A: 'other', U: 'unknown', N: 'unknown' };

const OBS_STATUS: Record<string, string> = {
  F: 'final', C: 'corrected', P: 'preliminary', R: 'preliminary', S: 'preliminary',
  I: 'registered', X: 'cancelled', D: 'entered-in-error', W: 'entered-in-error',
};

const REPORT_STATUS: Record<string, string> = {
  F: 'final', C: 'corrected', P: 'preliminary', A: 'partial', R: 'preliminary',
  I: 'registered', O: 'registered', S: 'registered', X: 'cancelled',
};

const ENCOUNTER_CLASS: Record<string, [string, string]> = {
  I: ['IMP', 'inpatient encounter'],
  O: ['AMB', 'ambulatory'],
  E: ['EMER', 'emergency'],
  P: ['PRENC', 'pre-admission'],
  R: ['AMB', 'ambulatory'],
  B: ['IMP', 'inpatient encounter'],
};

const INTERPRETATION = new Set(['L', 'H', 'LL', 'HH', 'N', 'A', 'AA', '<', '>']);

const clean = <T extends Json>(obj: T): T => {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) delete obj[k];
  }
  return obj;
};

function codeableConcept(comps: string[]): Json | undefined {
  const [code, display, system, altCode, altDisplay, altSystem] = comps;
  const coding: Json[] = [];
  if (code || display) coding.push(clean({ system: system ? CODE_SYSTEMS[system.toUpperCase()] ?? `urn:hl7-v2:${system}` : undefined, code, display }));
  if (altCode) coding.push(clean({ system: altSystem ? CODE_SYSTEMS[altSystem.toUpperCase()] ?? `urn:hl7-v2:${altSystem}` : undefined, code: altCode, display: altDisplay }));
  if (!coding.length) return undefined;
  return clean({ coding, text: display || altDisplay || undefined });
}

export function toFhir(msg: Hl7Message, opts: FhirOptions = {}): FhirResult {
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const notes: string[] = [];
  const entries: Json[] = [];
  const add = (resource: Json): string => {
    const id = newId();
    resource.id = id;
    entries.push({ fullUrl: `urn:uuid:${id}`, resource });
    return `urn:uuid:${id}`;
  };
  const dt = (v: string, where: string): string | undefined => {
    if (!v) return undefined;
    const r = toFhirDateTime(v);
    if (!r) { notes.push(`${where}: "${v}" is not a valid HL7 timestamp; skipped.`); return undefined; }
    if (r.note) notes.push(`${where}: ${r.note}`);
    return r.value;
  };

  const msh = findSegments(msg, 'MSH')[0];
  const messageTime = getValue(msh, 7);

  // ---- Patient ----
  const pid = findSegments(msg, 'PID')[0];
  let patientRef: string | undefined;
  if (pid) {
    const identifiers: Json[] = [];
    const idField = getField(pid, 3);
    idField?.repetitions.forEach((_, r) => {
      const [value, , , authority, typeCode] = getComponents(pid, 3, r);
      if (!value) return;
      identifiers.push(clean({
        value,
        type: typeCode ? { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: typeCode }] } : undefined,
        assigner: authority ? { display: authority } : undefined,
      }));
    });

    const names: Json[] = [];
    getField(pid, 5)?.repetitions.forEach((_, r) => {
      const [family, given, middle, suffix, prefix, , nameType] = getComponents(pid, 5, r);
      if (!family && !given) return;
      names.push(clean({
        use: nameType === 'L' ? 'official' : nameType === 'A' ? 'nickname' : undefined,
        family,
        given: [given, ...(middle ? middle.split(' ') : [])].filter(Boolean),
        prefix: prefix ? [prefix] : undefined,
        suffix: suffix ? [suffix] : undefined,
      }));
    });

    const addresses: Json[] = [];
    getField(pid, 11)?.repetitions.forEach((_, r) => {
      const [street, other, city, state, postalCode, country] = getComponents(pid, 11, r);
      if (!street && !city && !postalCode) return;
      addresses.push(clean({ line: [street, other].filter(Boolean), city, state, postalCode, country }));
    });

    const telecom: Json[] = [];
    for (const [field, use] of [[13, 'home'], [14, 'work']] as const) {
      getField(pid, field)?.repetitions.forEach((_, r) => {
        const c = getComponents(pid, field, r);
        const phone = c[0] || [c[4] && `+${c[4]}`, c[5], c[6]].filter(Boolean).join(' ');
        if (c[3]) telecom.push({ system: 'email', value: c[3], use });
        else if (phone) telecom.push({ system: 'phone', value: phone, use });
      });
    }

    const sex = getValue(pid, 8);
    const birth = getValue(pid, 7);
    const deathTime = getValue(pid, 29);
    const deathFlag = getValue(pid, 30);
    if (sex && !GENDER[sex]) notes.push(`PID-8: unknown sex code "${sex}".`);

    patientRef = add(clean({
      resourceType: 'Patient',
      identifier: identifiers,
      name: names,
      gender: GENDER[sex],
      birthDate: birth ? toFhirDate(birth) ?? undefined : undefined,
      address: addresses,
      telecom,
      deceasedDateTime: deathTime ? dt(deathTime, 'PID-29') : undefined,
      deceasedBoolean: !deathTime && deathFlag ? deathFlag === 'Y' : undefined,
    }));
  } else {
    notes.push('No PID segment: Patient resource not created.');
  }

  // ---- Encounter ----
  const pv1 = findSegments(msg, 'PV1')[0];
  let encounterRef: string | undefined;
  if (pv1) {
    const cls = getValue(pv1, 2);
    const [classCode, classDisplay] = ENCOUNTER_CLASS[cls] ?? ['AMB', 'ambulatory'];
    if (cls && !ENCOUNTER_CLASS[cls]) notes.push(`PV1-2: patient class "${cls}" mapped to ambulatory.`);
    const [poc, room, bed, facility] = getComponents(pv1, 3);
    const location = [poc, room, bed].filter(Boolean).join(' / ');
    const [docId, docFamily, docGiven, , , docPrefix] = getComponents(pv1, 7);
    const start = dt(getValue(pv1, 44), 'PV1-44');
    const end = dt(getValue(pv1, 45), 'PV1-45');

    encounterRef = add(clean({
      resourceType: 'Encounter',
      status: end ? 'finished' : 'in-progress',
      class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: classCode, display: classDisplay },
      identifier: getValue(pv1, 19) ? [{ value: getValue(pv1, 19) }] : undefined,
      subject: patientRef ? { reference: patientRef } : undefined,
      period: start || end ? clean({ start, end }) : undefined,
      location: location ? [{ location: { display: facility ? `${location} (${facility})` : location } }] : undefined,
      participant: docFamily || docId
        ? [{
            type: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationType', code: 'ATND', display: 'attender' }] }],
            individual: { display: [docPrefix, docGiven, docFamily].filter(Boolean).join(' ') || docId },
          }]
        : undefined,
    }));
  }

  // ---- Orders / results: OBR groups the OBX that follow it ----
  let currentReport: { resource: Json; results: Json[] } | null = null;
  const reports: { resource: Json; results: Json[] }[] = [];
  let lastObr: Hl7Segment | undefined;

  for (const seg of msg.segments) {
    if (seg.name === 'OBR') {
      lastObr = seg;
      const status = getValue(seg, 25);
      currentReport = {
        resource: clean({
          resourceType: 'DiagnosticReport',
          status: REPORT_STATUS[status] ?? 'unknown',
          code: codeableConcept(getComponents(seg, 4)) ?? { text: 'Unknown service' },
          identifier: getValue(seg, 3) ? [{ value: getValue(seg, 3) }] : undefined,
          subject: patientRef ? { reference: patientRef } : undefined,
          encounter: encounterRef ? { reference: encounterRef } : undefined,
          effectiveDateTime: dt(getValue(seg, 7), `OBR-7 (line ${seg.line + 1})`),
          issued: undefined as string | undefined,
        }),
        results: [],
      };
      const issued = dt(getValue(seg, 22), `OBR-22 (line ${seg.line + 1})`);
      if (issued) {
        // FHIR "issued" is an instant: needs seconds + zone, which toFhirDateTime guarantees when a time exists.
        currentReport.resource.issued = issued.includes('T') ? issued : undefined;
      }
      clean(currentReport.resource);
      reports.push(currentReport);
    } else if (seg.name === 'OBX') {
      const obs = observationFrom(seg, lastObr, messageTime, dt, notes);
      if (patientRef) obs.subject = { reference: patientRef };
      if (encounterRef) obs.encounter = { reference: encounterRef };
      const ref = add(obs);
      currentReport?.results.push({ reference: ref });
    } else if (seg.name === 'AL1' && patientRef) {
      const severity = getValue(seg, 4);
      add(clean({
        resourceType: 'AllergyIntolerance',
        patient: { reference: patientRef },
        code: codeableConcept(getComponents(seg, 3)),
        category: ({ DA: ['medication'], FA: ['food'], EA: ['environment'], AA: ['environment'], PA: ['environment'], LA: ['environment'] } as Record<string, string[]>)[getValue(seg, 2)],
        criticality: severity === 'SV' ? 'high' : severity === 'MI' || severity === 'MO' ? 'low' : undefined,
        reaction: getValue(seg, 5) ? [{ manifestation: [{ text: getValue(seg, 5) }] }] : undefined,
        recordedDate: getValue(seg, 6) ? toFhirDate(getValue(seg, 6)) ?? undefined : undefined,
      }));
    } else if (seg.name === 'DG1' && patientRef) {
      const code = codeableConcept(getComponents(seg, 3)) ?? (getValue(seg, 4) ? { text: getValue(seg, 4) } : undefined);
      add(clean({
        resourceType: 'Condition',
        subject: { reference: patientRef },
        encounter: encounterRef ? { reference: encounterRef } : undefined,
        code,
        recordedDate: dt(getValue(seg, 5), `DG1-5 (line ${seg.line + 1})`),
        category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'encounter-diagnosis' }] }],
      }));
    }
  }

  for (const r of reports) {
    r.resource.result = r.results;
    clean(r.resource);
    add(r.resource);
  }

  const known = new Set(['MSH', 'EVN', 'PID', 'PD1', 'PV1', 'PV2', 'ORC', 'OBR', 'OBX', 'NTE', 'AL1', 'DG1']);
  const skipped = [...new Set(msg.segments.map((s) => s.name).filter((n) => !known.has(n)))];
  if (skipped.length) notes.push(`Not converted: ${skipped.join(', ')}.`);

  return {
    bundle: {
      resourceType: 'Bundle',
      type: 'collection',
      timestamp: messageTime ? toFhirDateTime(messageTime)?.value : undefined,
      entry: entries,
    },
    notes,
  };
}

function observationFrom(
  seg: Hl7Segment,
  obr: Hl7Segment | undefined,
  messageTime: string,
  dt: (v: string, where: string) => string | undefined,
  notes: string[],
): Json {
  const where = `OBX line ${seg.line + 1}`;
  const type = getValue(seg, 2);
  const status = getValue(seg, 11);
  const obs: Json = {
    resourceType: 'Observation',
    status: OBS_STATUS[status] ?? 'final',
    code: codeableConcept(getComponents(seg, 3)) ?? { text: 'Unknown observation' },
  };
  if (status && !OBS_STATUS[status]) notes.push(`${where}: unknown result status "${status}", used "final".`);

  const raw = getValue(seg, 5);
  const units = getComponents(seg, 6);
  const unit = units[1] || units[0];
  const isUcum = !!units[0] && units[2]?.toUpperCase() === 'UCUM';
  // FHIR: Quantity.code is only meaningful together with Quantity.system.
  const quantity = (n: number): Json => clean({
    value: n,
    unit,
    system: isUcum ? 'http://unitsofmeasure.org' : undefined,
    code: isUcum ? units[0] : undefined,
  });

  if (raw !== '') {
    switch (type) {
      case 'NM': {
        const n = Number(raw);
        if (Number.isFinite(n)) obs.valueQuantity = quantity(n);
        else { obs.valueString = raw; notes.push(`${where}: NM value "${raw}" is not numeric; kept as string.`); }
        break;
      }
      case 'SN': {
        const [comparator, n1, sep, n2] = getComponents(seg, 5);
        if (sep === '-' && n1 && n2) obs.valueRange = { low: quantity(+n1), high: quantity(+n2) };
        else if (n1 && Number.isFinite(+n1)) obs.valueQuantity = clean({ ...quantity(+n1), comparator: comparator || undefined });
        else obs.valueString = raw;
        break;
      }
      case 'CE':
      case 'CWE':
        obs.valueCodeableConcept = codeableConcept(getComponents(seg, 5));
        break;
      case 'DT':
      case 'TS':
      case 'DTM': {
        const v = dt(raw, where);
        if (v) obs.valueDateTime = v;
        break;
      }
      case 'ED':
        notes.push(`${where}: encapsulated data (ED) not embedded.`);
        break;
      default:
        obs.valueString = getField(seg, 5)!.repetitions.map((r) => r.map((c) => c.join('&')).join('^')).join('\n');
    }
  }

  const range = getValue(seg, 7);
  if (range) {
    const m = /^\s*(-?[\d.]+)\s*-\s*(-?[\d.]+)\s*$/.exec(range);
    obs.referenceRange = [m ? { low: quantity(+m[1]), high: quantity(+m[2]), text: range } : { text: range }];
  }

  const flag = getValue(seg, 8);
  if (flag && INTERPRETATION.has(flag)) {
    obs.interpretation = [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: flag }] }];
  }

  const when = getValue(seg, 14) || getValue(obr, 7) || messageTime;
  const effective = dt(when, where);
  if (effective) obs.effectiveDateTime = effective;

  const device = getValue(seg, 18);
  if (device) obs.device = { display: device };

  return clean(obs);
}
