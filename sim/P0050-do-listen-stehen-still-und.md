---
id: P0050
title: To-do-Listen stehen still und die Leiste klappt zu: eine Regel am Anfang reicht nicht, die Karte haengt am Geraetespeicher
status: open
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: [deepseek-v4.1-flash-1214, qwen3.8-flash-next-iq3_s]
adr: []
skills: []
superseded_by:
---

# P0050: To-do-Listen stehen still und die Leiste klappt zu: eine Regel am Anfang reicht nicht, die Karte haengt am Geraetespeicher

**Ursache:** (a) Die Vorgabe steht einmal am Anfang und wird im langen Lauf vergessen. (b) Ohne eigenes Werkzeug musste der Agent für jedes Häkchen die
ganze Liste neu schreiben. (c) Die Karte rechnete die Leiste aus dem Speicher des Geräts und nur im Status „arbeitet“; jedes neue Ereignis ließ sie
verschwinden. (d) Die Leiste in der Session klappte bei jedem Zugende absichtlich zu.

## Attempts

- V1 2026-12-29
  - **Context:** 11 Züge mit Liste, 21 Züge mit mindestens 8 Werkzeugen ohne Liste (28. und 29.12., Claude und FreeHand); darunter ein Auftrag mit 12 Punkten
  - **Change:** nur gemessen
  - **Why:** Der Nutzer sieht Punkte nicht oder zu spät abgehakt
  - **Hypothesis:** Es fehlt nicht am Werkzeug, sondern an der Aktualisierung im Lauf
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Auftrag mit 12 Punkten: 180 Werkzeuge, 4 Stände, Lücken von 77 und 90 Werkzeugen, am Ende 10 Punkte zugleich auf „läuft“, keiner je abgehakt. Die
    Beispielwörter „Fertig“, „Läuft“, „Offen“ standen wörtlich als Punkte in der Liste
  - **Decision:** Ursache bestätigt
  - **Evidence:** Journale der Sitzungen
- V2 2026-12-29
  - **Context:** Web-Recherche: Erinnerung nach N Aufrufen ohne Liste (Amplifier 3, agent-sdk 5, Cline 6, ein Beitrag 3), immer mit dem Stand; genau ein laufender
    Punkt; Prüfung vor dem Aufhören mit Schleifenschutz (Stop-Hook von Claude Code). Cline hat seine Fassung wieder entfernt: zu wenig Nutzen neben dem neuen
    Harness. Gemessene Vergleiche nennt keine der Quellen
  - **Change:** `PlanGuard` im Hub: Erinnerung nach 12 Werkzeugen, Prüfung vor dem Zugende; `hubctl plan --done`; Karte vom Hub; Leiste bleibt, wie sie war
  - **Why:** wirkt mit jedem Harness, statt je CLI einen Hook zu pflegen
  - **Hypothesis:** Ein kurzer Weg zum Abhaken plus Erinnerung mit Stand hält die Liste aktuell
  - **Expected (before the test):** Auftrag mit 9 Punkten, FreeHand und pi: größte Lücke höchstens 15 Werkzeuge, nie mehr als ein laufender Punkt, am Ende alles
    abgehakt
  - **Result:** FreeHand (630 s, 37 Werkzeuge): erfüllt. Größte Lücke 11, immer genau ein laufender Punkt, neun Häkchen einzeln, am Ende alles abgehakt, ohne
    eine Erinnerung des Hubs. Der kurze Befehl trägt also den größten Teil. Ein kürzerer Lauf davor hakte einmal drei Punkte zusammen ab. pi (766 s, 58 Werkzeuge):
    alle Punkte abgehakt, immer ein laufender Punkt, größte Lücke 13. Zweimal zwei Punkte zusammen abgehakt. Nach 12 Werkzeugen ohne neuen Stand kam die
    Erinnerung, einen Aufruf später war der Punkt abgehakt. Je ein Lauf, keine Quote
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/features/sessions/plan-guard.test.ts`, `e2e/specs/plan-leiste.spec.ts`
- V3 2026-12-29
  - **Context:** erste echte Sitzung auf dem neuen Stand (FreeHand, Auftrag mit 12 Punkten von vor dem Update). Die Prüfung vor dem Zugende griff: Der Agent
    wollte mit „Fertig“ aufhören, der Hub nannte vier offene Einträge (drei davon alte Beispielwörter), der Agent arbeitete weiter. Dann meldete er als
    ganze Liste nur seinen letzten Punkt, abgehakt. Der offene Punkt „Chat-Unterhaltungen in eigener Gruppe“ war weg, die Liste zeigte 1/1
  - **Change:** `withoutLoss` und `lostTasks`: Teilmeldungen werden ergänzt, Listen ohne die offenen Punkte abgewiesen; bei eigenen Aufgaben-Werkzeugen nennt
    der Hub die verlorenen Punkte
  - **Why:** eine Liste, die Offenes verliert, zeigt „fertig“, obwohl etwas fehlt
  - **Hypothesis:** Der Verlust entsteht beim Neuschreiben der ganzen Liste, nicht beim Abhaken
  - **Expected (before the test):** Dieselbe Meldung wie in der Sitzung lässt den offenen Punkt stehen; eine Liste mit neuen Punkten ohne die offenen wird abgewiesen
  - **Result:** im Test erfüllt; in einer echten Sitzung noch nicht beobachtet
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/features/sessions/plan-guard.test.ts`
