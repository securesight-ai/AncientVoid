---
id: P0070
title: Der Chat-Verlauf hat keine Suche, und die vorhandene Volltextsuche ist für Laien-Anfragen zu wörtlich und zu langsam
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: []
adr: [0191]
skills: []
superseded_by:
---

# P0070: Der Chat-Verlauf hat keine Suche, und die vorhandene Volltextsuche ist für Laien-Anfragen zu wörtlich und zu langsam

**Suspected cause:** Die Verlaufsleiste kennt nur Titel und Zeit. Die Volltextsuche des Hubs verlangt alle Wörter in **einer** Nachricht, kennt keine
Füllwörter und keine Wortformen, durchsucht die unsichtbare Längen-Anweisung mit und fragt den Index aller Sessions, auch der riesigen Werkzeugspuren.

## Attempts

- V1 2026-12-30
  - **Context:** `main` `4e70c9d24`, Abzug der Live-Datenbank, 16 Chats, 39 Anfragen mit bekanntem Ziel (Wort 6, Wortform 7, Tippfehler 6, ganzer Satz 8,
    Zeitangabe 2, Umschreibung 7, nichts zu finden 3); die Anfragen bleiben wegen privater Inhalte außerhalb des Repos
  - **Change:** keine, `SessionTextIndex.search` auf das Chat-Projekt begrenzt
  - **Why:** Vergleichsstand
  - **Hypothesis:** Einzelne Wörter gehen gut, Sätze, Formen und Zeitangaben nicht
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Platz 1 in 25 von 39, unter den ersten drei 32 von 39, bis 1355 ms je Anfrage und so lange blockiert der Hub
  - **Decision:** als Grundlage zu langsam für Mitsuchen beim Tippen
  - **Evidence:** Messskript außerhalb des Repos
- V2 2026-12-30
  - **Context:** wie V1
  - **Change:** eigener Wortindex im Speicher, nur über Fragen und Antworten des Chat-Projekts, gebaut aus `transcript_lines`; Wertung je Gespräch
  - **Why:** Der Bestand ist klein. Mit eigener Wortliste lassen sich Tippfehler, Formen und Zusammensetzungen gegen die eigenen Gespräche prüfen
  - **Hypothesis:** siehe Ursache
  - **Expected (before the test):** Platz 1 in mindestens 35 von 39, unter 100 ms je Anfrage, bei „nichts zu finden“ weiter 3 von 3
  - **Result:** Platz 1 in 32 von 39, höchstens 6,8 ms. Wort 6/6, Tippfehler 6/6, Satz 8/8, Zeit 2/2, nichts zu finden 3/3, Wortform 6/7, Umschreibung
    1/7. Bei 1000 künstlichen Gesprächen 24 bis 52 ms je Anfrage
  - **Decision:** behalten. Das Ziel 35 ist mit Wörtern allein nicht zu erreichen, die Lücke sind fast nur Umschreibungen
  - **Evidence:** [ADR-0191](../docs/adr/0191-gespraechssuche-im-chat.md), `apps/hub/test/features/search/conversation-search.test.ts`
- V3 2026-12-30
  - **Context:** wie V1, dazu das lokale Qwen3.8 als Hilfsmodell; die 17 Anfragen der Gruppen Wortform, Umschreibung und nichts zu finden
  - **Change:** Das Hilfsmodell wählt aus einer nummerierten Liste der Gespräche (Titel, erste Fragen, typische Wörter)
  - **Why:** Ein erster Versuch, das Modell Suchwörter ergänzen zu lassen, brachte allgemeine Wörter und falsche Treffer
  - **Hypothesis:** Das Modell kennt die Bedeutung, die Liste hält es bei dem, was es gibt
  - **Expected (before the test):** mindestens 5 von 7 Umschreibungen, unter 3 s
  - **Result:** 15 von 17, davon Umschreibung 6/7, 1,6 bis 2,4 s
  - **Decision:** behalten, als zweite Stufe nach den Wörtern und nur mit eingerichtetem Hilfsmodell
  - **Evidence:** ADR-0191, `e2e/specs/chat-suche.spec.ts` (Ablauf mit Stand-in-Modell)
