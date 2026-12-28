---
id: P0017
title: Hub verbraucht dauerhaft 30 Prozent eines Kerns: tmux-Prozessstarts und ein Schreibzugriff je Anfrage
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0017: Hub verbraucht dauerhaft 30 Prozent eines Kerns: tmux-Prozessstarts und ein Schreibzugriff je Anfrage

**Suspected cause:** Jeder laufende Worker startet alle 200 ms ein `tmux`, jede arbeitende Session je Listenabruf ein weiteres, und jede angemeldete Anfrage schreibt `last_used_at` mit fsync. Alles blockiert den Hauptthread.

## Attempts

- V1 2026-12-28
  - **Context:** laufender Hub `b036afd3e`, Node 26, 60 s CPU-Profil über den Inspector; 6 Worker. Hauptthread 58 % beschäftigt, davon 67 % `spawn`, 47 % `isPaneDead`, 14 % `TmuxRunner.list`, 16 % `tokens.verify`
  - **Change:** (a) ein gemeinsamer Takt fragt mit `tmux list-panes -a` alle Panes auf einmal; (b) gleichzeitige `list()`-Aufrufe teilen sich ein `tmux list-sessions`; (c) `last_used_at` höchstens einmal je Minute und Token schreiben
  - **Why:** Das Profil zeigt diese drei Stellen mit zusammen rund 77 % der Arbeitszeit
  - **Hypothesis:** Die Last entsteht durch die Zahl der Prozessstarts und Schreibzugriffe, nicht durch die Arbeit darin
  - **Expected (before the test):** Messstand mit 6 Workern und 300 MB Heap: CPU des Elternprozesses beim Überwachen mindestens 70 % kleiner; 6 gleichzeitige `list()` mindestens 60 % billiger; wiederholtes `verify` mindestens 95 % schneller. Am laufenden Hub mit ähnlich vielen Workern: Hauptthread unter 25 % beschäftigt
  - **Result:** Messstand, Median aus je 5 Läufen im Wechsel: Überwachen 88 → 18 ms CPU je Sekunde (−79 %), Listenabruf mit 6 Sessions 9,5 → 2,1 ms (−78 %), wiederholtes `verify` 6,1 → 0,012 ms. Am laufenden Hub (`1407b4173`, 5 statt 6 Worker, nachts, 60 s Profil): Hauptthread 58 → 15 % beschäftigt, CPU des Hub-Prozesses 30 → 13 % eines Kerns; `verify` und die Pane-Abfrage je Worker tauchen nicht mehr auf. Die Zahl der Anfragen war nicht in beiden Fenstern gleich kontrolliert
  - **Decision:** adopted
  - **Evidence:** `packages/workers/test/tmux-polling.test.ts`, `apps/hub/test/features/identity/tokens.test.ts`
