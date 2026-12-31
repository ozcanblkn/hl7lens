import './style.css';
import { parse, serialize, fieldText, getValue, findSegments, type Hl7Message, type Hl7Segment, type Hl7Field, Hl7ParseError } from './hl7/parser';
import { SEGMENTS, componentName, describeMessageType, fieldDef, tableLookup } from './hl7/dictionary';
import { formatTsHuman } from './hl7/datetime';
import { toFhir } from './hl7/fhir';
import { validate, type Issue } from './hl7/validate';
import { anonymize } from './hl7/anonymize';
import { analyze, rangeOf, type FieldLoc } from './hl7/locate';
import { splitBatch, messagesOf, joinBatch, type BatchPart } from './hl7/batch';
import { search, formatPath } from './hl7/search';
import { extractResults } from './hl7/results';
import { diffMessages, type DiffEntry } from './hl7/diff';
import { generateMessage, GENERATED_TYPES, type GeneratedType } from './hl7/generate';
import { buildAck, type AckCode } from './hl7/ack';
import { snippets } from './hl7/snippets';
import { SAMPLES } from './samples';
import { decodeShare, encodeShare } from './share';
import { h, $, toast, copy, download, nodes } from './dom';
import { Editor, highlightHl7, type Mark } from './editor';

// ---------- theme (before first paint as far as a module script allows) ----------
type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'hl7lens-theme';
let theme: Theme = (localStorage.getItem(THEME_KEY) as Theme) || 'system';
const applyTheme = () => {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const btn = document.getElementById('theme');
  if (btn) btn.textContent = theme === 'light' ? '☀ Light' : theme === 'dark' ? '☾ Dark' : '◐ System';
};
applyTheme();

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';

// ---------- layout ----------
type Tab = 'structure' | 'results' | 'fhir' | 'issues' | 'ack' | 'compare' | 'code';
const TABS: [Tab, string][] = [
  ['structure', 'Structure'], ['results', 'Results'], ['fhir', 'FHIR R4'], ['issues', 'Issues'],
  ['ack', 'ACK'], ['compare', 'Compare'], ['code', 'Code'],
];

const editor = new Editor({ label: 'HL7 v2 message', placeholder: 'Paste an HL7 v2 message (MSH|^~\\&|…), drop a .hl7 file, or press Alt+N for a test message' });
const editorB = new Editor({ label: 'Message B for comparison', placeholder: 'Paste message B here — or use “Copy A → B” and edit it', className: 'small' });

const app = $('#app');
app.append(
  h('header', { class: 'top' },
    h('div', { class: 'brand' },
      // The mark is HL7's own signature: the five delimiters from MSH-1 and MSH-2.
      h('span', { class: 'logo', 'aria-hidden': 'true' },
        h('span', { class: 't-fs' }, '|'), h('span', { class: 't-cs' }, '^'), h('span', { class: 't-rs' }, '~'),
        h('span', { class: 't-esc' }, '\\'), h('span', { class: 't-ss' }, '&')),
      h('h1', {}, 'hl7lens'),
      h('span', { class: 'tag' }, 'Read, check and convert HL7 v2 messages'),
    ),
    h('div', { class: 'top-actions' },
      h('span', { class: 'privacy', title: 'hl7lens has no backend and its CSP forbids network requests. Your message never leaves this tab.' }, 'Runs only in this tab'),
      h('button', { id: 'search-btn', class: 'ghost kbd-btn', title: `Jump to a field (${MOD}+K)` }, 'Find field ', h('kbd', {}, `${MOD} K`)),
      h('button', { id: 'theme', class: 'ghost', title: 'Theme (Alt+T)' }),
      h('button', { id: 'help-btn', class: 'ghost', title: 'Keyboard shortcuts (?)', 'aria-label': 'Keyboard shortcuts' }, '?'),
    ),
  ),
  h('div', { class: 'toolbar' },
    h('button', { id: 'open', title: `Open .hl7 / .txt files (${MOD}+O) — or drop them on the editor` }, 'Open…'),
    h('input', { type: 'file', id: 'file', accept: '.hl7,.txt,.msg,.dat,text/plain', multiple: true, hidden: true }),
    h('select', { id: 'sample', 'aria-label': 'Load a sample message' },
      h('option', { value: '' }, 'Samples…'),
      ...SAMPLES.map((s) => h('option', { value: s.id }, s.label)),
    ),
    h('select', { id: 'gen', 'aria-label': 'Generate a new test message', title: 'Fake but realistic data, different every time (Alt+N)' },
      h('option', { value: '' }, '✦ New test message…'),
      ...GENERATED_TYPES.map((t) => h('option', { value: t }, t)),
    ),
    h('span', { class: 'sep' }),
    h('button', { id: 'anon', title: 'Replace names, IDs, addresses and phones with consistent fake values (Alt+A)' }, 'Anonymize'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'providers' }), 'incl. clinicians'),
    h('button', { id: 'share', title: 'The link contains the message (compressed) — nothing is uploaded' }, 'Share link'),
    h('button', { id: 'clear', class: 'ghost' }, 'Clear'),
  ),
  h('main', { class: 'panes' },
    h('section', { class: 'pane left', id: 'left' },
      h('div', { id: 'batchbar', class: 'batchbar', hidden: true }),
      editor.root,
      h('div', { class: 'statusbar', id: 'status', 'aria-live': 'polite' }),
      h('div', { class: 'drop-hint' }, 'Drop .hl7 / .txt files'),
    ),
    h('section', { class: 'pane right' },
      h('div', { id: 'summary', class: 'passport', 'aria-live': 'polite' }),
      h('nav', { class: 'tabs', role: 'tablist' },
        ...TABS.map(([id, label]) => h('button', { role: 'tab', 'data-tab': id, id: `tab-${id}` }, label,
          id === 'issues' ? h('span', { id: 'issue-count', class: 'badge' }, '0') : null,
          id === 'results' ? h('span', { id: 'result-count', class: 'badge' }, '0') : null,
        )),
      ),
      h('div', { id: 'view', class: 'view', role: 'tabpanel' }),
    ),
  ),
  h('footer', {},
    'Open source · MIT · ',
    h('a', { href: 'https://github.com/ozcanblkn/hl7lens', target: '_blank', rel: 'noopener' }, 'GitHub'),
    ' · Not a medical device. Works offline once loaded — install it as an app from your browser menu.',
  ),
  h('div', { id: 'toast', class: 'toast', role: 'status' }),
);

const view = $('#view');
const statusEl = $('#status');

// ---------- state ----------
let currentTab: Tab = 'structure';
let parts: BatchPart[] = [];
let msgParts: BatchPart[] = [];
let selected = 0;
let message: Hl7Message | null = null;
let parseError: string | null = null;
let issues: Issue[] = [];
let caretLoc: FieldLoc | null = null;
let ackCode: AckCode = 'AA';
let ackText = '';
let ignoreVolatile = true;
let lastGenerated: GeneratedType = 'ORU^R01';

const lineOffset = () => msgParts[selected]?.firstLine ?? 0;
const globalLine = (local: number) => local + lineOffset();

function update(keepSelection = true) {
  const text = editor.value;
  parts = splitBatch(text);
  msgParts = messagesOf(parts);
  if (!keepSelection || selected >= msgParts.length) selected = 0;
  analyseSelected();
}

function analyseSelected() {
  message = null;
  parseError = null;
  issues = [];
  const text = editor.value;
  if (text.trim()) {
    try {
      message = parse(msgParts[selected]?.text ?? text);
      issues = validate(message);
      const stray = parts.filter((p) => p.kind === 'wrapper' && !/^(FHS|FTS|BHS|BTS)/.test(p.text));
      if (stray.length) issues.unshift({ severity: 'warning', message: `${stray.length} line(s) before the first MSH are ignored.` });
    } catch (e) {
      parseError = e instanceof Hl7ParseError ? e.message : `Could not parse: ${(e as Error).message}`;
    }
  }
  updateMarks();
  renderBatchBar();
  renderSummary();
  render();
  showStatus(caretLoc);
}

// ---------- editor marks (issues + diff) ----------
let diffEntries: DiffEntry[] = [];

function issueMarks(): Mark[] {
  const a = editor.text;
  const marks: Mark[] = [];
  for (const i of issues) {
    if (i.line === undefined || i.severity === 'info') continue;
    const m = /^([A-Z0-9]{3})-(\d+)/.exec(i.location ?? '');
    const range = (m && rangeOf(a, globalLine(i.line), Number(m[2]))) || rangeOf(a, globalLine(i.line), 0);
    if (range && range[1] > range[0]) marks.push({ start: range[0], end: range[1], cls: i.severity === 'error' ? 'm-err' : 'm-warn' });
  }
  return marks;
}

/** Range of a diff entry; whole-segment entries (field 0) cover the line. */
function diffRange(ed: Editor, line: number, d: DiffEntry): [number, number] | null {
  if (d.field === 0) { const l = ed.text.lines.find((x) => x.line === line); return l ? [l.start, l.end] : null; }
  return rangeOf(ed.text, line, d.field, d.rep, d.comp, d.sub);
}

function diffMarks(side: 'A' | 'B'): Mark[] {
  if (currentTab !== 'compare') return [];
  const ed = side === 'A' ? editor : editorB;
  const marks: Mark[] = [];
  for (const d of diffEntries) {
    const line = side === 'A' ? d.leftLine : d.rightLine;
    if (line === undefined) continue;
    const r = diffRange(ed, side === 'A' ? globalLine(line) : line, d);
    if (r) marks.push({ start: r[0], end: r[1], cls: `m-${d.kind}` });
  }
  return marks;
}

function updateMarks() {
  editor.setMarks([...issueMarks(), ...diffMarks('A')]);
}

// ---------- header summary & batch bar ----------
function msgLabel(msg: Hl7Message | null) {
  const msh = msg?.segments.find((x) => x.name === 'MSH');
  const code = getValue(msh, 9, 1);
  const trig = getValue(msh, 9, 2);
  return { code, trig, type: `${code}${trig ? `^${trig}` : ''}`, id: getValue(msh, 10), version: getValue(msh, 12) };
}

function renderSummary() {
  const s = $('#summary');
  const count = $('#issue-count');
  const errors = issues.filter((i) => i.severity === 'error').length;
  count.textContent = String(issues.length);
  count.className = `badge ${errors ? 'err' : issues.length ? 'warn' : 'ok'}`;
  const resultCount = message ? findSegments(message, 'OBX').length : 0;
  $('#result-count').textContent = String(resultCount);
  $('#tab-results').hidden = resultCount === 0;
  if (currentTab === 'results' && !resultCount) currentTab = 'structure';
  if (!message) {
    s.classList.toggle('bad', !!parseError);
    s.replaceChildren(parseError ? h('span', { class: 'pp-desc' }, parseError) : h('span', { class: 'pp-desc muted' }, 'No message yet'));
    return;
  }
  s.classList.remove('bad');
  const l = msgLabel(message);
  const desc = describeMessageType(l.code, l.trig);
  s.replaceChildren(...nodes(
    h('code', { class: 'pp-type' }, l.type || '?'),
    h('span', { class: 'pp-desc' }, desc || 'Unknown message type'),
    h('span', { class: 'pp-meta' },
      h('span', { title: 'MSH-12 Version ID' }, h('b', {}, 'v'), l.version || '?'),
      h('span', {}, h('b', {}, String(message.segments.length)), ' segments'),
      l.id ? h('span', { title: 'MSH-10 Message Control ID' }, h('b', {}, 'ID '), l.id) : null,
    ),
  ));
}

function renderBatchBar() {
  const bar = $('#batchbar');
  if (msgParts.length < 2) { bar.hidden = true; bar.replaceChildren(); return; }
  bar.hidden = false;
  const chips = msgParts.map((p, i) => {
    let label = `#${i + 1}`;
    let bad = false;
    try {
      const m = parse(p.text);
      const l = msgLabel(m);
      label += ` ${l.type}${l.id ? ` · ${l.id}` : ''}`;
      if (msgParts.length <= 300) bad = validate(m).some((x) => x.severity === 'error');
    } catch { bad = true; }
    return h('button', {
      class: `chip${i === selected ? ' on' : ''}${bad ? ' bad' : ''}`, role: 'option', 'aria-selected': String(i === selected),
      title: bad ? 'Has errors' : '',
      onclick: () => selectMessage(i, true),
    }, label);
  });
  bar.replaceChildren(
    h('span', { class: 'batch-count' }, `${msgParts.length} messages`),
    h('div', { class: 'chips', role: 'listbox', 'aria-label': 'Messages in this file' }, ...chips),
    h('button', { onclick: () => doAnonymize(), title: 'One salt for the whole file: the same patient gets the same fake identity in every message' }, 'Anonymize all'),
    h('button', { onclick: () => download(joinBatch(parts, '\r') + '\r', 'messages.hl7', 'x-application/hl7-v2+er7'), title: 'Download the whole file (CR segment separators)' }, 'Download all'),
  );
  (bar.querySelector('.chip.on') as HTMLElement | null)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function selectMessage(i: number, jump: boolean) {
  if (i === selected && !jump) return;
  selected = i;
  analyseSelected();
  if (jump) {
    const line = editor.text.lines.find((l) => l.line === msgParts[i].firstLine);
    if (line) editor.select(line.start, line.start, true);
  }
}

// ---------- status bar ----------
function occurrenceOf(loc: FieldLoc): number {
  const from = lineOffset();
  return editor.text.lines.filter((l) => l.line >= from && l.line <= loc.line && l.segment === loc.segment).length;
}

function isComposite(segment: string, field: number, loc: { comp?: number; sub?: number }) {
  const fd = fieldDef(segment, field);
  return (fd && componentName(fd.type, 1) !== undefined) || (loc.comp ?? 0) > 1 || (loc.sub ?? 0) > 1;
}

function describeLoc(loc: FieldLoc) {
  const occurrence = occurrenceOf(loc);
  const composite = isComposite(loc.segment, loc.field, loc);
  const path = loc.field === 0
    ? formatPath({ segment: loc.segment, occurrence })
    : formatPath({ segment: loc.segment, occurrence, field: loc.field, rep: loc.rep, comp: composite ? loc.comp : undefined, sub: loc.sub });
  const fd = fieldDef(loc.segment, loc.field);
  const cname = composite && fd ? componentName(fd.type, loc.comp) : undefined;
  const segName = SEGMENTS[loc.segment]?.name ?? (loc.segment.startsWith('Z') ? 'Custom segment' : '');
  return { path, occurrence, composite, fd, cname, segName };
}

function showStatus(loc: FieldLoc | null) {
  if (!loc) {
    statusEl.replaceChildren(h('span', { class: 'muted' }, editor.value ? 'Move the caret or the mouse over a field' : `Tip: ${MOD}+K jumps to any field — try “PID-5” or “birth”`));
    return;
  }
  const d = describeLoc(loc);
  const pos = editor.text.rawLines.findIndex((r) => r.analysed >= 0 && editor.text.lines[r.analysed].line === loc.line);
  const name = loc.field === 0 ? d.segName : d.cname ? `${d.cname}` : d.fd?.name ?? '';
  statusEl.replaceChildren(...nodes(
    h('code', { class: 'st-path' }, d.path),
    h('span', { class: 'st-name' }, name),
    loc.field && d.cname && d.fd ? h('span', { class: 'muted' }, `in ${d.fd.name}`) : null,
    d.fd && !d.cname ? h('span', { class: 'ftype' }, d.fd.type) : null,
    h('span', { class: 'st-pos muted' }, `Ln ${pos + 1}`),
  ));
}

editor.onInput = () => { clearTimeout(timer); timer = window.setTimeout(() => update(), 150); };
let timer: number | undefined;

editor.onLocation = (loc, source) => {
  showStatus(loc);
  if (source === 'hover') return;
  caretLoc = loc;
  if (loc && msgParts.length > 1) {
    const idx = msgParts.findIndex((p) => loc.line >= p.firstLine && loc.line < p.firstLine + p.lineCount);
    if (idx >= 0 && idx !== selected) { selectMessage(idx, false); return; }
  }
  highlightRow(loc);
  if (currentTab === 'code') render();
};

function highlightRow(loc: FieldLoc | null) {
  view.querySelectorAll('.current').forEach((e) => e.classList.remove('current'));
  if (!loc || currentTab !== 'structure') return;
  const local = loc.line - lineOffset();
  const row = view.querySelector<HTMLElement>(`tr[data-line="${local}"][data-field="${loc.field}"]`)
    ?? view.querySelector<HTMLElement>(`details[data-line="${local}"] summary`);
  if (!row) return;
  row.classList.add('current');
  row.querySelector(`[data-comp="${loc.comp}"]`)?.classList.add('current');
  row.scrollIntoView({ block: 'nearest' });
}

/** Select a field (local line) in the editor. */
function selectField(localLine: number, field: number, rep?: number, comp?: number, sub?: number) {
  const r = rangeOf(editor.text, globalLine(localLine), field, rep, comp, sub) ?? rangeOf(editor.text, globalLine(localLine), 0);
  if (r) editor.select(r[0], r[1]);
}

// ---------- rendering ----------
function render() {
  view.replaceChildren();
  view.classList.toggle('flush', currentTab === 'compare');
  view.classList.toggle('tree', currentTab === 'structure' && !!message && !parseError);
  document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
    const on = b.dataset.tab === currentTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  if (currentTab === 'compare') { renderCompare(); return; }
  if (parseError) { view.append(h('p', { class: 'empty error' }, parseError)); return; }
  if (!message) { view.append(emptyState()); return; }
  if (currentTab === 'structure') { renderStructure(message); highlightRow(caretLoc); }
  else if (currentTab === 'results') renderResults(message);
  else if (currentTab === 'fhir') renderFhir(message);
  else if (currentTab === 'issues') renderIssues();
  else if (currentTab === 'ack') renderAck(message);
  else renderCode();
}

function emptyState() {
  return h('div', { class: 'empty start' },
    h('pre', { class: 'empty-art', 'aria-hidden': 'true' }, highlightHl7(analyze('MSH|^~\\&|LAB|CITY|EMR|CITY|20261231||ORU^R01|1|P|2.5\nPID|1||100234567^^^CITY^MR||Doe^Jane'))),
    h('h2', {}, 'Paste an HL7 v2 message to start'),
    h('p', {}, 'Or drop .hl7 files on the editor. To try it out, make a test message with fake patient data:'),
    h('div', { class: 'empty-actions' },
      ...GENERATED_TYPES.map((t) => h('button', { onclick: () => newTestMessage(t) }, t)),
    ),
    h('p', { class: 'muted small' }, 'Nothing you paste leaves this tab. ', h('kbd', {}, `${MOD} K`), ' jumps to any field once a message is loaded.'),
  );
}

// ---------- Structure ----------
function renderStructure(msg: Hl7Message) {
  const issuesByLine = new Map<number, Issue[]>();
  for (const i of issues) if (i.line !== undefined) issuesByLine.set(i.line, [...(issuesByLine.get(i.line) ?? []), i]);

  for (const seg of msg.segments) {
    const def = SEGMENTS[seg.name];
    const segIssues = issuesByLine.get(seg.line) ?? [];
    const flagged = new Set(segIssues.map((i) => i.location));
    const card = h('details', { class: 'seg', open: true, 'data-line': String(seg.line) },
      h('summary', {},
        h('span', { class: 'seg-name' }, seg.name),
        h('span', { class: 'seg-desc' }, def?.name ?? (seg.name.startsWith('Z') ? 'Custom segment' : 'Unknown segment')),
        segIssues.some((i) => i.severity === 'error') ? h('span', { class: 'dot err', title: 'Has errors' }) : null,
        h('span', { class: 'seg-line' }, `line ${globalLine(seg.line) + 1}`),
      ),
    );
    const table = h('table', { class: 'fields' });
    for (const field of seg.fields) {
      if (!fieldText(field, msg.delimiters)) continue;
      table.append(fieldRow(seg, field, msg, flagged.has(`${seg.name}-${field.index}`)));
    }
    card.append(table);
    view.append(card);
  }
}

function fieldRow(seg: Hl7Segment, field: Hl7Field, msg: Hl7Message, flagged: boolean): HTMLTableRowElement {
  const fd = fieldDef(seg.name, field.index);
  const loc = `${seg.name}-${field.index}`;
  const valueCell = h('td', { class: 'val' });

  const reps = field.repetitions.map((r, i) => [r, i] as const).filter(([r]) => r.some((c) => c.some((s) => s)));
  reps.forEach(([rep, ri]) => {
    const block = h('div', { class: 'rep' });
    if (field.repetitions.length > 1) block.append(h('span', { class: 'rep-idx' }, `[${ri + 1}]`));
    const nonEmpty = rep.filter((c) => c.some((s) => s)).length;
    if (rep.length === 1 || (nonEmpty <= 1 && rep[0]?.[0])) {
      block.append(valueWithHints(rep[0].join(msg.delimiters.subcomponent), fd?.type, fd?.table));
    } else {
      const list = h('dl', { class: 'comps' });
      rep.forEach((comp, ci) => {
        const v = comp.join(msg.delimiters.subcomponent);
        if (!v) return;
        list.append(
          h('dt', { 'data-comp': String(ci + 1), 'data-rep': String(ri) }, `${loc}.${ci + 1}`, h('span', { class: 'cname' }, componentName(fd?.type ?? '', ci + 1) ?? '')),
          h('dd', { 'data-comp': String(ci + 1), 'data-rep': String(ri) }, valueWithHints(v, ci === 0 && fd?.type === 'TS' ? 'TS' : undefined, undefined)),
        );
      });
      block.append(list);
    }
    valueCell.append(block);
  });

  return h('tr', { class: flagged ? 'flagged' : '', 'data-line': String(seg.line), 'data-field': String(field.index), title: 'Click to select in the editor' },
    h('th', {}, h('code', {}, loc)),
    h('td', { class: 'fname' }, fd?.name ?? '', fd ? h('span', { class: 'ftype' }, fd.type) : null),
    valueCell,
  );
}

function valueWithHints(v: string, type?: string, table?: string): Node {
  const span = h('span', { class: 'v' }, v);
  const hints: string[] = [];
  if (type === 'TS' || type === 'DT' || type === 'DTM') { const human = formatTsHuman(v); if (human && human !== v) hints.push(human); }
  const lookup = tableLookup(table, v);
  if (lookup) hints.push(lookup);
  return hints.length ? h('span', {}, span, h('span', { class: 'hint' }, hints.join(' · '))) : span;
}

// Structure interactions via delegation: click selects, hover previews in the editor.
view.addEventListener('click', (e) => {
  if (currentTab !== 'structure') return;
  const target = e.target as HTMLElement;
  const tr = target.closest<HTMLElement>('tr[data-field]');
  if (!tr) return;
  const comp = target.closest<HTMLElement>('[data-comp]');
  selectField(Number(tr.dataset.line), Number(tr.dataset.field),
    comp ? Number(comp.dataset.rep) : undefined, comp ? Number(comp.dataset.comp) : undefined);
});
view.addEventListener('mouseover', (e) => {
  if (currentTab !== 'structure') return;
  const target = e.target as HTMLElement;
  const tr = target.closest<HTMLElement>('tr[data-field]');
  if (!tr) { editor.setActive(null); return; }
  const comp = target.closest<HTMLElement>('[data-comp]');
  editor.setActive(rangeOf(editor.text, globalLine(Number(tr.dataset.line)), Number(tr.dataset.field),
    comp ? Number(comp.dataset.rep) : undefined, comp ? Number(comp.dataset.comp) : undefined));
});
view.addEventListener('mouseleave', () => editor.setActive(null));

// ---------- Results ----------
function renderResults(msg: Hl7Message) {
  const rows = extractResults(msg);
  const abnormal = rows.filter((r) => !['normal', 'none'].includes(r.level)).length;
  const csv = [['Set', 'Code', 'Name', 'Value', 'Units', 'Reference range', 'Flag', 'Status', 'Time'],
    ...rows.map((r) => [r.setId, r.code, r.name, r.value, r.units, r.range, r.flag, r.status, r.time])]
    .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  view.append(
    h('div', { class: 'bar' },
      h('span', {}, `${rows.length} result${rows.length === 1 ? '' : 's'}`, abnormal ? h('span', { class: 'pill high' }, `${abnormal} abnormal`) : null),
      h('button', { onclick: () => copy(csv, 'CSV') }, 'Copy CSV'),
    ),
  );
  let panel: string | null = null;
  const table = h('table', { class: 'results' },
    h('thead', {}, h('tr', {}, ...['#', 'Test', 'Value', 'Units', 'Ref. range', 'Flag', 'Status', 'Time'].map((c) => h('th', {}, c)))),
  );
  const body = h('tbody', {});
  for (const r of rows) {
    if (r.panel !== panel) {
      panel = r.panel;
      if (panel) body.append(h('tr', { class: 'panel' }, h('td', { colspan: '8' }, panel)));
    }
    const human = formatTsHuman(r.time);
    body.append(h('tr', { class: `lvl-${r.level}`, title: 'Click to select OBX-5 in the editor', onclick: () => selectField(r.line, 5) },
      h('td', { class: 'muted' }, r.setId),
      h('td', {}, h('div', { class: 'test-name' }, r.name), h('div', { class: 'test-code' }, [r.code, r.system].filter(Boolean).join(' · '), r.device ? ` · ${r.device}` : '')),
      h('td', { class: 'res-val' }, r.value),
      h('td', { class: 'mono' }, r.units),
      h('td', { class: 'mono muted nowrap' }, r.range),
      h('td', {}, r.flag ? h('span', { class: `pill ${r.level}`, title: tableLookup('0078', r.flag) ?? '' }, r.flag) : null),
      h('td', { title: tableLookup('0085', r.status) ?? '' }, r.status),
      h('td', { class: 'muted nowrap', title: r.time }, human || r.time),
    ));
  }
  table.append(body);
  view.append(h('div', { class: 'table-wrap' }, table));
}

// ---------- FHIR ----------
function renderFhir(msg: Hl7Message) {
  const { bundle, notes } = toFhir(msg);
  const json = JSON.stringify(bundle, null, 2);
  const count = (bundle.entry as unknown[]).length;
  view.append(...nodes(
    h('div', { class: 'bar' },
      h('span', {}, `Bundle with ${count} resource${count === 1 ? '' : 's'}`),
      h('button', { onclick: () => copy(json, 'FHIR JSON') }, 'Copy JSON'),
      h('button', { onclick: () => download(json, 'bundle.json', 'application/fhir+json') }, 'Download'),
    ),
    notes.length ? h('ul', { class: 'notes' }, ...notes.map((n) => h('li', {}, n))) : null,
    h('pre', { class: 'json' }, highlightJson(json)),
  ));
}

function highlightJson(json: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  let last = 0;
  for (const m of json.matchAll(re)) {
    frag.append(json.slice(last, m.index));
    const cls = m[1] ? (m[2] ? 'k' : 's') : m[3] ? 'b' : 'n';
    frag.append(h('span', { class: `j-${cls}` }, m[1] ?? m[0]));
    if (m[2]) frag.append(m[2]);
    last = m.index! + m[0].length;
  }
  frag.append(json.slice(last));
  return frag;
}

// ---------- Issues ----------
function renderIssues() {
  if (!issues.length) { view.append(h('p', { class: 'empty ok' }, '✓ No issues found.')); return; }
  const order = { error: 0, warning: 1, info: 2 };
  const list = h('ul', { class: 'issues' });
  for (const i of [...issues].sort((a, b) => order[a.severity] - order[b.severity])) {
    const m = /^([A-Z0-9]{3})-(\d+)/.exec(i.location ?? '');
    list.append(h('li', { class: i.severity },
      h('span', { class: 'sev' }, i.severity),
      i.location ? h('code', {}, i.location) : null,
      h('span', {}, i.message),
      i.line !== undefined ? h('button', { class: 'link', onclick: () => selectField(i.line!, m ? Number(m[2]) : 0) }, `line ${globalLine(i.line) + 1}`) : null,
    ));
  }
  view.append(list);
}

// ---------- ACK ----------
function renderAck(msg: Hl7Message) {
  const text = buildAck(msg, { code: ackCode, text: ackCode === 'AA' ? undefined : ackText || undefined });
  const display = text.replace(/\r/g, '\n');
  const seg = (code: AckCode, label: string) =>
    h('button', { class: `seg-btn${ackCode === code ? ' on' : ''}`, 'aria-pressed': String(ackCode === code), onclick: () => { ackCode = code; render(); } }, h('b', {}, code), ` ${label}`);
  const textInput = h('input', {
    type: 'text', class: 'text-input', placeholder: 'MSA-3 text message (optional)', value: ackText, 'aria-label': 'MSA-3 text message',
    disabled: ackCode === 'AA',
    oninput: (e: Event) => {
      ackText = (e.target as HTMLInputElement).value;
      const pre = $('#ack-out');
      const t = buildAck(msg, { code: ackCode, text: ackText || undefined }).replace(/\r/g, '\n');
      pre.replaceChildren(highlightHl7(analyze(t)));
      pre.dataset.text = t;
    },
  });
  const l = msgLabel(msg);
  view.append(
    h('p', { class: 'lead' }, `Acknowledgement for ${l.type || 'this message'} `, h('code', {}, l.id || '(no MSH-10)'),
      ' — sender and receiver swapped, MSA-2 = original MSH-10, version and processing ID copied.'),
    h('div', { class: 'bar wrap' },
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Acknowledgement code' },
        seg('AA', 'Accept'), seg('AE', 'Error'), seg('AR', 'Reject')),
      textInput,
      h('button', { onclick: () => copy($('#ack-out').dataset.text ?? display, 'ACK') }, 'Copy'),
      h('button', { class: 'ghost', title: 'Open this ACK in the editor', onclick: () => { setText(($('#ack-out').dataset.text ?? display)); } }, 'Open in editor'),
    ),
    h('pre', { class: 'code-block hl7', id: 'ack-out', 'data-text': display }, highlightHl7(analyze(display))),
    h('p', { class: 'muted small' }, 'MSH-7 uses the current time (UTC) and MSH-10 a new unique control ID each time.'),
  );
}

// ---------- Compare ----------
function renderCompare() {
  const ignore = h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: ignoreVolatile, onchange: (e: Event) => { ignoreVolatile = (e.target as HTMLInputElement).checked; renderDiff(); } }),
    'Ignore MSH-7 / MSH-10');
  view.append(
    h('div', { class: 'compare-head' },
      h('div', { class: 'bar wrap' },
        h('span', {}, h('b', {}, 'A'), ' = selected message on the left · ', h('b', {}, 'B'), ' = below'),
        ignore,
        h('button', { onclick: () => { editorB.value = msgParts[selected]?.text ?? editor.value; renderDiff(); editorB.textarea.focus(); } }, 'Copy A → B'),
        h('button', { onclick: () => { const a = editor.value; setText(editorB.value); editorB.value = a; renderDiff(); } }, 'Swap A ⇄ B'),
      ),
      editorB.root,
    ),
    h('div', { id: 'diff-out', class: 'diff-out' }),
  );
  renderDiff();
}

function renderDiff() {
  const out = document.getElementById('diff-out');
  diffEntries = [];
  if (!out) { updateMarks(); return; }
  out.replaceChildren();
  const finish = () => { updateMarks(); editorB.setMarks(diffMarks('B')); };
  if (!message) { out.append(h('p', { class: 'empty' }, 'Message A (left) does not parse yet.')); return finish(); }
  if (!editorB.value.trim()) { out.append(h('p', { class: 'empty' }, 'Paste message B above to see a field-by-field diff.')); return finish(); }
  let b: Hl7Message;
  try { b = parse(messagesOf(splitBatch(editorB.value))[0]?.text ?? editorB.value); } catch (e) {
    out.append(h('p', { class: 'empty error' }, `Message B: ${(e as Error).message}`));
    return finish();
  }
  diffEntries = diffMessages(message, b, { ignore: ignoreVolatile ? ['MSH-7', 'MSH-10'] : [] });
  const count = (k: string) => diffEntries.filter((d) => d.kind === k).length;
  if (!diffEntries.length) {
    out.append(h('p', { class: 'empty ok' }, `✓ Identical${ignoreVolatile ? ' (ignoring MSH-7 / MSH-10)' : ''}.`));
    return finish();
  }
  out.append(h('div', { class: 'bar' },
    h('span', {}, h('span', { class: 'pill changed' }, `${count('changed')} changed`), h('span', { class: 'pill added' }, `${count('added')} added`), h('span', { class: 'pill removed' }, `${count('removed')} removed`)),
  ));
  const table = h('table', { class: 'diff' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Field'), h('th', {}, 'A'), h('th', {}, 'B'))));
  const body = h('tbody', {});
  for (const d of diffEntries) {
    const fd = fieldDef(d.segment, d.field);
    const cn = fd && d.comp && isComposite(d.segment, d.field, d) ? componentName(fd.type, d.comp) : undefined;
    const cname = cn !== fd?.name ? cn : undefined;
    body.append(h('tr', {
      class: `d-${d.kind}`, title: 'Click to select in both editors',
      onclick: () => {
        if (d.rightLine !== undefined) { const r = diffRange(editorB, d.rightLine, d); if (r) editorB.select(r[0], r[1], false); }
        if (d.leftLine !== undefined) { const r = diffRange(editor, globalLine(d.leftLine), d); if (r) editor.select(r[0], r[1]); }
      },
    },
      h('td', {}, h('code', {}, d.path), h('div', { class: 'muted small' }, d.field === 0 ? `whole segment ${d.kind}` : [fd?.name, cname].filter(Boolean).join(' › '))),
      h('td', { class: 'mono side-a' }, d.left || h('span', { class: 'muted' }, '—')),
      h('td', { class: 'mono side-b' }, d.right || h('span', { class: 'muted' }, '—')),
    ));
  }
  table.append(body);
  out.append(h('div', { class: 'table-wrap' }, table));
  finish();
}

let timerB: number | undefined;
editorB.onInput = () => { clearTimeout(timerB); timerB = window.setTimeout(renderDiff, 150); };

// ---------- Code snippets ----------
function renderCode() {
  const loc = caretLoc;
  if (!loc || loc.field === 0) {
    view.append(h('p', { class: 'empty' }, 'Put the caret on a field in the editor (or click a row in Structure) to get code that reads it.'));
    return;
  }
  const d = describeLoc(loc);
  const target = { segment: loc.segment, occurrence: d.occurrence, field: loc.field, rep: loc.rep, comp: d.composite ? loc.comp : undefined, sub: loc.sub };
  const value = message ? getValue(message.segments.find((s) => s.line === loc.line - lineOffset()), loc.field, loc.comp || 1, loc.sub || 1, loc.rep) : '';
  view.append(
    h('p', { class: 'lead' }, h('code', { class: 'st-path' }, d.path), ' ', d.cname ?? d.fd?.name ?? '',
      value ? h('span', { class: 'muted' }, ' = ', h('code', {}, value)) : null),
    ...snippets(target).map((s) =>
      h('div', { class: 'snippet' },
        h('div', { class: 'snippet-head' }, h('b', {}, s.label), h('button', { class: 'ghost', onclick: () => copy(s.code, s.label) }, 'Copy')),
        h('pre', { class: 'code-block' }, s.code),
      ),
    ),
  );
}

// ---------- Ctrl+K palette ----------
const paletteInput = h('input', { type: 'search', class: 'palette-input', placeholder: 'PID-5.1, OBX[2]-5, birth, Yilmaz…', 'aria-label': 'Field path or text', autocomplete: 'off' });
const paletteList = h('ul', { class: 'palette-list', role: 'listbox' });
const palette = h('dialog', { class: 'palette', 'aria-label': 'Jump to field' }, paletteInput, paletteList,
  h('div', { class: 'palette-foot muted' }, '↑↓ to move · Enter to jump · Esc to close · paths: PID-5.1, OBX[2]-5, PID-3[2].1'));
let paletteIdx = 0;
let paletteHits: { line: number; field: number; rep?: number; comp?: number }[] = [];

function renderPalette() {
  paletteList.replaceChildren();
  paletteHits = [];
  const q = paletteInput.value;
  if (!message) { paletteList.append(h('li', { class: 'muted' }, 'No message loaded.')); return; }
  if (!q.trim()) { paletteList.append(h('li', { class: 'muted' }, 'Type a field path (PID-5.1) or any text (a name, an ID, “birth”…)')); return; }
  const hits = search(message, q).slice(0, 50);
  if (!hits.length) { paletteList.append(h('li', { class: 'muted' }, 'No match.')); return; }
  paletteIdx = Math.min(paletteIdx, hits.length - 1);
  const occ = new Map<number, number>();
  const counts = new Map<string, number>();
  for (const s of message.segments) { const n = (counts.get(s.name) ?? 0) + 1; counts.set(s.name, n); occ.set(s.line, n); }
  hits.forEach((hit, i) => {
    paletteHits.push(hit);
    const seg = message!.segments.find((s) => s.line === hit.line);
    const fd = fieldDef(hit.segment, hit.field);
    const composite = isComposite(hit.segment, hit.field, hit);
    const path = formatPath({ segment: hit.segment, occurrence: occ.get(hit.line), field: hit.field, rep: hit.rep, comp: composite ? hit.comp : undefined });
    const value = hit.comp ? getValue(seg, hit.field, hit.comp, 1, hit.rep ?? 0) : fieldText(seg?.fields[hit.field - 1], message!.delimiters);
    const cname = composite && fd && hit.comp ? componentName(fd.type, hit.comp) : undefined;
    paletteList.append(h('li', {
      role: 'option', class: i === paletteIdx ? 'on' : '', 'aria-selected': String(i === paletteIdx),
      onclick: () => choosePalette(i), onmousemove: () => { if (paletteIdx !== i) { paletteIdx = i; markPalette(); } },
    },
      h('code', {}, path),
      h('span', { class: 'p-name' }, [fd?.name, cname].filter(Boolean).join(' › ') || (hit.field ? '' : '')),
      h('span', { class: 'p-val' }, value || h('i', { class: 'muted' }, 'empty')),
    ));
  });
}
function markPalette() {
  paletteList.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('on', i === paletteIdx); li.setAttribute('aria-selected', String(i === paletteIdx)); });
  paletteList.children[paletteIdx]?.scrollIntoView({ block: 'nearest' });
}
function choosePalette(i: number) {
  const hit = paletteHits[i];
  if (!hit) return;
  palette.close();
  if (currentTab !== 'structure' && currentTab !== 'code') { currentTab = 'structure'; render(); }
  selectField(hit.line, hit.field, hit.rep, hit.comp);
}
paletteInput.addEventListener('input', () => { paletteIdx = 0; renderPalette(); });
paletteInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { paletteIdx = Math.min(paletteIdx + 1, paletteHits.length - 1); markPalette(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { paletteIdx = Math.max(paletteIdx - 1, 0); markPalette(); e.preventDefault(); }
  else if (e.key === 'Enter') { choosePalette(paletteIdx); e.preventDefault(); }
  else if (e.key === 'Escape') { palette.close(); e.preventDefault(); }
});
palette.addEventListener('click', (e) => { if (e.target === palette) palette.close(); });
function openPalette() {
  if (palette.open) return;
  paletteInput.value = '';
  paletteIdx = 0;
  renderPalette();
  palette.showModal();
  paletteInput.focus();
}

// ---------- shortcuts help ----------
const SHORTCUTS: [string, string][] = [
  [`${MOD} K`, 'Jump to a field (path or text)'],
  [`${MOD} O`, 'Open .hl7 / .txt files'],
  ['Alt N', 'New test message (same type again)'],
  ['Alt A', 'Anonymize (all messages in a batch)'],
  ['Alt 1 … 7', 'Switch tab'],
  ['Alt T', 'Cycle theme: system / light / dark'],
  ['?', 'This help'],
  ['Esc', 'Close dialogs'],
];
const help = h('dialog', { class: 'help', 'aria-label': 'Keyboard shortcuts' },
  h('h2', {}, 'Keyboard shortcuts'),
  h('table', {}, ...SHORTCUTS.map(([k, d]) => h('tr', {}, h('td', {}, ...k.split(' ').map((p) => (p === '…' ? ' … ' : h('kbd', {}, p)))), h('td', {}, d)))),
  h('p', { class: 'muted small' }, 'Hover or move the caret over any field to see its path and name in the status bar. Click a Structure row to select it in the editor.'),
  h('form', { method: 'dialog' }, h('button', {}, 'Close')),
);
help.addEventListener('click', (e) => { if (e.target === help) help.close(); });
document.body.append(palette, help);

// ---------- actions ----------
function setText(text: string) {
  editor.value = text;
  update(false);
  editor.textarea.scrollTop = 0;
}

function newTestMessage(t: GeneratedType) {
  lastGenerated = t;
  setText(generateMessage(t).replace(/\r/g, '\n'));
  toast(`New ${t} with fake data`);
}

function doAnonymize() {
  if (!msgParts.length) return toast('Nothing to anonymize');
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const includeProviders = $<HTMLInputElement>('#providers').checked;
  let replaced = 0;
  const review: number[] = [];
  try {
    const out = parts.map((p) => {
      if (p.kind !== 'message') return p;
      const res = anonymize(parse(p.text), { salt, includeProviders });
      replaced += res.replaced;
      review.push(...res.reviewLines.map((l) => l + p.firstLine + 1));
      return { ...p, text: serialize(res.message, '\n') };
    });
    editor.value = joinBatch(out, '\n');
    update();
  } catch (e) {
    return toast(`Cannot anonymize: ${(e as Error).message}`);
  }
  const scope = msgParts.length > 1 ? ` in ${msgParts.length} messages (one salt)` : '';
  toast(`${replaced} values replaced${scope}${review.length ? ` · review free text on line ${review.slice(0, 6).join(', ')}${review.length > 6 ? '…' : ''}` : ''}`);
}

async function loadFiles(files: FileList | File[]) {
  const list = [...files];
  if (!list.length) return;
  const texts = await Promise.all(list.map((f) => f.text()));
  setText(texts.map((t) => t.replace(/\r\n|\r/g, '\n').replace(/[\x0b\x1c]/g, '').trim()).join('\n'));
  toast(list.length === 1 ? `Opened ${list[0].name}` : `Opened ${list.length} files`);
}

$('#open').addEventListener('click', () => $<HTMLInputElement>('#file').click());
$<HTMLInputElement>('#file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.files) loadFiles(input.files).finally(() => { input.value = ''; });
});

const left = $('#left');
let dragDepth = 0;
left.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; left.classList.add('dragging'); e.preventDefault(); } });
left.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
left.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; left.classList.remove('dragging'); } });
left.addEventListener('drop', (e) => {
  dragDepth = 0;
  left.classList.remove('dragging');
  if (e.dataTransfer?.files.length) { e.preventDefault(); loadFiles(e.dataTransfer.files); }
});

$<HTMLSelectElement>('#sample').addEventListener('change', (e) => {
  const sel = e.target as HTMLSelectElement;
  const s = SAMPLES.find((x) => x.id === sel.value);
  if (s) setText(s.text.replace(/\r/g, '\n'));
  sel.value = '';
});
$<HTMLSelectElement>('#gen').addEventListener('change', (e) => {
  const sel = e.target as HTMLSelectElement;
  if (sel.value) newTestMessage(sel.value as GeneratedType);
  sel.value = '';
});

$('#anon').addEventListener('click', doAnonymize);

$('#share').addEventListener('click', async () => {
  if (!editor.value.trim()) return toast('Nothing to share');
  const encoded = await encodeShare(editor.value);
  const url = `${location.origin}${location.pathname}#m=${encoded}`;
  history.replaceState(null, '', `#m=${encoded}`);
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. It contains the message itself — anonymize first!');
  } catch { toast('Clipboard blocked — the link is in the address bar'); }
});

$('#clear').addEventListener('click', () => { setText(''); history.replaceState(null, '', location.pathname); editor.textarea.focus(); });
$('#search-btn').addEventListener('click', openPalette);
$('#help-btn').addEventListener('click', () => help.showModal());
const cycleTheme = () => {
  theme = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
  if (theme === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, theme);
  applyTheme();
};
$('#theme').addEventListener('click', cycleTheme);
applyTheme();

function setTab(tab: Tab) {
  if (tab === 'results' && $('#tab-results').hidden) return;
  currentTab = tab;
  if (tab !== 'compare') diffEntries = [];
  updateMarks();
  render();
}
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab as Tab)));

document.addEventListener('keydown', (e) => {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const typing = (e.target as HTMLElement).closest('input, textarea, select');
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); $<HTMLInputElement>('#file').click(); return; }
  if (e.altKey && !mod && !e.shiftKey) {
    const n = Number(e.key);
    if (n >= 1 && n <= TABS.length) { e.preventDefault(); setTab(TABS[n - 1][0]); return; }
    const k = e.code;
    if (k === 'KeyN') { e.preventDefault(); newTestMessage(lastGenerated); return; }
    if (k === 'KeyA') { e.preventDefault(); doAnonymize(); return; }
    if (k === 'KeyT') { e.preventDefault(); cycleTheme(); return; }
  }
  if (e.key === '?' && !typing && !mod) { e.preventDefault(); help.open ? help.close() : help.showModal(); }
});

// ---------- offline / installable ----------
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// ---------- boot ----------
(async () => {
  const m = /#m=([A-Za-z0-9_-]+)/.exec(location.hash);
  let text = '';
  if (m) {
    try { text = await decodeShare(m[1]); } catch { toast('Share link is corrupted'); }
  }
  if (!text) text = SAMPLES.find((s) => s.id === 'oru-icu')!.text.replace(/\r/g, '\n');
  setText(text);
})();
