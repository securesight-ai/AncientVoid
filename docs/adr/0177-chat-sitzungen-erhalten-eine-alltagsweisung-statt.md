# 0177: Chat-Sitzungen erhalten eine Alltagsweisung statt des Werkstatt-Blocks

- **Status:** accepted, geändert durch [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md): Der Chat bekommt die Vorgaben im Hintergrund, erkannt wird nur das Projekt
- **Date:** 2026-12-28
- **Evidence:** [P0035](../../sim/P0035-chats-starten-mit-technischen-hinweisen.md)

## Context

Der Hub stellte jeder Session denselben Block zu: Sitzungsregeln, Learning-Loop-Zugang,
Fortschrittsdatei, Plan-Meldung (ADR-0153, ADR-0174, ADR-0176). Die Chat-Fassade (ADR-0170) ist
aber für Menschen ohne Technikkenntnisse gedacht. Auf die Nachfrage „was geht ab" antwortete eine
Chat-Sitzung mit Arbeitsbäumen, Versionsverwaltung und Aktenpfaden — der Block hatte es ihr
nahegelegt. Eine Ausnahme gab es bisher nur für technische Einmal-Sessions.

## Decision

Der Hub entscheidet beim Start, welcher Block gilt, und zwar an der Config: Sessions, deren Adapter
und Projekt mit `chat` in `hub.config.json` übereinstimmen, sind Gespräche
(`composition/chat-face.ts`). Sie bekommen

- keinen Werkstatt-Block: keine Sitzungsregeln, keine Learning-Loop, keine Fortschrittsdatei,
  keine Plan-Meldung,
- stattdessen bei jeder Frage die Alltagsweisung aus `packages/contracts/src/chat/face.ts`:
  gewöhnliche Worte, keine Pfade, keine Versionsverwaltungs-Wörter, keine internen Abläufe,
  nachfragen statt raten, nichts Selbstständiges in Dateien oder Befehlen.

Die Weisung geht nur in den Prompt des Adapters; Verlauf und Chat-Blase bleiben unverändert.
Alle anderen Sessions behalten den bisherigen Zustellweg einschließlich seiner Buchungsereignisse.

## Consequences

- Chats beginnen ohne Technikvokabular, auch nach dem Verdichten des Kontexts, weil die Weisung
  bei jeder Frage erneut steht. Der Preis ist ein kurzer Zusatz pro Frage (rund 500 Zeichen).
- Die Chat-Fassade ist an dieses Projekt und diesen Adapter gebunden. Wer in demselben Projekt eine
  Arbeitssitzung mit demselben Adapter öffnet, erhält die Alltagsweisung — das Projekt ist als
  Chat-Projekt gedacht, und die Oberfläche kann die Weisung nicht selbst setzen.
- FreeHand lädt projekt-eigene `AGENTS.md` nur in vertrauten Ordnern; Chat-Arbeitsbäume sind je
  Sitzung eine neue Git-Wurzel und damit unvetraut. Eine Projektdatei kann die Hub-Zustellung
  nicht ersetzen.
- Neu überprüft werden muss das, wenn mehrere Chat-Oberflächen mit unterschiedlichem Publikum auf
  einem Hub laufen oder wenn ein Harness eine eigene, verlässliche Regel-Injektion bekommt.
