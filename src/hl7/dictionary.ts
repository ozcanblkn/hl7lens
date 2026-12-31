/**
 * A compact HL7 v2.5 dictionary: the segments, fields, data types and tables
 * people actually meet in ADT / ORU / ORM traffic. Not exhaustive by design.
 */

export interface FieldDef {
  name: string;
  /** HL7 data type, e.g. XPN, CX, TS. */
  type: string;
  /** HL7 table for coded values, if any. */
  table?: string;
}

export interface SegmentDef {
  name: string;
  fields: Record<number, FieldDef>;
}

const f = (name: string, type: string, table?: string): FieldDef => ({ name, type, table });

export const SEGMENTS: Record<string, SegmentDef> = {
  MSH: {
    name: 'Message Header',
    fields: {
      1: f('Field Separator', 'ST'),
      2: f('Encoding Characters', 'ST'),
      3: f('Sending Application', 'HD'),
      4: f('Sending Facility', 'HD'),
      5: f('Receiving Application', 'HD'),
      6: f('Receiving Facility', 'HD'),
      7: f('Date/Time of Message', 'TS'),
      8: f('Security', 'ST'),
      9: f('Message Type', 'MSG'),
      10: f('Message Control ID', 'ST'),
      11: f('Processing ID', 'PT', '0103'),
      12: f('Version ID', 'VID'),
      13: f('Sequence Number', 'NM'),
      14: f('Continuation Pointer', 'ST'),
      15: f('Accept Acknowledgment Type', 'ID', '0155'),
      16: f('Application Acknowledgment Type', 'ID', '0155'),
      17: f('Country Code', 'ID'),
      18: f('Character Set', 'ID'),
      19: f('Principal Language Of Message', 'CE'),
      20: f('Alternate Character Set Handling Scheme', 'ID'),
      21: f('Message Profile Identifier', 'EI'),
    },
  },
  EVN: {
    name: 'Event Type',
    fields: {
      1: f('Event Type Code', 'ID'),
      2: f('Recorded Date/Time', 'TS'),
      3: f('Date/Time Planned Event', 'TS'),
      4: f('Event Reason Code', 'IS'),
      5: f('Operator ID', 'XCN'),
      6: f('Event Occurred', 'TS'),
      7: f('Event Facility', 'HD'),
    },
  },
  PID: {
    name: 'Patient Identification',
    fields: {
      1: f('Set ID - PID', 'SI'),
      2: f('Patient ID', 'CX'),
      3: f('Patient Identifier List', 'CX'),
      4: f('Alternate Patient ID - PID', 'CX'),
      5: f('Patient Name', 'XPN'),
      6: f("Mother's Maiden Name", 'XPN'),
      7: f('Date/Time of Birth', 'TS'),
      8: f('Administrative Sex', 'IS', '0001'),
      9: f('Patient Alias', 'XPN'),
      10: f('Race', 'CE'),
      11: f('Patient Address', 'XAD'),
      12: f('County Code', 'IS'),
      13: f('Phone Number - Home', 'XTN'),
      14: f('Phone Number - Business', 'XTN'),
      15: f('Primary Language', 'CE'),
      16: f('Marital Status', 'CE', '0002'),
      17: f('Religion', 'CE'),
      18: f('Patient Account Number', 'CX'),
      19: f('SSN Number - Patient', 'ST'),
      20: f("Driver's License Number - Patient", 'DLN'),
      21: f("Mother's Identifier", 'CX'),
      22: f('Ethnic Group', 'CE'),
      23: f('Birth Place', 'ST'),
      24: f('Multiple Birth Indicator', 'ID'),
      25: f('Birth Order', 'NM'),
      26: f('Citizenship', 'CE'),
      27: f('Veterans Military Status', 'CE'),
      28: f('Nationality', 'CE'),
      29: f('Patient Death Date and Time', 'TS'),
      30: f('Patient Death Indicator', 'ID', '0136'),
    },
  },
  NK1: {
    name: 'Next of Kin / Associated Parties',
    fields: {
      1: f('Set ID - NK1', 'SI'),
      2: f('Name', 'XPN'),
      3: f('Relationship', 'CE', '0063'),
      4: f('Address', 'XAD'),
      5: f('Phone Number', 'XTN'),
      6: f('Business Phone Number', 'XTN'),
      7: f('Contact Role', 'CE'),
    },
  },
  PV1: {
    name: 'Patient Visit',
    fields: {
      1: f('Set ID - PV1', 'SI'),
      2: f('Patient Class', 'IS', '0004'),
      3: f('Assigned Patient Location', 'PL'),
      4: f('Admission Type', 'IS', '0007'),
      5: f('Preadmit Number', 'CX'),
      6: f('Prior Patient Location', 'PL'),
      7: f('Attending Doctor', 'XCN'),
      8: f('Referring Doctor', 'XCN'),
      9: f('Consulting Doctor', 'XCN'),
      10: f('Hospital Service', 'IS'),
      11: f('Temporary Location', 'PL'),
      12: f('Preadmit Test Indicator', 'IS'),
      13: f('Re-admission Indicator', 'IS'),
      14: f('Admit Source', 'IS'),
      15: f('Ambulatory Status', 'IS'),
      16: f('VIP Indicator', 'IS'),
      17: f('Admitting Doctor', 'XCN'),
      18: f('Patient Type', 'IS'),
      19: f('Visit Number', 'CX'),
      20: f('Financial Class', 'FC'),
      36: f('Discharge Disposition', 'IS'),
      39: f('Servicing Facility', 'IS'),
      41: f('Account Status', 'IS'),
      44: f('Admit Date/Time', 'TS'),
      45: f('Discharge Date/Time', 'TS'),
    },
  },
  ORC: {
    name: 'Common Order',
    fields: {
      1: f('Order Control', 'ID', '0119'),
      2: f('Placer Order Number', 'EI'),
      3: f('Filler Order Number', 'EI'),
      4: f('Placer Group Number', 'EI'),
      5: f('Order Status', 'ID', '0038'),
      6: f('Response Flag', 'ID'),
      7: f('Quantity/Timing', 'TQ'),
      8: f('Parent', 'EIP'),
      9: f('Date/Time of Transaction', 'TS'),
      10: f('Entered By', 'XCN'),
      11: f('Verified By', 'XCN'),
      12: f('Ordering Provider', 'XCN'),
      13: f("Enterer's Location", 'PL'),
    },
  },
  OBR: {
    name: 'Observation Request',
    fields: {
      1: f('Set ID - OBR', 'SI'),
      2: f('Placer Order Number', 'EI'),
      3: f('Filler Order Number', 'EI'),
      4: f('Universal Service Identifier', 'CE'),
      5: f('Priority - OBR', 'ID'),
      6: f('Requested Date/Time', 'TS'),
      7: f('Observation Date/Time', 'TS'),
      8: f('Observation End Date/Time', 'TS'),
      9: f('Collection Volume', 'CQ'),
      10: f('Collector Identifier', 'XCN'),
      11: f('Specimen Action Code', 'ID'),
      12: f('Danger Code', 'CE'),
      13: f('Relevant Clinical Information', 'ST'),
      14: f('Specimen Received Date/Time', 'TS'),
      15: f('Specimen Source', 'SPS'),
      16: f('Ordering Provider', 'XCN'),
      22: f('Results Rpt/Status Chng - Date/Time', 'TS'),
      24: f('Diagnostic Serv Sect ID', 'ID'),
      25: f('Result Status', 'ID', '0123'),
    },
  },
  OBX: {
    name: 'Observation/Result',
    fields: {
      1: f('Set ID - OBX', 'SI'),
      2: f('Value Type', 'ID', '0125'),
      3: f('Observation Identifier', 'CE'),
      4: f('Observation Sub-ID', 'ST'),
      5: f('Observation Value', 'varies'),
      6: f('Units', 'CE'),
      7: f('References Range', 'ST'),
      8: f('Abnormal Flags', 'IS', '0078'),
      9: f('Probability', 'NM'),
      10: f('Nature of Abnormal Test', 'ID'),
      11: f('Observation Result Status', 'ID', '0085'),
      12: f('Effective Date of Reference Range', 'TS'),
      13: f('User Defined Access Checks', 'ST'),
      14: f('Date/Time of the Observation', 'TS'),
      15: f("Producer's ID", 'CE'),
      16: f('Responsible Observer', 'XCN'),
      17: f('Observation Method', 'CE'),
      18: f('Equipment Instance Identifier', 'EI'),
      19: f('Date/Time of the Analysis', 'TS'),
    },
  },
  NTE: {
    name: 'Notes and Comments',
    fields: {
      1: f('Set ID - NTE', 'SI'),
      2: f('Source of Comment', 'ID'),
      3: f('Comment', 'FT'),
      4: f('Comment Type', 'CE'),
    },
  },
  AL1: {
    name: 'Patient Allergy Information',
    fields: {
      1: f('Set ID - AL1', 'SI'),
      2: f('Allergen Type Code', 'CE', '0127'),
      3: f('Allergen Code/Mnemonic/Description', 'CE'),
      4: f('Allergy Severity Code', 'CE', '0128'),
      5: f('Allergy Reaction Code', 'ST'),
      6: f('Identification Date', 'DT'),
    },
  },
  DG1: {
    name: 'Diagnosis',
    fields: {
      1: f('Set ID - DG1', 'SI'),
      2: f('Diagnosis Coding Method', 'ID'),
      3: f('Diagnosis Code - DG1', 'CE'),
      4: f('Diagnosis Description', 'ST'),
      5: f('Diagnosis Date/Time', 'TS'),
      6: f('Diagnosis Type', 'IS', '0052'),
    },
  },
  MRG: {
    name: 'Merge Patient Information',
    fields: {
      1: f('Prior Patient Identifier List', 'CX'),
      2: f('Prior Alternate Patient ID', 'CX'),
      3: f('Prior Patient Account Number', 'CX'),
      4: f('Prior Patient ID', 'CX'),
      5: f('Prior Visit Number', 'CX'),
      6: f('Prior Alternate Visit ID', 'CX'),
      7: f('Prior Patient Name', 'XPN'),
    },
  },
  IN1: {
    name: 'Insurance',
    fields: {
      1: f('Set ID - IN1', 'SI'),
      2: f('Insurance Plan ID', 'CE'),
      3: f('Insurance Company ID', 'CX'),
      4: f('Insurance Company Name', 'XON'),
      5: f('Insurance Company Address', 'XAD'),
      16: f('Name Of Insured', 'XPN'),
      36: f('Policy Number', 'ST'),
    },
  },
  MSA: {
    name: 'Message Acknowledgment',
    fields: {
      1: f('Acknowledgment Code', 'ID', '0008'),
      2: f('Message Control ID', 'ST'),
      3: f('Text Message', 'ST'),
    },
  },
  ERR: {
    name: 'Error',
    fields: {
      1: f('Error Code and Location', 'ELD'),
      2: f('Error Location', 'ERL'),
      3: f('HL7 Error Code', 'CWE'),
      4: f('Severity', 'ID'),
    },
  },
};

/** Component names per composite data type. */
export const DATA_TYPES: Record<string, { name: string; components: string[] }> = {
  CE: { name: 'Coded Element', components: ['Identifier', 'Text', 'Name of Coding System', 'Alternate Identifier', 'Alternate Text', 'Name of Alternate Coding System'] },
  CWE: { name: 'Coded With Exceptions', components: ['Identifier', 'Text', 'Name of Coding System', 'Alternate Identifier', 'Alternate Text', 'Name of Alternate Coding System'] },
  CX: { name: 'Extended Composite ID', components: ['ID Number', 'Check Digit', 'Check Digit Scheme', 'Assigning Authority', 'Identifier Type Code', 'Assigning Facility'] },
  XPN: { name: 'Extended Person Name', components: ['Family Name', 'Given Name', 'Second and Further Given Names', 'Suffix', 'Prefix', 'Degree', 'Name Type Code'] },
  XCN: { name: 'Extended Composite ID and Name', components: ['ID Number', 'Family Name', 'Given Name', 'Second and Further Given Names', 'Suffix', 'Prefix', 'Degree'] },
  XAD: { name: 'Extended Address', components: ['Street Address', 'Other Designation', 'City', 'State or Province', 'Zip or Postal Code', 'Country', 'Address Type'] },
  XTN: { name: 'Extended Telecommunication Number', components: ['Telephone Number', 'Telecommunication Use Code', 'Telecommunication Equipment Type', 'Email Address', 'Country Code', 'Area/City Code', 'Local Number', 'Extension'] },
  XON: { name: 'Extended Organization Name', components: ['Organization Name', 'Organization Name Type Code', 'ID Number'] },
  HD: { name: 'Hierarchic Designator', components: ['Namespace ID', 'Universal ID', 'Universal ID Type'] },
  EI: { name: 'Entity Identifier', components: ['Entity Identifier', 'Namespace ID', 'Universal ID', 'Universal ID Type'] },
  MSG: { name: 'Message Type', components: ['Message Code', 'Trigger Event', 'Message Structure'] },
  PL: { name: 'Person Location', components: ['Point of Care', 'Room', 'Bed', 'Facility', 'Location Status', 'Person Location Type', 'Building', 'Floor'] },
  PT: { name: 'Processing Type', components: ['Processing ID', 'Processing Mode'] },
  VID: { name: 'Version Identifier', components: ['Version ID', 'Internationalization Code', 'International Version ID'] },
  TS: { name: 'Time Stamp', components: ['Time', 'Degree of Precision'] },
  CQ: { name: 'Composite Quantity with Units', components: ['Quantity', 'Units'] },
  SN: { name: 'Structured Numeric', components: ['Comparator', 'Num1', 'Separator/Suffix', 'Num2'] },
  FC: { name: 'Financial Class', components: ['Financial Class Code', 'Effective Date'] },
};

/** Common HL7 tables (subset). */
export const TABLES: Record<string, Record<string, string>> = {
  '0001': { F: 'Female', M: 'Male', O: 'Other', U: 'Unknown', A: 'Ambiguous', N: 'Not applicable' },
  '0002': { A: 'Separated', D: 'Divorced', M: 'Married', S: 'Single', W: 'Widowed', U: 'Unknown' },
  '0004': { E: 'Emergency', I: 'Inpatient', O: 'Outpatient', P: 'Preadmit', R: 'Recurring patient', B: 'Obstetrics', N: 'Not applicable', U: 'Unknown' },
  '0007': { A: 'Accident', E: 'Emergency', L: 'Labor and Delivery', R: 'Routine', N: 'Newborn', U: 'Urgent', C: 'Elective' },
  '0008': { AA: 'Application Accept', AE: 'Application Error', AR: 'Application Reject', CA: 'Commit Accept', CE: 'Commit Error', CR: 'Commit Reject' },
  '0038': { A: 'Some, but not all, results available', CA: 'Order was canceled', CM: 'Order is completed', DC: 'Order was discontinued', HD: 'Order is on hold', IP: 'In process, unspecified', SC: 'In process, scheduled' },
  '0052': { A: 'Admitting', W: 'Working', F: 'Final' },
  '0063': { SPO: 'Spouse', MTH: 'Mother', FTH: 'Father', CHD: 'Child', SIB: 'Sibling', GRD: 'Guardian', FND: 'Friend', EMC: 'Emergency Contact', OTH: 'Other' },
  '0078': { L: 'Below low normal', H: 'Above high normal', LL: 'Below lower panic limits', HH: 'Above upper panic limits', N: 'Normal', A: 'Abnormal', AA: 'Very abnormal', '<': 'Below absolute low-off instrument scale', '>': 'Above absolute high-off instrument scale' },
  '0085': { C: 'Corrected', D: 'Deleted', F: 'Final', I: 'Pending', P: 'Preliminary', R: 'Not verified', S: 'Partial', X: 'Cannot be obtained', W: 'Wrong patient' },
  '0103': { D: 'Debugging', P: 'Production', T: 'Training' },
  '0119': { NW: 'New order', OK: 'Order accepted', CA: 'Cancel order request', DC: 'Discontinue order request', RE: 'Observations to follow', SC: 'Status changed', XO: 'Change order request' },
  '0123': { F: 'Final results', P: 'Preliminary', C: 'Correction', R: 'Results stored; not yet verified', I: 'No results available; specimen received', O: 'Order received', S: 'Scheduled', X: 'Cannot be done', A: 'Some results available' },
  '0125': { NM: 'Numeric', ST: 'String', TX: 'Text', FT: 'Formatted Text', CE: 'Coded Entry', CWE: 'Coded with Exceptions', DT: 'Date', TM: 'Time', TS: 'Time Stamp', DTM: 'Date/Time', SN: 'Structured Numeric', ED: 'Encapsulated Data', NA: 'Numeric Array', CX: 'Extended Composite ID' },
  '0127': { DA: 'Drug allergy', FA: 'Food allergy', MA: 'Miscellaneous allergy', MC: 'Miscellaneous contraindication', EA: 'Environmental allergy', AA: 'Animal allergy', PA: 'Plant allergy', LA: 'Pollen allergy' },
  '0128': { SV: 'Severe', MO: 'Moderate', MI: 'Mild', U: 'Unknown' },
  '0136': { Y: 'Yes', N: 'No' },
  '0155': { AL: 'Always', NE: 'Never', ER: 'Error/reject conditions only', SU: 'Successful completion only' },
};

/** Message type + trigger -> human description. */
export const MESSAGE_TYPES: Record<string, string> = {
  'ADT^A01': 'Admit/visit notification',
  'ADT^A02': 'Transfer a patient',
  'ADT^A03': 'Discharge/end visit',
  'ADT^A04': 'Register a patient',
  'ADT^A05': 'Pre-admit a patient',
  'ADT^A06': 'Change an outpatient to an inpatient',
  'ADT^A07': 'Change an inpatient to an outpatient',
  'ADT^A08': 'Update patient information',
  'ADT^A11': 'Cancel admit/visit notification',
  'ADT^A12': 'Cancel transfer',
  'ADT^A13': 'Cancel discharge/end visit',
  'ADT^A28': 'Add person information',
  'ADT^A31': 'Update person information',
  'ADT^A34': 'Merge patient information - patient ID only',
  'ADT^A40': 'Merge patient - patient identifier list',
  'ORU^R01': 'Unsolicited transmission of an observation',
  'ORU^R30': 'Unsolicited point-of-care observation without existing order',
  'ORM^O01': 'General order message',
  'OML^O21': 'Laboratory order',
  'ORL^O22': 'General laboratory order response',
  'RDE^O11': 'Pharmacy/treatment encoded order',
  'SIU^S12': 'Notification of new appointment booking',
  'SIU^S14': 'Notification of appointment modification',
  'SIU^S15': 'Notification of appointment cancellation',
  'MDM^T02': 'Original document notification and content',
  'DFT^P03': 'Post detail financial transaction',
  'VXU^V04': 'Unsolicited vaccination record update',
  'ACK': 'General acknowledgment',
};

export function describeMessageType(code: string, trigger: string): string | undefined {
  return MESSAGE_TYPES[`${code}^${trigger}`] ?? MESSAGE_TYPES[code];
}

export function fieldDef(segment: string, field: number): FieldDef | undefined {
  return SEGMENTS[segment]?.fields[field];
}

export function componentName(type: string, component: number): string | undefined {
  return DATA_TYPES[type]?.components[component - 1];
}

export function tableLookup(table: string | undefined, code: string): string | undefined {
  return table ? TABLES[table]?.[code] : undefined;
}
