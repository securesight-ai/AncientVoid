---
id: P0038
title: Reale Harness-Daten und CLI-Verfügbarkeit
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0038: Reale Harness-Daten und CLI-Verfügbarkeit

**Suspected cause:** Originaldatei überschreitet Importlimit, Programme fehlen im PATH.

## Attempts

- V1 2026-12-28
  - **Context:** trials.csv.gz und Hub-Rechner
  - **Change:** Formaterkennung prüfen, offizielle Pakete und Startbarkeit prüfen
  - **Why:** Reale Vergleichsdaten und Harnesses nutzen
  - **Hypothesis:** Größenlimit und Feldvarianten verhindern Import.
  - **Expected (before the test):** 68.197.970 Bytes entpackt, Anzahl verwertbarer Vergleiche unbekannt.
  - **Result:** Originaldatei 68.197.970 Bytes entpackt, 165.425 Versuche, 29 Harnesses. Der Parser liest sie in ~0,9 s; 506 Gruppen, 18 Vergleiche (Benchmark × Modell × Aufwand), davon 15 rangierbar bei Gewicht 60/40/0. Einziges Hindernis war das 32-MiB-Limit. Zusätzlich: der Stichprobenschlüssel (`sample`) als Volltext machte den gespeicherten Schnappschuss 2,7 MB groß.
  - **Decision:** adopted. Limit auf 128 MiB, `sample` als kurzer Prüfwert (Snapshot 0,1 MB).
  - **Evidence:** `apps/pwa/src/features/evaluation/infrastructure/results.ts`, `domain/harness-ranking.ts`; Messung mit Wegwerfskript gegen die Originaldatei (Claude, 28.12.2026).
- V2 2026-12-28
  - **Context:** omarchy, installierte CLIs
  - **Change:** ACP-`initialize` gegen jedes installierte CLI
  - **Why:** Installation allein belegt nicht, dass der Hub sie ansprechen kann
  - **Hypothesis:** Alle P129-Presets antworten auf `initialize`.
  - **Expected (before the test):** 9 von 9 antworten.
  - **Result:** 7 von 9: qwen-code, vibe-acp, goose, cline, openhands, crush, freehand antworten. kimi-cli ist eingestellt (verweist auf Kimi Code CLI), openclaw braucht ein Gateway. OPPi spricht kein ACP.
  - **Decision:** adopted als Stand; Kimi Code, OpenClaw-Gateway und OPPi-Anbindung offen.
  - **Evidence:** `docs/adapters.md` (Abschnitt P129-Presets).
