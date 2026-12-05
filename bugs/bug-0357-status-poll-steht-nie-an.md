---
id: BUG-0357
slug: status-poll-steht-nie-an
status: done
severity: S2
area: pwa
instance: e2e
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/801"
epic: EPIC-P101
created: 2026-12-04
reporter: agent (Kai, Review-Kette #787)
---

# BUG-0357 — Statusänderung nach Stop/Pause kommt nie an: der 3-Sekunden-Poll wird bei jedem Render neu bewaffnet

## Gesehen

Pause/Stop werden vom Hub bestätigt (POST steer 200), aber der Statuspill wechselt
nicht mehr auf `parked`/`stopped` — er bleibt auf `working` stehen, bis die Seite
neu geladen wird. Sieben E2E-Fälle auf `integration/p101-sauber` sind rot
(bisectiert nach #751, dem SessionTail-Hook-Refactoring).

## Erwartet

Der 3-Sekunden-Poll des Session-Records hebt den Status binnen ~4 s; die
Statusanzeile folgt (Pause hält den Zug an … AC-P15-4, T5.4).

## Repro

Voraussetzung: Hub mit E2E-Stub-Adaptern, Session mit laufendem Zug (Prompt LANGSAM).

1. Session öffnen, auf **Pause** klicken — Hub antwortet 200 auf den Park-Steer.
2. Statuspill >10 s beobachten.
3. Im Browser-Trace: viele `/queue`-, `/draft`-, `tokens`-Polls — aber kein einziges
   GET auf die Session-Record-Route.

**Ergebnis nach Schritt 2:** Pill bleibt `working`, Test läuft in den Timeout.
**Häufigkeit:** immer (sobald die Seite im Sekundentakt rendert, z. B. durch den
Metrics-Tick während eines laufenden Zugs).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1`, Playwright-Hub) |
| Commit | `e9a7800b` (integration/p101-sauber) |
| Node-Version | 24 |
| Adapter | claude/codex (E2E-Stub-Fixtures) |
| Repro-Weg | PWA (Playwright-Chromium) |

## Logs

```text
POST /api/sessions/<id>/steer  200   (Park-Steer, ok:true)
GET  /api/sessions/<id>/queue …      (Poll läuft)
GET  /api/sessions/<id>/draft …      (Poll läuft)
GET  /api/sessions/<id>              (einmal beim Öffnen — danach NIE wieder)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (`apps/pwa`) | `npx vitest run apps/pwa/test` | grün (erfassen die Dep-Instabilität nicht) |
| E2E | `e2e/specs/pause-queue.spec.ts` (AC-P15-4, Zeile 99) | **rot** |
| E2E | `e2e/specs/steer.spec.ts` (Stop/Weiter + T5.4 Status-Trennung, zweimal) | **rot** |
| E2E | `e2e/specs/commands.spec.ts`, `deeplink.spec.ts`, `handoff.spec.ts`, `harness.spec.ts` (je ein Stop-/Pause-Fall) | **rot** |

Nach dem Fix grün: alle sieben (104 passed in den sieben betroffenen Specs).

## Eingrenzung

`apps/pwa/src/features/session/SessionTail.tsx` (`setStatus: (s) => statusBridge.current(s)`
als Inline-Arrow) + `apps/pwa/src/features/session/application/useSessionMeta.ts:78`
(Dep-Array des Poll-Effekts). Vor dem Refactoring war `setStatus` der stabile
useState-Setter; als Brücken-Callback bekommt er jede Render-Pyramide eine neue
Identität, das Dep-Array sieht Veränderung — und das Interval wird vor jedem Abschuss neu
bewaffnet. Fix: alle drei Brücken-Callbacks (`setStatus`, `setFilter`,
`setReplyError`) mit `useCallback` stabilisieren.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im selben PR (useCallback-Stabilisierung)
