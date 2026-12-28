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
- V3 2026-12-28
  - **Context:** OPPi 1.2.0, EVO über NetBird, Bridge `ancientvoid-evo`
  - **Change:** OPPi über adapter-pi (`command: oppi`, `-e` EVO-Erweiterung, eigener `sessionsDir`), Modelle/Auth per Symlink von pi
  - **Why:** OPPi spricht kein ACP, ist aber pi-kompatibel
  - **Hypothesis:** Der pi-Adapter kann OPPi ohne Codeänderung fahren.
  - **Expected (before the test):** `oppi --list-models` zeigt die av-evo-Modelle; ein Zug im JSON-Modus antwortet.
  - **Result:** Ohne `-e` nur meridian-Modelle (OPPi lädt pi-Erweiterungen nicht). Mit `-e`: 6 av-evo-Modelle. Erste Züge 502 bzw. 507 (Grafikspeicher durch Muse belegt), mit Muse Antwort „bereit“.
  - **Decision:** adopted. Eintrag `oppi` in der Live-hub.config.json; Lauf über den Hub nach dem Neustart.
  - **Evidence:** `docs/adapters.md` (OPPi), `/tmp/av-oppi-probe4.jsonl`.
