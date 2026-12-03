---
id: BUG-0349
slug: loop-fortsetzen-laesst-hub-status-geparkt
status: in-progress
severity: S2
area: core
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/736"
epic: EPIC-P19
created: 2026-12-03
reporter: Agent (Fix zu BUG-0348, Playwright am Test-Hub)
---

# BUG-0349 — „Weiter“ einer geparkten Loop-Session lässt den Hub-Status „pausiert“, obwohl der Loop läuft

## Gesehen

Loop-Session (`loop:ralph-hub`) während eines Zugs „Pausieren“, dann „Weiter“: der Connector setzt
den Lauf fort (Review und Abnahme folgen), Abzeichen und Kopf der Session bleiben aber „pausiert“
und die Taste bleibt „Weiter“. Der Hub-Status der Session wechselt bei `resume` nicht zurück.

## Erwartung

Wie bei einem Prompt nach manueller Pause (EPIC-P15 T15.3: „the status follows“) setzt ein
erfolgreiches `resume` den Status auf `working` und räumt `parkReason` weg. Parks wegen Budget
oder Tageslimit bleiben ihre eigenen Regeln.

## Repro

Hub-Integrationstest (`apps/hub/test/modules/loops/loops.test.ts`, Fake-Loop) oder PWA am Test-Hub.

1. Loop-Session starten (`loop:fake-loop` bzw. `loop:ralph-hub`).
2. `POST /api/sessions/<id>/steer { kind: "park" }` → Status `parked`, `parkReason: manual`.
3. `POST /api/sessions/<id>/steer { kind: "resume" }`.

**Ergebnis nach Schritt 3:** `ack.ok`, aber `status: "parked"`, `parkReason: "manual"`.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Test-Hub (Playwright, `e2e/specs/_scratch-loop-panel.spec.ts` beim Fix von BUG-0348) |
| Commit | `5083c834` |
| Node-Version | 26.13.1 |
| Adapter | `loop:ralph-hub` / `loop:fake-loop` |
| Repro-Weg | Hub-Integrationstest · PWA |

## Logs

Kein Fehler im Journal. Ereignisstrom nach „Weiter“: `loop.command` (`resume`) des Connectors,
kein Statuswechsel der Session; `GET /api/sessions/<id>` → `status: "parked"`.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/loops/loops.test.ts` („BUG-0349“) | rot: `status: "parked"`, `parkReason: "manual"` |
| Unit | `apps/pwa/test/features/loops/loop-view.test.ts` (`loopPaused`) | nicht vorhanden |

## Eingrenzung

`packages/core/src/modules/sessions/session-manager-lifecycle.ts` (`steerNow`): die Regel „Status
folgt“ stand nur für `prompt` (Zeilen 564–569); `resume` erreicht zwar den Adapter
(`loop-adapter.ts`: `connector.control({ kind: "resume" })`), ändert aber den Status nicht — der
Lauf läuft weiter, während die Session „pausiert“ meldet.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` läuft (Branch `fix/loop-panel-aktivitaet`)
