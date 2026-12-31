/**
 * Syntax-highlighted HL7 editor: a transparent <textarea> over a highlighted <pre>,
 * kept scroll-synced. Text stays in a real textarea, so undo, IME, selection and
 * accessibility behave natively.
 */
import { h } from './dom';
import { analyze, locate, lineCol, type Analysis, type FieldLoc } from './hl7/locate';

export interface Mark {
  start: number;
  end: number;
  cls: string;
}

/** Highlighted fragment for any HL7 text (also used for read-only output like the ACK). */
export function highlightHl7(a: Analysis, marks: Mark[] = []): DocumentFragment {
  const text = a.text;
  const frag = document.createDocumentFragment();
  const tokens = a.lines.flatMap((l) => l.tokens);
  const points = new Set<number>([0, text.length]);
  for (const t of tokens) { points.add(t.start); points.add(t.end); }
  for (const m of marks) { points.add(Math.max(0, m.start)); points.add(Math.min(text.length, m.end)); }
  const sorted = [...points].sort((x, y) => x - y);
  let ti = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    const s = sorted[i];
    const e = sorted[i + 1];
    if (s === e) continue;
    while (ti < tokens.length && tokens[ti].end <= s) ti++;
    const tok = tokens[ti] && tokens[ti].start <= s && tokens[ti].end >= e ? tokens[ti] : undefined;
    const cls = [tok ? `t-${tok.kind}` : '', ...marks.filter((m) => m.start <= s && m.end >= e && m.end > m.start).map((m) => m.cls)]
      .filter(Boolean)
      .join(' ');
    const chunk = text.slice(s, e);
    frag.append(cls ? h('span', { class: cls }, chunk) : chunk);
  }
  return frag;
}

const MAX_HIGHLIGHT = 400_000;

export class Editor {
  readonly root: HTMLElement;
  readonly textarea: HTMLTextAreaElement;
  private readonly backdrop: HTMLPreElement;
  private readonly gutter: HTMLDivElement;
  private readonly gutterInner: HTMLDivElement;
  private gutterRows = -1;
  private caretRow = -1;
  private analysis: Analysis = analyze('');
  private marks: Mark[] = [];
  private active: [number, number] | null = null;
  private hoverLoc: FieldLoc | null = null;
  private charWidth = 0;

  onInput: () => void = () => {};
  /** Fired when the field under the caret (or mouse, if hovering) changes. */
  onLocation: (loc: FieldLoc | null, source: 'caret' | 'hover') => void = () => {};

  constructor(opts: { label: string; placeholder?: string; className?: string }) {
    this.backdrop = h('pre', { class: 'hl-backdrop', 'aria-hidden': 'true' });
    this.textarea = h('textarea', {
      class: 'hl-input', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
      'aria-label': opts.label, placeholder: opts.placeholder ?? '', wrap: 'off',
    });
    this.gutterInner = h('div', { class: 'gutter-inner' });
    this.gutter = h('div', { class: 'gutter', 'aria-hidden': 'true' }, this.gutterInner);
    this.root = h('div', { class: `editor ${opts.className ?? ''}` }, this.gutter, h('div', { class: 'code-area' }, this.backdrop, this.textarea));

    this.textarea.addEventListener('input', () => { this.refresh(); this.onInput(); this.emitCaret(); });
    this.textarea.addEventListener('scroll', () => this.syncScroll());
    this.textarea.addEventListener('blur', () => this.markCaretRow());
    for (const ev of ['keyup', 'click', 'select', 'focus']) this.textarea.addEventListener(ev, () => this.emitCaret());
    document.addEventListener('selectionchange', () => { if (document.activeElement === this.textarea) this.emitCaret(); });
    this.textarea.addEventListener('mousemove', (e) => this.onHover(e));
    this.textarea.addEventListener('mouseleave', () => { this.hoverLoc = null; this.emitCaret(); });
  }

  get value() { return this.textarea.value; }
  set value(v: string) {
    this.textarea.value = v;
    this.textarea.setSelectionRange(0, 0);
    this.textarea.scrollTop = 0;
    this.textarea.scrollLeft = 0;
    this.refresh();
  }
  get text() { return this.analysis; }

  /** Re-highlight. Call after changing marks. */
  refresh() {
    const text = this.textarea.value;
    this.analysis = analyze(text);
    this.renderGutter();
    const tooBig = text.length > MAX_HIGHLIGHT;
    this.root.classList.toggle('plain', tooBig);
    if (tooBig) { this.backdrop.replaceChildren(); return; }
    const marks = [...this.marks];
    if (this.active) marks.push({ start: this.active[0], end: this.active[1], cls: 'm-active' });
    const frag = highlightHl7(this.analysis, marks);
    frag.append('\n'); // keeps heights equal when the text ends in a newline
    this.backdrop.replaceChildren(frag);
    this.syncScroll();
  }

  setMarks(marks: Mark[]) { this.marks = marks; this.refresh(); }

  /** Softly highlight a range without moving the caret (e.g. hovered Structure row). */
  setActive(range: [number, number] | null) {
    if (range?.[0] === this.active?.[0] && range?.[1] === this.active?.[1]) return;
    this.active = range;
    this.refresh();
  }

  select(start: number, end: number, focus = true) {
    if (focus) this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(start, end);
    this.scrollTo(start);
    this.emitCaret();
  }

  scrollTo(offset: number) {
    const { row, col } = lineCol(this.analysis, offset);
    const cs = getComputedStyle(this.textarea);
    const lh = parseFloat(cs.lineHeight) || 20;
    const ta = this.textarea;
    const y = row * lh;
    if (y < ta.scrollTop || y > ta.scrollTop + ta.clientHeight - lh * 2) ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
    const x = col * this.measureChar();
    if (x < ta.clientWidth - 60) ta.scrollLeft = 0;
    else if (x < ta.scrollLeft || x > ta.scrollLeft + ta.clientWidth - 40) ta.scrollLeft = Math.max(0, x - ta.clientWidth / 3);
  }

  caretLocation(): FieldLoc | null {
    return locate(this.analysis, this.textarea.selectionStart);
  }

  /** Line numbers, with the caret line marked. */
  private renderGutter() {
    const rows = Math.max(1, this.analysis.rawLines.length);
    if (rows !== this.gutterRows) {
      this.gutterRows = rows;
      this.caretRow = -1;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < rows; i++) frag.append(h('div', {}, String(i + 1)));
      this.gutterInner.replaceChildren(frag);
      this.gutter.style.setProperty('--digits', String(Math.max(2, String(rows).length)));
    }
    this.markCaretRow();
  }

  private markCaretRow() {
    const focused = document.activeElement === this.textarea;
    const row = this.textarea.value && focused ? lineCol(this.analysis, this.textarea.selectionStart).row : -1;
    if (row === this.caretRow) return;
    this.gutterInner.children[this.caretRow]?.classList.remove('on');
    this.gutterInner.children[row]?.classList.add('on');
    this.caretRow = row;
  }

  private emitCaret() {
    this.markCaretRow();
    if (this.hoverLoc) return;
    this.onLocation(this.caretLocation(), 'caret');
  }

  private syncScroll() {
    this.backdrop.scrollTop = this.textarea.scrollTop;
    this.backdrop.scrollLeft = this.textarea.scrollLeft;
    this.gutterInner.style.transform = `translateY(${-this.textarea.scrollTop}px)`;
  }

  private measureChar(): number {
    if (this.charWidth) return this.charWidth;
    const probe = h('span', { class: 'hl-probe' }, 'M'.repeat(100));
    this.backdrop.append(probe);
    this.charWidth = probe.getBoundingClientRect().width / 100 || 7.8;
    probe.remove();
    return this.charWidth;
  }

  /** Monospace + no wrapping => the character under the mouse is plain arithmetic. */
  private onHover(e: MouseEvent) {
    const ta = this.textarea;
    const cs = getComputedStyle(ta);
    const rect = ta.getBoundingClientRect();
    const lh = parseFloat(cs.lineHeight) || 20;
    const x = e.clientX - rect.left - parseFloat(cs.paddingLeft) + ta.scrollLeft;
    const y = e.clientY - rect.top - parseFloat(cs.paddingTop) + ta.scrollTop;
    const row = Math.floor(y / lh);
    const col = Math.floor(x / this.measureChar());
    const raw = this.analysis.rawLines[row];
    let loc: FieldLoc | null = null;
    if (raw && col >= 0 && y >= 0 && raw.start + col < raw.end) loc = locate(this.analysis, raw.start + col + 0.5);
    if (loc?.start === this.hoverLoc?.start && loc?.line === this.hoverLoc?.line && loc?.end === this.hoverLoc?.end) return;
    this.hoverLoc = loc;
    if (loc) this.onLocation(loc, 'hover');
    else this.emitCaret();
  }
}
