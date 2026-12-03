---
id: BUG-0344
slug: live-streaming-misst-gegen-rohe-kante
status: done
severity: S3
area: e2e
instance: ci
commit: "658d9c36"
forge: "https://github.com/securesight-ai/AncientVoid/issues/693"
epic: EPIC-P20
created: 2026-12-02
reporter: Agent (Review PR #674)
---

# BUG-0344 — `live-streaming.spec.ts` rot auf `main`: Nachrichtenanfang wird gegen die rohe Kante gemessen

## Gesehen

Auf `main` (`02fe9bf7`) ist `e2e/specs/live-streaming.spec.ts` rot (Projekt
`mobile`, Test „nach dem Strom steht der Anfang einer Nachricht oben",
BUG-0208): „kein Nachrichtenanfang oben ausgerichtet", beide Versuche.
Gesehen im Lauf von PR #674 (Shard 2), am main-Checkout reproduziert.

## Erwartet

Nach einem Strom liegt der Anfang einer Nachricht am **sichtbaren** oberen
Rand — seit #684 liegt die angesprungene Zeile bewusst unter der klebenden
Tagesmarke (`scroll-padding-top: 34px` auf `.tail-scroll`).

## Repro

`npx playwright test e2e/specs/live-streaming.spec.ts --project=mobile -g
"nach dem Strom steht der Anfang"` am main-Checkout → 1 failed.
**Häufigkeit:** immer.

## Ursache

#684 („Tagesmarke im Chat blockiert keine Klicks mehr, Zeile bleibt unter ihr
sichtbar") ergänzte `scroll-padding-top: 34px`; die Spec misst weiter
`|el.top − box.top| ≤ 24` — 34 px liegen außerhalb der Toleranz. Die
Geometrie ist gewollt, die Messung veraltet.

## Logs

```
✘ [mobile] › e2e/specs/live-streaming.spec.ts:309:3 › … nach dem Strom steht der Anfang einer Nachricht oben — nicht ihr Ende
Expected: "ok"  Received: "kein Nachrichtenanfang oben ausgerichtet"
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `live-streaming.spec.ts` — Messung gegen Kante + `scroll-padding-top` | rot (oben); nach Fix 8 passed |

## Abschluss

Fixed über PR #694 (Merge-Commit `bffc2cfc`); GitHub-Issue #693 schloss am
02.12.2026 als `completed`. Re-Verify: gezielte Spec-Lauf lokal rot→grün
(Tests-Tabelle oben); der vollständige Gegenbeweis folgt über den nächsten
grünen Nightly (EPIC-P94 T94.1).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix gemerged, Abschluss siehe oben (Triage EPIC-P94 T94.5)
