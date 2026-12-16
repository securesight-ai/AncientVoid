---
id: BUG-0395
slug: process-runner-verstuemmelt-utf8
status: done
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

## Fix (16.12.2026)

Ursache: `packages/workers/src/process.ts:31-36` dekodierte jeden Chunk einzeln
(`d.toString("utf8")`) — ein Codepunkt, der über die 64-KiB-Grenze reicht,
wird in beiden Hälften zu U+FFFD.

Änderung: je Stream ein `StringDecoder("utf8")` (`write` je `data`, `end` am
Stream-Ende), derselbe Zug wie BUG-0331 im Terminal-Stream; leere Strings
werden nicht zugestellt. Callback-Vertrag (String je Chunk) unverändert.

Test: `packages/workers/test/process.test.ts` „UTF-8 über die 64-KiB-Chunk-Grenze
bleibt heil (stdout und stderr)“ — rot ohne Fix (`expected 'aaa…' to be 'aaa…'`,
U+FFFD statt `ä`), grün mit Fix.

Gates: `vitest run packages/workers/test/process.test.ts packages/workers/test/orphans.test.ts`
(19 grün), `npm run lint`, `npm run typecheck` grün.

PR: https://github.com/securesight-ai/AncientVoid/pull/1317

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` (PR folgt)
