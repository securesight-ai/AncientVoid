---
id: BUG-0343
slug: funktionsinventar-nachweis-liste-doku-pr-ohne-shards
status: done
severity: S3
area: e2e
instance: ci
commit: "5d25b656"
forge: "https://github.com/securesight-ai/AncientVoid/issues/691"
epic: EPIC-P43
created: 2026-12-02
reporter: Agent (Review PR #674)
---

# BUG-0343 — `funktionsinventar.spec.ts` rot auf `main`: Nachweis mit zwei Dateien, Doku-PR löst keine E2E-Shards aus

## Gesehen

Auf `main` (`02fe9bf7`) ist `e2e/specs/funktionsinventar.spec.ts` rot
(Desktop-Projekt): „S82: Nachweis „spec:anhang-bilder.spec.ts,
link-policy.spec.ts" ist weder „inventar" noch „spec:<datei>"". Gefunden am
Lauf von PR #674 (Shard 1 rot, lokal reproduziert), dann am main-Checkout
bestätigt.

## Erwartet

Ein berechtigter zweiter Nachweis (P85: externer Chat-Link in der Bild-Zeile)
bricht das Gate nicht — und eine Doku-Änderung, die eine Spec liest, lässt
diese Spec laufen.

## Repro

`npx playwright test e2e/specs/funktionsinventar.spec.ts --project=desktop`
am main-Checkout `02fe9bf7` → 1 failed. **Häufigkeit:** immer.

## Ursache

- #687 („P85 abschließen", nur Doku, gemerged 15:59) hat den Nachweis von
  `spec:anhang-bilder.spec.ts` auf `spec:anhang-bilder.spec.ts,
  link-policy.spec.ts` erweitert. Die Spec akzeptiert genau
  `^spec:([\w.-]+\.spec\.ts)$`.
- Der Merge ging durch: `verify` enthält die Spec nicht, und `e2e-scope`
  startet Shards nur bei `apps/pwa/src/**`, `e2e/**`,
  `packages/contracts/src/**` — nicht bei `docs/funktionsinventar.md`, das
  die Spec liest. Dritter Fall „rot durch main" am 02.12.2026 (#669, #680).

## Logs

```
1) [desktop] › e2e/specs/funktionsinventar.spec.ts:249:3 › … fremde Nachweise existieren @desktop
    Error: S82: Nachweis „spec:anhang-bilder.spec.ts, link-policy.spec.ts“ ist weder „inventar“ noch „spec:<datei>“
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `funktionsinventar.spec.ts` — Liste nach `spec:`, jede Datei muss existieren | rot (oben); nach Fix 4 passed |
| Gate | `ci.yml` `e2e-scope` um `docs/funktionsinventar.md` ergänzt | Doku-PR lief ohne Shards |

## Abschluss

Fixed über PR #692 (Merge-Commit `bb91b7b2`); GitHub-Issue #691 schloss am
02.12.2026 als `completed`. Re-Verify: gezielter Spec-Lauf lokal rot→grün
(Tests-Tabelle oben); der vollständige Gegenbeweis folgt über den nächsten
grünen Nightly (EPIC-P94 T94.1).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix gemerged, Abschluss siehe oben (Triage EPIC-P94 T94.5)
