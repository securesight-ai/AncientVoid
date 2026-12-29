---
id: P0049
title: To-do-Liste und Projektdatei haengen am Modell und an einem Schalter, der ab Werk aus ist
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: [qwen3.8-flash-next-iq3_s]
adr: [0180]
skills: []
superseded_by:
---

# P0049: To-do-Liste und Projektdatei haengen am Modell und an einem Schalter, der ab Werk aus ist

**Ursache:** Die Regel zum Plan steckte in der Liste hinter `sessionRules.enabled`; die ist nach dem Vergleich T114.6 ab Werk aus. Die Projektdatei der
Learning-Loop sollte der Agent selbst anlegen, und Agenten tun das nicht verlässlich.

## Attempts

- V1 2026-12-29
  - **Context:** Hub `c0070f45d`, Sitzungen seit 27.12.: pi 19, claude 4, freehand 11, Schalter ab Werk
  - **Change:** nur gezählt: Sitzungen mit To-do-Liste, Projekte mit `docs/learning-loop.md`
  - **Why:** der Nutzer vermisst die Liste in neuen Sitzungen
  - **Hypothesis:** Ohne Aufforderung führt kaum ein Agent eine Liste
  - **Expected (before the test):** unknown, first measurement
  - **Result:** 1 von 34 Sitzungen mit `todowrite`. Projektdatei in 1 von 27 Repos; in einem Ordner blieb sie trotz mehrfacher Aufforderung aus
  - **Decision:** Ursache bestätigt
  - **Evidence:** Journale der Sitzungen
- V2 2026-12-29
  - **Context:** wie V1, `main` `c0070f45d`
  - **Change:** `PLAN_RULE` gilt immer, die fünf übrigen Regeln bleiben hinter dem Schalter; der Hub legt globale und Projektdatei selbst an, letztere
    außerhalb des Repos; der Zustellstand der Loop übersteht den Hub-Neustart
  - **Why:** Vorgabe des Nutzers: in jeder Session und für jeden Nutzer der neuen Fassung
  - **Hypothesis:** siehe Ursache
  - **Expected (before the test):** Je eine echte Sitzung mit FreeHand 0.1.4 und pi bekommt ohne Konfiguration beide Vorgaben, beide Dateien liegen da, und beide
    führen bei einem Auftrag mit drei Schritten eine Liste
  - **Result:** erfüllt, je ein Lauf am getrennten Hub mit lokalem Qwen 3.8 Flash. FreeHand 27 s, drei Aufgaben über `hubctl plan`, alle abgehakt; pi 54 s, vier
    Aufgaben über `todowrite`, alle abgehakt. Beide Vorgaben zugestellt, beide Dateien angelegt. Nebenwirkung: Ein Agent legte im Projekt eine
    `PROGRESS.md` an, wie die Learning-Loop es verlangt. Ein Lauf je Harness belegt den Weg, keine Quote
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/learning-loop.test.ts`, `apps/hub/test/features/sessions/session-rules.test.ts`
- V3 2026-12-29
  - **Context:** FreeHand 0.1.4 mit Qwen 3.8 Flash, Sitzung im Projekt der Chat-Fassade, Auftrag mit 12 Punkten, `sessionRules` an
  - **Change:** nur beobachtet, danach die Vorgabe auch in der Chat-Fassade zugestellt
  - **Why:** der Nutzer sah trotz eingeschalteter Vorgabe keine Liste
  - **Hypothesis:** Die Chat-Fassade erkennt nur Adapter und Ordner und ersetzt den ganzen Block
  - **Expected (before the test):** Mit der Änderung steht die Vorgabe in jeder Nachricht der Chat-Fassade
  - **Result:** Ursache bestätigt: Die Nachricht trug nur die Alltags-Weisung, kein `session.rules_delivered`. Nach der Änderung steht die Vorgabe im Prompt (Test);
    eine echte Sitzung steht aus
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/features/sessions/chat-face.test.ts`
- V4 2026-12-29
  - **Context:** getrennter Hub mit `chat`, `qwen3.8-flash-next-iq3_s`, je ein Chat mit FreeHand 0.1.4 und pi: „moinsen“, dann ein Auftrag mit drei Dateien
  - **Change:** Chat bekommt alle Vorgaben im Hintergrund, erkannt am Projekt statt am Harness; Vorgaben zuerst nur mit der ersten Nachricht
  - **Why:** Nutzerentscheid: im Hintergrund alles, in der Antwort nichts davon, mit jedem Harness
  - **Hypothesis:** Der Zusatz „nur für echte Aufgaben“ und die Weisung in Alltagssprache reichen
  - **Expected (before the test):** Begrüßung unter 30 s ohne Werkzeuge, keine Internas in den Antworten, beim Auftrag eine To-do-Liste in beiden Harnesses
  - **Result:** Begrüßung 8 und 10 s ohne Werkzeuge, keine Internas. **Keine Liste** in beiden: Die Vorgabe ging nach der Begrüßung unter
  - **Decision:** teilweise übernommen, Liste siehe V5
  - **Evidence:** Probelauf, ein Lauf je Harness
- V5 2026-12-29
  - **Context:** wie V4
  - **Change:** Die To-do-Liste steht im Chat bei jeder Frage in der Weisung, als erster Punkt
  - **Why:** V4 ohne Liste
  - **Hypothesis:** Die Nähe zur Frage entscheidet, nicht der Wortlaut
  - **Expected (before the test):** Beide führen beim Auftrag eine Liste, sonst wie V4
  - **Result:** erfüllt: je vier Punkte in Alltagssprache, alle abgehakt (FreeHand 73 s, pi 106 s); Begrüßung 10 und 16 s; keine Internas
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/features/sessions/chat-face.test.ts`, `e2e/specs/chat-todo.spec.ts`
