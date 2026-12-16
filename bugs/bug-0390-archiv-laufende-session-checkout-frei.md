---
id: BUG-0390
slug: archiv-laufende-session-checkout-frei
status: done
severity: S2
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1308"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0390 — Archivieren einer laufenden Direkt-Session gibt den Checkout frei

## Gesehen

Direkt-Session A läuft (`working`). `POST /api/sessions/A/archive` mit
`{archived:true}` antwortet 200, A bleibt `working`. Direkt danach wird eine
zweite Direkt-Session B auf demselben Projekt mit 201 angenommen und startet;
beide melden denselben Projektordner. Ohne Archivierung lehnt derselbe zweite
Start mit 422 ab („In diesem Projekt schreibt bereits eine andere
AncientVoid-Session“).

## Erwartet

Archivieren einer laufenden Session stoppt sie zuerst (wie beim Status
`interrupted`) oder wird abgelehnt; die Lease bleibt bis zum Stop gehalten.

## Repro

TestHub aus `e2e/support/hub.ts`, Projekt `alpha`, Adapter dummy.

1. Direkt-Session A anlegen und mit Prompt `WARTE6` starten.
2. `POST /api/sessions/A/archive` mit `{archived:true}`.
3. Zweite Direkt-Session B anlegen (`POST /api/sessions`, gleicher Pfad) und steuern.
4. Workplace beider Sessions abfragen.
5. Kontrolle: Schritte 1, 3 und 4 ohne Archivierung wiederholen.

**Ergebnis nach Schritt 3:** B wird mit 201 angenommen und startet.
**Ergebnis nach Schritt 4:** A und B melden `{"mode":"direct"}` mit demselben Pfad.
**Ergebnis nach Schritt 5:** zweiter Start 422.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (TestHub aus `e2e/support/hub.ts`, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | dummy |
| Repro-Weg | HTTP gegen den TestHub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe), Pfade abgekürzt:

```text
archive        200 status=working archived=true
second create  201
second steer   200 {"ok":true}
workplace A/B  {"mode":"direct","path":"…/projects/alpha"}
Kontrolle ohne Archiv: second create 422
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/session-workspace-mode.test.ts` (noch nicht vorhanden) | nicht vorhanden |
| E2E | `e2e/specs/session-workspace-mode.spec.ts` | kein Fall „Archiv bei laufender Direkt-Session“ |

Ohne Fix rot müsste: `apps/hub/test/session-workspace-mode.test.ts` — „Archiv
einer laufenden Direkt-Session hält die Lease bis zum Stop“ (zweiter Start →
422, erster → `stopped`); E2E-Gegenstück in
`e2e/specs/session-workspace-mode.spec.ts`.

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/application/archive-session.ts:103-110`
— nur `interrupted` wird gestoppt; bei `working` wird sofort `archived = true`
gesetzt und `checkoutLeases.release` gerufen. `holdsCheckout`
(`session-workplace.ts:153`) zählt archivierte Sessions nicht mehr. Die Route
`session-mutate.routes.ts:57-68` prüft den Status nicht.

## Fix (16.12.2026)

Ursache: `apps/hub/src/features/sessions/application/archive-session.ts:105` — nur der
Status `interrupted` beendete die Session vor dem Archivieren; `working`, `starting` und
`waiting_approval` setzten `archived` und gaben die Lease frei, während der Turn weiterlief.

Änderung: `archiveNow` stoppt jede nicht beendete aktive Session (`starting`, `working`,
`waiting_approval`) vor `setArchived` — derselbe Weg wie die `interrupted`-Zweig (Stop,
Services, Teardown genau einmal). Die Route antwortet mit dem Endzustand (`stopped`).
Worktree-Sessions: der Stop entscheidet wie bei jedem manuellen Stop (sauber weg, mit Arbeit
bleibt); `idle`/`parked` bleiben unverändert.

Test: `apps/hub/test/features/workspace/workplace-mode.test.ts` — „BUG-0390: Archiv einer
laufenden Direkt-Session“ (rot ohne Fix: `status` war `working`, grün mit Fix). Kein
bestehender Test angepasst.

Gates: betroffene Testdateien (workplace-mode, session-manager-budget, archive-workspace,
archive, p101-session-use-cases, fleet-routing) grün; `npm run lint`, `npm run typecheck` grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen

PR: [#1319](https://github.com/securesight-ai/AncientVoid/pull/1319)
