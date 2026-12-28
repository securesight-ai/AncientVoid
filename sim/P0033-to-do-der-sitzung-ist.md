---
id: P0033
title: To-do der Sitzung ist als reiner 3/3-Zaehler nicht als Arbeitsplan erkennbar
status: solved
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
  - **Result:** Auf dem produktiven Hub erschien nach Auslieferung von PR #1959 `☑ 2/4`. Aufgeklappt zeigte die Sitzung vier Aufgaben mit Status und Checkpoint.
  - **Decision:** adopted
  - **Evidence:** https://cachyos-ai.taila03493.ts.net/version.json nannte `9a40e70e...`; Browserdurchlauf am 28.12.2026, Screenshots `/tmp/av-live443-chat-entry.png` und `/tmp/av-live443-plan-expanded.png`
