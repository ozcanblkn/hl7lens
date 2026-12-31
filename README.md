# hl7lens

[![Test & deploy](https://github.com/ozcanblkn/hl7lens/actions/workflows/deploy.yml/badge.svg)](https://github.com/ozcanblkn/hl7lens/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![HL7 v2](https://img.shields.io/badge/HL7-v2.x-0a7d8c)
![FHIR R4](https://img.shields.io/badge/FHIR-R4-e8562a)
![No backend](https://img.shields.io/badge/backend-none-2ea44f)

**The HL7 v2 workbench for interface engineers: inspect, validate, compare, anonymize, generate test data and ACKs, and convert to FHIR R4. Everything runs in your browser.**

Paste a message or drop a file. Every field is explained, and the errors that break interfaces are underlined in the editor. You can diff two messages field by field, scrub patient data from a whole batch file, and get the NHapi / HAPI / python-hl7 code that reads any field. There is no backend, no sign-up and no upload, and it works offline once installed.

**[Live demo](https://ozcanblkn.github.io/hl7lens/)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png" />
  <img src="docs/screenshot.png" alt="hl7lens: the field under the caret is highlighted in the editor, the status bar and the Structure tree" />
</picture>

| Results table | Compare | Dark theme |
|---|---|---|
| ![Results table with abnormal flags](docs/results.png) | ![Field-level diff of two messages](docs/compare.png) | ![The same view in the dark theme](docs/screenshot-dark.png) |

## Why

Anyone who works with hospital interfaces does the same things every day: squint at pipes and carets, count fields to find `PID-7`, paste messages into random websites, often with real patient data in them, and hand-write HL7 → FHIR mappings. hl7lens puts all of that in one tab that never phones home.

## Features

| | |
|---|---|
| **HL7-aware editor** | Syntax highlighting for segment names and for field `\|`, component `^`, repetition `~` and subcomponent `&` separators, plus escape sequences. The status bar names the field under the caret *or the mouse*, e.g. `PID-5.1 Family Name in Patient Name`. Validation problems get a wavy underline right in the text. |
| **Editor ⇄ Structure linked** | Click a Structure row (or a single component) to select it in the editor. Move the caret and the matching row lights up. Hover a row to preview its range. |
| **Jump to field (`Ctrl K`)** | Type a path (`PID-5.1`, `OBX[2]-5`, `PID-3[2].1`, Terser-style `PID-5-1`) or free text (`birth`, `Yilmaz`, an MRN). Matches field names, component names and values. |
| **Results table** | For ORU messages: one row per OBX with test, value, units, reference range, flag, status and time, grouped by OBR panel. H/L/HH/LL flags are colour-coded. Copy as CSV. |
| **Compare** | Paste a second message and get a field-level diff (changed / added / removed), aligned by segment occurrence (2nd OBX against 2nd OBX). A segment missing on one side is reported once. *Ignore MSH-7 / MSH-10* is on by default. Differences are highlighted in both editors. |
| **Batch files** | Input with several `MSH` segments, or wrapped in `FHS`/`BHS`…`BTS`/`FTS`, shows a message list (messages with errors are marked). **Anonymize all** uses one salt, so the same patient gets the same fake identity in every message. **Download all** saves the result. |
| **Open / drag & drop** | Open or drop `.hl7` / `.txt` files. Several files at once become one batch. |
| ✦ **Test message generator** | New ADT^A01 / A03 / A08 and ORU^R01 messages with realistic fake patients, visits, diagnoses and lab panels (with occasional abnormal values). Different on every click, and each one passes the validator with zero warnings (tested over 240 generated messages). |
| **ACK generator** | AA / AE / AR acknowledgement with sender and receiver swapped, MSA-2 = MSH-10, version and processing ID copied, and an optional MSA-3 text. One click to copy. |
| **Code for this field** | NHapi (C#) and HAPI (Java) Terser paths (`terser.Get("/.PID-5-1")`, group paths for repeated OBX), python-hl7 accessor keys (`msg["PID.F5.R1.C1"]`) and hl7lens `getValue()` for the field under the caret. |
| **Structure view** | Every segment, field, repetition and component with its HL7 v2.5 name and data type. Timestamps rendered human-readable, coded values looked up in HL7 tables (`F` → *Female*, `HH` → *Above upper panic limits*). |
| **Validation** | Required fields, invalid timestamps (yes, including Feb 31), non-numeric `NM` values, unknown table codes, broken `OBX` Set ID sequences, value-type mismatches. Click an issue to jump to the line. |
| **Anonymizer** | Replaces names, IDs, addresses, phones and emails with **consistent** fake values (same patient → same fake ID in `PID-3` and `MRG-1`), keeps ID *shape*, reduces DOB to year, keeps all clinical content. Optional clinician scrubbing. Flags free-text lines to review. |
| **HL7 v2 → FHIR R4** | `PID`→Patient, `PV1`→Encounter, `OBR`→DiagnosticReport, `OBX`→Observation (Quantity, Range, CodeableConcept, dateTime, interpretation, reference ranges, device), `AL1`→AllergyIntolerance, `DG1`→Condition. LOINC, SNOMED, ICD-10, UCUM and **ISO/IEEE 11073 MDC** code systems recognized. Every assumption is listed (e.g. *"no time zone; assumed UTC"*). |
| **Share links** | The message is compressed into the URL fragment (`#m=…`). Fragments are never sent to servers. |
| **Provably private** | The production build ships a Content-Security-Policy with `connect-src 'none'`, so the page *cannot* make network requests. The service worker only caches the app's own files. |

| **Installable & offline** | A PWA with a small hand-written service worker that caches the built app. Install it from the browser menu and it works with no connection. |

Also: MLLP framing and any line-ending style accepted, non-standard delimiters supported, HL7 escape sequences (`\F\ \S\ \T\ \R\ \E\ \.br\ \Xhh\`) decoded and re-encoded losslessly, and a light / dark / system theme that is remembered.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl K` (`⌘ K`) | Jump to a field by path or text |
| `Ctrl O` (`⌘ O`) | Open .hl7 / .txt files |
| `Alt N` | New test message (same type again) |
| `Alt A` | Anonymize (all messages in a batch) |
| `Alt 1` … `Alt 7` | Switch tab: Structure, Results, FHIR, Issues, ACK, Compare, Code |
| `Alt T` | Cycle theme: system → light → dark |
| `?` | Shortcut help |

## Bedside device data

hl7lens was built by someone who integrates ICU monitors, ventilators and infusion pumps for a living. The *"ICU bedside monitor vitals"* sample shows an `ORU^R01` with IEEE 11073 MDC codes (`MDC_ECG_HEART_RATE`, `MDC_PULS_OXIM_SAT_O2`, …) and an equipment identifier in `OBX-18` — and the FHIR output keeps both the MDC coding (`urn:iso:std:iso:11073:10101`) and the device.

## Run locally

```bash
git clone https://github.com/ozcanblkn/hl7lens.git
cd hl7lens
npm install
npm run dev      # http://localhost:5173
npm test         # 40 tests: parser, offsets/highlighting, search, diff, batch, generator, ACK, snippets, FHIR, anonymizer, validator
npm run build    # static site in dist/ — host it anywhere, or open it offline
```

The core (`src/hl7/`) is dependency-free TypeScript and can be used on its own:

```ts
import { parse, getValue } from './src/hl7/parser';
import { toFhir } from './src/hl7/fhir';
import { anonymize } from './src/hl7/anonymize';
import { diffMessages } from './src/hl7/diff';
import { buildAck } from './src/hl7/ack';

const msg = parse(rawHl7);
getValue(msg.segments[2], 5, 1);            // PID-5.1 family name
const { bundle, notes } = toFhir(msg);      // FHIR R4 Bundle + list of assumptions
const safe = anonymize(msg, { salt: 'ticket-123' }).message;
diffMessages(msg, parse(otherHl7), { ignore: ['MSH-7', 'MSH-10'] }); // [{ kind, path: 'OBX[2]-5', left, right }]
buildAck(msg, { code: 'AE', text: 'Unknown patient' });              // ACK string, MSA-2 = MSH-10
```

## Roadmap

- [ ] More segments (ORC/RXA/SCH/TXA) and HL7 v2.7+ field names
- [ ] FHIR → HL7 v2 (reverse) for ORU
- [ ] Profile-based validation (custom required fields per interface)
- [ ] Publish the core as an npm package

Contributions and sample messages (anonymized, please — there's a button for that) are welcome.

## Disclaimer

hl7lens is a developer tool, **not a medical device**. The FHIR mapping loosely follows the HL7 v2-to-FHIR Implementation Guide but is not a certified implementation; review output before using it in production. All sample data is synthetic.

## License

[MIT](LICENSE) © Özcan Balkanlı
