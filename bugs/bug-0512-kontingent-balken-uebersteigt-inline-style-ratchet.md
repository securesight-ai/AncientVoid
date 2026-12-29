---
id: BUG-0512
slug: kontingent-balken-uebersteigt-inline-style-ratchet
status: done
severity: S3
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1993"
epic: ""
created: 2026-12-29
reporter: "Merge der offenen PRs am 29.12.2026: verify rot an #1984 und #1985, Ursache auf main gesucht"
---

# BUG-0512 — Kontingent-Balken übersteigt den Inline-Style-Ratchet der PWA

## Gesehen

Auf main ist `apps/pwa/test/ui-primitives.test.ts` rot: `style={{…}}: 25 > Ratchet 24`.
Jeder PR, dessen `verify` die ganze schnelle Suite fährt, scheitert daran — am 29.12.2026 die
Dependabot-PRs #1984 und #1985.

## Erwartet

Der Ratchet (`apps/pwa/test/css-ratchet.json`, `inlineStyleObjects: 24`) hält, `verify` ist an
dieser Stelle grün.

## Repro

Ohne Hub und Browser, auf main:

1. `npx vitest run apps/pwa/test/ui-primitives.test.ts`

**Ergebnis nach Schritt 1:** 1 failed, 6 passed — `AssertionError: style={{…}}: 25 > Ratchet 24 —
statische Werte gehören ins CSS.`

**Häufigkeit:** immer, seit `a38a346cf` (PR #1978, 28.12.2026). Davor zählte derselbe Test 24.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Worktree auf main) |
| Commit | `c016fcb2d` beim Auffinden; Zeile eingeführt mit `0b5d1774f` (#1978) |
| Node-Version | 26.15.1 |
| Repro-Weg | vitest; `gh run view --log-failed` |

## Logs

```text
FAIL  apps/pwa/test/ui-primitives.test.ts > EPIC-P63 ui-primitives-Ratchet (AC-P63-4) > Inline-Style-Objekte bleiben unterhalb des Ratchet-Werts
AssertionError: style={{…}}: 25 > Ratchet 24 — statische Werte gehören ins CSS.
 ❯ apps/pwa/test/ui-primitives.test.ts:59:14
```

CI, derselbe Satz: `verify` rot in den Läufen 52408115150 (#1984) und 52408132537 (#1985), beide
28.12.2026 23:25 UTC.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/pwa/test/ui-primitives.test.ts` | rot: 25 > 24 |

Der Ratchet ist der Test: ohne Fix rot, mit Fix grün. Kein neuer Test.

## Eingrenzung

`apps/pwa/src/features/status/presentation/QuotaMeter.tsx:30` setzt die Füllbreite in der
Objekt-Form `style={{ width: … }}`; der Ratchet zählt jede Objekt-Form. Die vier gleichartigen
Füllbalken (`ContextBar.tsx:27`, `SessionPlanPanel.tsx:49`, `SessionRunStrip.tsx:53`,
`LoopPanel.tsx:116`) nutzen die Zeichenketten-Form `style={\`width: ${x}%\`}`. Fix: dieselbe Form —
eine Zeile, gleiche Breite, gleiches CSS (`.quota-bar > span`).

## Warum es main erreichte

Der `verify` von #1978 lief 203 Testdateien, `ui-primitives.test.ts` nicht dabei: Seit 21.12.2026
fahren PRs nach main nur die von geänderten Dateien erreichbaren Tests
(`vitest --changed origin/main`). Der Ratchet liest den Quelltext per Dateisystem und importiert
nichts, `--changed` wählt ihn nie. Er läuft nur, wo die ganze schnelle Suite läuft (Änderung an
Lockfile oder `package.json`, Nightly, Label `ci-voll`) — dort fiel er auf.
