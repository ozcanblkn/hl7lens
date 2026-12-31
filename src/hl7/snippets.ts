/**
 * Code that reads the selected field in popular HL7 libraries.
 *  - NHapi / HAPI Terser: "/.PID-5-1" — component/subcomponent 1-based, repetition
 *    0-based in parentheses; "/." searches for the segment anywhere in the structure.
 *  - python-hl7: the Accessor key "PID.F5.R1.C1" (all 1-based) avoids the
 *    MSH off-by-one of raw list indexing.
 */
export interface SnippetTarget {
  segment: string;
  /** 1-based occurrence of the segment in the message. */
  occurrence: number;
  field: number;
  /** 0-based repetition. */
  rep?: number;
  comp?: number;
  sub?: number;
}

export interface Snippet {
  id: 'nhapi' | 'hapi' | 'python' | 'hl7lens';
  label: string;
  language: string;
  code: string;
}

/** Segments that repeat through a group in the common message structures. */
const GROUP_OF: Record<string, string> = { OBX: 'OBSERVATION', OBR: 'ORDER_OBSERVATION', ORC: 'ORDER_OBSERVATION' };

function terserPath(t: SnippetTarget): string {
  const group = GROUP_OF[t.segment];
  const seg = t.occurrence <= 1 ? `.${t.segment}` : group ? `.${group}(${t.occurrence - 1})/${t.segment}` : `.${t.segment}(${t.occurrence - 1})`;
  let p = `/${seg}-${t.field}`;
  if (t.rep) p += `(${t.rep})`;
  if (t.comp) p += `-${t.comp}`;
  if (t.comp && t.sub && t.sub > 1) p += `-${t.sub}`;
  return p;
}

export function pythonKey(t: SnippetTarget): string {
  let k = `${t.segment}${t.occurrence > 1 ? t.occurrence : ''}.F${t.field}`;
  if (t.rep !== undefined || t.comp) k += `.R${(t.rep ?? 0) + 1}`;
  if (t.comp) k += `.C${t.comp}`;
  if (t.comp && t.sub && t.sub > 1) k += `.S${t.sub}`;
  return k;
}

export function snippets(t: SnippetTarget): Snippet[] {
  const path = terserPath(t);
  const groupNote = t.occurrence <= 1
    ? ''
    : GROUP_OF[t.segment]
      ? `// ${t.segment} #${t.occurrence} via its ${GROUP_OF[t.segment]} group (assumes ORU_R01 with one order).\n`
      : `// Works when ${t.segment} repeats directly; inside a group, address the group instead.\n`;
  const segIdx = t.occurrence - 1;
  const segExpr = segIdx ? `findSegments(msg, '${t.segment}')[${segIdx}]` : `findSegments(msg, '${t.segment}')[0]`;
  const args = [segExpr, String(t.field)];
  if (t.comp || t.sub || t.rep) args.push(String(t.comp ?? 1));
  if (t.sub || t.rep) args.push(String(t.sub ?? 1));
  if (t.rep) args.push(String(t.rep));
  return [
    {
      id: 'nhapi', label: 'NHapi (C#)', language: 'csharp',
      code: `using NHapi.Base.Parser;\nusing NHapi.Base.Util;\n\nvar msg = new PipeParser().Parse(text);\nvar terser = new Terser(msg);\n${groupNote}var value = terser.Get("${path}");`,
    },
    {
      id: 'hapi', label: 'HAPI (Java)', language: 'java',
      code: `import ca.uhn.hl7v2.DefaultHapiContext;\nimport ca.uhn.hl7v2.util.Terser;\n\nMessage msg = new DefaultHapiContext().getPipeParser().parse(text);\nTerser terser = new Terser(msg);\n${groupNote}String value = terser.get("${path}");`,
    },
    {
      id: 'python', label: 'python-hl7', language: 'python',
      code: `import hl7\n\nmsg = hl7.parse(text.replace("\\n", "\\r"))\n# Accessor keys are 1-based: SEG[n].F<field>.R<rep>.C<comp>.S<sub>\nvalue = msg["${pythonKey(t)}"]`,
    },
    {
      id: 'hl7lens', label: 'hl7lens (TS)', language: 'typescript',
      code: `import { parse, findSegments, getValue } from './hl7/parser';\n\nconst msg = parse(text);\n// component/sub are 1-based, repetition is 0-based\nconst value = getValue(${args.join(', ')});`,
    },
  ];
}
