---
id: P0027
title: Plan der Session geht verloren, weil nur die PWA ihn aus dem geladenen Zug liest
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: [claude-haiku-5-5]
adr: [0174]
skills: []
superseded_by:
---

# P0027: Plan der Session geht verloren, weil nur die PWA ihn aus dem geladenen Zug liest

**Suspected cause:** Der Hub kennt keinen Plan. Die PWA leitet ihn aus den Werkzeug-Ereignissen des laufenden Zugs ab
(`run-progress.ts`). Damit fehlt er, sobald der Zug endet, ein neuer beginnt, der Aufruf über 4 KB liegt (K5 lagert ihn
aus) oder das Werkzeug keine ganze Liste schickt (`TaskCreate`/`TaskUpdate` in Claude Code).

## Attempts

- V1 2026-12-28
  - **Context:** `d8451490`, Claude Code 2.1.330 mit `claude-haiku-5-5`, zwei Läufe (mit und ohne
    `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`), Plan mit 40 Aufgaben durch den echten `EventStore`
  - **Change:** keine; Ausgangszustand messen
  - **Why:** vor dem Umbau wissen, welche Lagen heute keinen Plan zeigen
  - **Hypothesis:** wie oben
  - **Expected (before the test):** 0 von 4 Lagen zeigen einen Plan (Zug beendet, neuer Zug, Plan über 4 KB,
    Claude-Aufgaben); ohne den Schalter bietet Claude Code gar kein Plan-Werkzeug an
  - **Result:** wie erwartet 0 von 4 (Kontrolle: laufender Zug mit kleiner Liste zeigt 4 von 4 Aufgaben). Ohne den Schalter
    meldet die Init-Zeile kein Plan-Werkzeug, das Modell antwortet „keine Werkzeuge“; mit ihm `TaskCreate`, `TaskUpdate`,
    `TaskList`, `TaskGet`. Ein Ergebnis nennt die Nummer nur im Text (`Task #1 created successfully: …`).
  - **Decision:** adopted, Hypothese bestätigt; Umbau in V2
  - **Evidence:** `packages/adapters/claude/test/fixtures/task-tools.jsonl` (anonymisierter Mitschnitt)
- V2 2026-12-28
  - **Context:** wie V1, dazu Claude Code 2.1.330 und pi 1.6.0 durch einen eigenen Hub (Runner `process`)
  - **Change:** gemeinsame Faltung in `@ancientvoid/contracts`, der Hub schreibt `session.plan_updated` vor K5 ins Journal,
    die PWA zeigt den Plan der Session statt des Zugs; Claude startet mit dem Schalter, pi mit `todowrite` ([ADR-0174](../docs/adr/0174-arbeitsplan-der-session-faltet-der-hub-aus.md))
  - **Why:** V1
  - **Hypothesis:** Kennt der Hub den Plan und liest er ihn vor dem Auslagern, fehlt er in keiner der vier Lagen
  - **Expected (before the test):** 4 von 4 Lagen zeigen den Plan (dieselbe Probe wie V1: 4, 4, 40 und 2 Aufgaben)
  - **Result:** 4 von 4 (4, 4, 40 und 2 Aufgaben). Echte CLIs durch den Hub: Claude und pi melden je zwei Aufgaben live,
    beide Pläne stehen nach `SIGKILL` und Neustart unverändert da. Nebenbefund: Zwei Extensions mit demselben
    Werkzeugnamen beenden pi beim Laden; `todowrite` meldet sich deshalb erst in `session_start` an.
  - **Decision:** adopted
  - **Evidence:** `session-plan.test.ts`, `session-plan.routes.integration.test.ts`, `plan-adapters.test.ts`, `e2e/specs/session-plan.spec.ts`
- V3 2026-12-28
  - **Context:** Review von V2 mit den vier eingerichteten Harnesses (Claude Code 2.1.330, Claude am lokalen Qwen, pi 1.6.0,
    FreeHand 0.1.4) durch einen eigenen Hub; Aufgabe mit vier Schritten, einmal mit und einmal ohne das Wort „Plan“
  - **Change:** Wiederholungen an der Aufruf-Kennung erkennen statt am Titel; ACP-Schalter `planTool: false`, mit dem der Hub
    den Meldeweg nennt; Worker bekommen die Adresse ihres Hubs (`ANCIENTVOID_URL`)
  - **Why:** FreeHand zeigte keinen Plan: Es hat kein Aufgaben-Werkzeug und erfuhr nichts von `hubctl plan`. Nach `/clear` zählt
    Claude wieder ab 1, und eine gleichnamige Aufgabe verschwand
  - **Hypothesis:** Der Meldeweg fehlt nicht, er ist dem Agenten nur unbekannt
  - **Expected (before the test):** nicht vorab notiert; aus der Hypothese folgt ein Plan bei FreeHand
  - **Result:** FreeHand meldet seinen Plan, auch ohne dass die Aufgabe ihn verlangt. Nach `/clear` stehen beide neuen Aufgaben da.
    Von selbst planen Claude (Haiku) und pi ohne Sitzungsregeln in 0 von 2 Läufen, mit ihnen in 6 von 6; pi schloss seinen
    Plan einmal nicht ab
  - **Decision:** adopted
  - **Evidence:** `plan.test.ts`, `session-plan.test.ts`, Läufe vom 28.12.2026 (kleine Stichprobe, eine Aufgabe)

## Offen

- Codex, OpenCode und Cursor sind auf diesem Rechner nicht installiert: nur am Protokoll geprüft, Cursor ohne Mitschnitt.
- Ob die Regeln die Arbeit sonst besser oder langsamer machen, ist nicht gemessen; der Standard bleibt aus (T114.6).
