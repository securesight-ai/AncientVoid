---
id: P0033
title: To-do der Sitzung ist als reiner 3/3-Zaehler nicht als Arbeitsplan erkennbar
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0033: To-do der Sitzung ist als reiner 3/3-Zaehler nicht als Arbeitsplan erkennbar

**Vermutete Ursache:** Die eingeklappte Sitzungsleiste zeigt nur `3/3 · Kontext 8 %`. Der Zahl fehlt ein Zeichen, das sie als To-do ausweist.

## Attempts

- V1 2026-12-28
  - **Context:** AncientVoid main, live Sitzung `46f676c8`, Arbeitsplan mit drei erledigten Aufgaben, Handy 390 × 844
  - **Change:** Der Plan-Zähler erhält die sprachunabhängige Markierung `☑`.
  - **Why:** Nutzerfund am Handy: Der Hub liefert den Arbeitsplan, doch die Sitzung zeigt ihn eingeklappt ohne erkennbares To-do.
  - **Hypothesis:** Der Plan ist vorhanden, aber seine Zusammenfassung ist visuell nicht als To-do lesbar.
  - **Expected (before the test):** Die Leiste zeigt `☑ 3/3` statt nur `3/3`; ein Tippen öffnet weiterhin dieselbe Aufgabensliste.
  - **Result:**
  - **Decision:**
  - **Evidence:**
