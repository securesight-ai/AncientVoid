---
id: P0031
title: Learning-Loop wird je nach Harness uebersehen, weil globale und projektindividuelle Regeln nicht zuverlaessig zusammen bereitstehen
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: [0176]
skills: [learning-loop-project, learning-loop-jedem-projekt-anwenden-und]
superseded_by:
---

# P0031: Learning-Loop wird je nach Harness uebersehen, weil globale und projektindividuelle Regeln nicht zuverlaessig zusammen bereitstehen

**Ursache:** Nur bestimmte Harness laden ihre eigenen globalen Regel- oder Skill-Dateien. Die Learning-Loop war bisher an diese Harness-Bestandteile gebunden; ein neues Projekt bekam keinen garantierten Zugang zu einer globalen und einer projektindividuellen Datei.

## Attempts

- V1 2026-12-28
  - **Context:** qwen3.8-max-preview (OpenCode), FreeHand 1.0.10, AncientVoid main, 30 Skills in FreeHand/Pi geprüft
  - **Change:** Skill `chat-screenshot-render` in `~/.freehand/skills` und `~/.pi/agent/skills` installiert und Screenshot-Regel in die globale Pi-`AGENTS.md` geschrieben
  - **Why:** prüfen, ob eine Harness-Installation die Learning-Loop zuverlässig macht
  - **Hypothesis:** Wenn jede Harness-Konfiguration eine Kopie enthält, nutzt sie der Agent automatisch
  - **Expected (before the test):** Die Datei existiert; ein nachfolgender FreeHand-Ablauf verwendet sie ohne zusätzlichen Hinweis
  - **Result:** Die Datei wurde gefunden, doch dieselbe Learning-Loop blieb für ein neues Projekt oder einen Harness ohne Pi-Regeln ohne garantierten Einstieg
  - **Decision:** rejected
  - **Evidence:** `ls`-Prüfung: 30 aktive Skills in FreeHand und Pi; Skill-Datei 1.540 Bytes

- V2 2026-12-28
  - **Context:** qwen3.8-max-preview (OpenCode), Pi und FreeHand, neue Testprojekte mit jeweils gleicher Grundidee
  - **Change:** globale Learning-Loop als separate Referenz und projektindividuelle Vorlage entworfen
  - **Why:** projektübergreifende Regeln vom projektspezifischen Kontext trennen
  - **Hypothesis:** Die Vergessensursache ist nicht nur „Skill fehlt“, sondern das Fehlen eines stabilen Zugangs zu beiden Ebenen
  - **Expected (before the test):** Ein Harness kann die globale Datei laden, aber nicht automatisch die individuelle Datei eines neuen Projekts finden
  - **Result:** Die Trennung ist nötig; ohne zentrale Zustellung müsste jedes Projekt oder Harness eine eigene Regelinstallation wiederholen
  - **Decision:** adopted as architecture input
  - **Evidence:** `docs/learning-loop-global.md`, `docs/learning-loop-projekt-vorlage.md`, `docs/learning-loop.md`

- V3 2026-12-28
  - **Context:** qwen3.8-max-preview (OpenCode), Hub 0.1.0, `session-rules.test.ts`, zwei getrennte Projektverzeichnisse
  - **Change:** Hub stellt der Session zuerst die globale und die projektindividuelle Learning-Loop zu, auch wenn `sessionRules.enabled=false`
  - **Why:** jeder Harness soll denselben Zugriff ohne eigene Adapteranpassung erhalten
  - **Hypothesis:** Die gemeinsame Hub-Zustellung beseitigt Harness-Abhängigkeit und hält beide Ebenen getrennt
  - **Expected (before the test):** Ein einzelner Test sieht in beiden Sessions sowohl globalen Pfad als auch den zum Projektordner gehörenden Pfad; zweite Session enthält nicht den Projektzugriff der ersten
  - **Result:** 11 Session-Regel-Tests bestanden, davon der neue Learning-Loop-Fall; erster Start von zwei Projekten nennt beide Pfade und signalisiert fehlende Projektdateien
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/features/sessions/session-rules.test.ts`, Vitest `11 passed`, `docs/adr/0176`
