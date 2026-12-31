/** Synthetic sample messages. All people, IDs and facilities are fictional. */

export interface Sample {
  id: string;
  label: string;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    id: 'adt-a01',
    label: 'ADT^A01 — Admission',
    text: [
      'MSH|^~\\&|REGADT|CITYGEN|EMR|CITYGEN|20261229083015+0300||ADT^A01^ADT_A01|MSG00001|P|2.5',
      'EVN|A01|20261229083015+0300',
      'PID|1||100234567^^^CITYGEN^MR~55512345678^^^GOV^NI||Yilmaz^Ayse^Nur^^Mrs.||19780412|F|||Ataturk Cd 12^Apt 4^Istanbul^^34000^TR||^PRN^PH^^90^212^5550101|||M',
      'NK1|1|Yilmaz^Mehmet|SPO|Ataturk Cd 12^Apt 4^Istanbul^^34000^TR|^PRN^PH^^90^532^5550199',
      'PV1|1|I|ICU^04^B^CITYGEN||||D1234^Kaya^Deniz^^^Dr.|||MED||||7|||D1234^Kaya^Deniz^^^Dr.|IN||||||||||||||||||||||||||20261229080000+0300',
      'AL1|1|DA|70618^Penicillin^RXNORM|SV|Anaphylaxis',
      'DG1|1||J18.9^Pneumonia, unspecified organism^I10||20261229|A',
    ].join('\r'),
  },
  {
    id: 'oru-lab',
    label: 'ORU^R01 — Lab results',
    text: [
      'MSH|^~\\&|LIS|CITYGEN-LAB|EMR|CITYGEN|20261229101500+0300||ORU^R01^ORU_R01|LAB778899|P|2.5',
      'PID|1||100234567^^^CITYGEN^MR||Yilmaz^Ayse^Nur||19780412|F',
      'PV1|1|I|ICU^04^B',
      'ORC|RE|ORD5521|LAB778899||CM',
      'OBR|1|ORD5521|LAB778899|58410-2^CBC panel - Blood by Automated count^LN|||20261229093000+0300|||||||||D1234^Kaya^Deniz||||||20261229101400+0300|||F',
      'OBX|1|NM|6690-2^Leukocytes [#/volume] in Blood^LN||14.2|10*3/uL^10*3/uL^UCUM|4.0-11.0|H|||F',
      'OBX|2|NM|718-7^Hemoglobin [Mass/volume] in Blood^LN||11.8|g/dL^g/dL^UCUM|12.0-16.0|L|||F',
      'OBX|3|NM|777-3^Platelets [#/volume] in Blood^LN||245|10*3/uL^10*3/uL^UCUM|150-400|N|||F',
      'OBX|4|ST|1988-5^C reactive protein [Mass/volume] in Serum or Plasma^LN||>90|mg/L^mg/L^UCUM|<5|HH|||F',
      'NTE|1|L|Critical value called to ICU nurse at 10:12.',
    ].join('\r'),
  },
  {
    id: 'oru-icu',
    label: 'ORU^R01 — ICU bedside monitor vitals',
    text: [
      'MSH|^~\\&|BEDSIDE-GW|CITYGEN-ICU|CIS|CITYGEN|20261229120005+0300||ORU^R01^ORU_R01|VS-000451|P|2.6|||AL|NE',
      'PID|1||100234567^^^CITYGEN^MR||Yilmaz^Ayse^Nur||19780412|F',
      'PV1|1|I|ICU^04^B',
      'OBR|1|||182777000^Monitoring of patient^SCT|||20261229120000+0300|||||||||||||||||F',
      'OBX|1|NM|147842^MDC_ECG_HEART_RATE^MDC||118|/min^/min^UCUM|60-100|H|||F|||20261229120000+0300||||MON-ICU04-B',
      'OBX|2|NM|150456^MDC_PULS_OXIM_SAT_O2^MDC||91|%^%^UCUM|94-100|L|||F|||20261229120000+0300||||MON-ICU04-B',
      'OBX|3|NM|151562^MDC_RESP_RATE^MDC||26|/min^/min^UCUM|12-20|H|||F|||20261229120000+0300||||MON-ICU04-B',
      'OBX|4|NM|150021^MDC_PRESS_BLD_NONINV_SYS^MDC||96|mm[Hg]^mmHg^UCUM|100-140|L|||F|||20261229120000+0300||||MON-ICU04-B',
      'OBX|5|NM|150022^MDC_PRESS_BLD_NONINV_DIA^MDC||58|mm[Hg]^mmHg^UCUM|60-90|L|||F|||20261229120000+0300||||MON-ICU04-B',
      'OBX|6|NM|150364^MDC_TEMP_BODY^MDC||38.6|Cel^Cel^UCUM|36.1-37.8|H|||F|||20261229120000+0300||||MON-ICU04-B',
    ].join('\r'),
  },
  {
    id: 'broken',
    label: 'Broken message (try the Issues tab)',
    text: [
      'MSH|^~\\&|APP|FAC|EMR|FAC|2026-12-29 10:00||ORU^R01|X1|P|2.5',
      'PID|1||||Doe^Jane||19900231|Q',
      'OBX|1|NM|8867-4^Heart rate^LN||ninety|/min|||||F',
      'OBX|3||8310-5^Body temperature^LN||37.1|Cel',
      'ZXY|custom|data',
    ].join('\r'),
  },
];
