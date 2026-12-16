---
id: BUG-0395
slug: process-runner-verstuemmelt-utf8
status: open
severity: S3
area: workers
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1313"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0395 — Prozess-Runner verstümmelt UTF-8 an der 64-KiB-Grenze

## Gesehen

Ein Kind schreibt eine 65 540-Byte-NDJSON-Zeile; ein `ä` (c3 a4) beginnt bei Byte
65 535. Node liefert zwei Chunks (65 536 + 4 Bytes), die Grenze fällt hinter das
erste Byte. Beide Hälften tragen U+FFFD; `JSON.parse` gelingt (U+FFFD ist im
String gültig), der Textinhalt ist kaputt.

## Erwartet

Mehrbyte-Zeichen über Chunk-Grenzen bleiben heil.

## Repro

Wegwerf-Test gegen `packages/workers` (ProcessRunner):

1. Kind via ProcessRunner starten, das eine 65 540-Byte-NDJSON-Zeile schreibt, in der ein `ä` bei Byte 65 535 beginnt.
2. stdout-Callback sammeln; Chunk-Längen ausgeben.
3. JSON parsen und das Feld mit dem `ä` ausgeben.

**Ergebnis nach Schritt 3:** `bytes 65540 chunks 65536/4 FFFD true,true parse ok`
— geparst, aber Text verstümmelt.

**Häufigkeit:** immer bei dieser Chunk-Grenze

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Test, `packages/workers`) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Node-Test mit ProcessRunner |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
bytes 65540 chunks 65536/4 FFFD true,true parse ok
c0tail ["22","3a","22","fffd"] c1 ["fffd","22","7d","a"]
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/workers/test/process.test.ts` | grün; kein Mehrbyte-Fall an der Chunk-Grenze |

Ohne Fix rot müsste: `packages/workers/test/process.test.ts` — „UTF-8 über
64-KiB-Chunk-Grenze bleibt heil“.

## Eingrenzung

`packages/workers`, `packages/workers/src/process.ts:31-36` —
`cb(d.toString("utf8"))` je Chunk für stdout und stderr. Derselbe Mechanismus ist
als BUG-0331 nur für den Terminal-Stream behoben (`StringDecoder`).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
