/** Build an ACK for a message: sender/receiver swapped, MSA-2 = original MSH-10. */
import { findSegments, getValue, escapeValue, type Hl7Message } from './parser';
import { hl7Ts } from './generate';

export type AckCode = 'AA' | 'AE' | 'AR';

export interface AckOptions {
  code: AckCode;
  text?: string;
  /** Error location for ERR segment, e.g. "PID-5" (AE/AR only). */
  controlId?: string;
  now?: Date;
}

export function buildAck(msg: Hl7Message, opts: AckOptions): string {
  const d = msg.delimiters;
  const msh = findSegments(msg, 'MSH')[0];
  const enc = getValue(msh, 2) || `${d.component}${d.repetition}${d.escape}${d.subcomponent}`;
  const f = (n: number, c = 1) => escapeValue(getValue(msh, n, c), d);
  const hd = (n: number) => {
    const comps = (msh?.fields[n - 1]?.repetitions[0] ?? [['']]).map((c) => c.map((s) => escapeValue(s, d)).join(d.subcomponent));
    return comps.join(d.component);
  };
  const trigger = f(9, 2);
  const now = opts.now ?? new Date();
  const controlId = opts.controlId ?? `ACK${now.getTime()}`;
  const F = d.field;
  const mshOut = ['MSH' + F + enc, hd(5), hd(6), hd(3), hd(4), hl7Ts(now), '', `ACK${trigger ? d.component + trigger : ''}${d.component}ACK`, controlId, f(11) || 'P', hd(12) || '2.5'];
  const lines = [mshOut.join(F)];
  const text = opts.text ? escapeValue(opts.text, d) : '';
  lines.push(['MSA', opts.code, f(10), text].join(F).replace(new RegExp(`\\${F}+$`), ''));
  return lines.join('\r');
}
