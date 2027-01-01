---
id: P0093
title: Der Planer greift im Chat nicht von selbst
status: solved
area: sessions
opened: 2027-01-01
updated: 2027-01-01
models: [Qwen4-35B-A3B q4pide]
adr: ["0201"]
skills: []
superseded_by:
---

# P0093: Der Planer greift im Chat nicht von selbst

**Suspected cause:** ADR-0192 lässt die Chat-Fassade aus, und niemand prüft, ob ein Plan dasteht.

## Attempts

- V1 2027-01-01
  - **Context:** eigener Hub, Chat-Fassade mit pi und Qwen 4 (q4pide), kleine Aufträge an einem Rechenskript; Stand `c497dfda4`
  - **Change:** keine
  - **Why:** Der Nutzer fragte, warum eine Korrektur ohne Plan entstand
  - **Hypothesis:** Im Chat kommt die Planvorgabe nie an
  - **Expected (before the test):** unbekannt, erste Messung
  - **Result:** 3 Läufe: Websuche vor dem ersten Code-Edit 0 von 3, sichtbarer Plan 0 von 3
  - **Decision:** open
  - **Evidence:** Ereignisse der Läufe, ausgewertet am 01.01.2027
- V2 2027-01-01
  - **Context:** wie V1, Zweig `feat/planer-im-chat`
  - **Change:** Vorgabe auch im Chat, Websuche in `plan-vor-code` Pflicht, Erinnerung beim ersten Code-Edit ohne Plan
  - **Why:** Die Regel stand deutlich da und wurde trotzdem übergangen
  - **Hypothesis:** Zustellen allein genügt nicht, die Erinnerung schließt den Rest
  - **Expected (before the test):** Websuche in mindestens 5 von 6 Läufen; ohne Plan kommt die Erinnerung, danach steht er da
  - **Result:** 6 Läufe: Websuche vor dem ersten Code-Edit 6 von 6. Plan vor dem ersten Edit 3 von 6, in den übrigen 3 nach der Erinnerung, zusammen 6 von 6.
    Zuvor lag das Probeprojekt unter `/tmp`; dort zählt nichts als Code, also kam keine Erinnerung. Ein Plan war englisch beschriftet, der Hub erkannte ihn
  - **Decision:** adopted
  - **Evidence:** `plan-guard.test.ts`, `code-edit.test.ts`; 24.586 Shell-Aufrufe gegen 2.160 mit Datei-Werkzeug im Verlauf des Hubs, deshalb zählen Schreibzugriffe über die Shell mit
