---
id: P0085
title: Nightly rot und Epic-Stand widersprüchlich durch fehlende Prüfungen
status: open
area: ci
opened: 2026-12-31
updated: 2026-12-31
models: []
adr: []
skills: []
superseded_by:
---

# P0085: Nightly rot und Epic-Stand widersprüchlich durch fehlende Prüfungen

**Suspected cause:** Falsche Versionsklasse und zweiter Merge-Pfad. Standtexte altern nach parallelen Merges.

## Attempts

- V1 2026-12-31
  - **Context:** Codex, Node 26, c497dfda4, #2002, #2000, #1999
  - **Change:** Beide Merge-Wege prüfen, betroffene Tests einzeln ausführen.
  - **Why:** Rote CI und offene Tracker mit main abgleichen.
  - **Hypothesis:** Major wird durchgelassen, PWA-Wächter bereits korrigiert.
  - **Expected (before the test):** Merge-Test vor Änderung rot, danach grün. Zwei PWA-Dateien grün. Nightly-Reproduktion unbekannt, erste Messung.
  - **Result:** 63/63 grün (STT, Evo, beide PWA-Wächter). BUG-0514 rot mit version-update:major, nach Positivliste und Ausschluss des allgemeinen Wächters 53/53 grün. Nightly #2002 enthält zusätzlich 19 E2E-Dateien. npm ci offline scheiterte beim Git-Setup, nachgeholt mit node scripts/setup-git.mjs.
  - **Decision:** Merge-Korrektur übernehmen, gehostete Fehler offen lassen.
  - **Evidence:** scripts/ci-pipeline.test.mjs, apps/hub/test/modules/voice/stt-engine.test.ts, scripts/evo/server.test.mjs, apps/pwa/test/{css-tokens,ui-primitives}.test.ts

- V2 2026-12-31
  - **Context:** Codex, main c497dfda4, P000, P98, P129, P131
  - **Change:** IDs und Nachweise abgleichen, offene Epics nach §3.1 zählen, Demo und Inferenz gezielt prüfen.
  - **Why:** Ein grüner Statuscheck übersieht doppelte IDs.
  - **Hypothesis:** Genau eine Doppelbelegung, fehlende Störfallpaare und überholte Statusangaben.
  - **Expected (before the test):** T000.90 zweimal, danach einmal. P98 mindestens zwei Lücken. E2E unbekannt, erste Messung.
  - **Result:** T000.90 zweimal, nach Korrektur einmal. check:epics grün. P98 vor Korrektur 192 Treffer in 32 Dateien. Demo T109.4 rot, zwei gleich benannte Buttons.
  - **Decision:** P131 unter T000.92 führen. Demo und P98 gesondert bearbeiten.
  - **Evidence:** epics/EPIC-000-testsuite-fuer-menschen.md, demo-build.spec.ts:221, docs/stoerfall-kriterien.md
  - **Nachprüfung:** Inferenz-Spec 6/6, Demo nach #2101 ohne Mehrdeutigkeit. P98 nach Nacharbeit 200 Treffer, 174 Störfall-IDs vor der Archivierung, #2102 gemergt. T109.8 zunächst falsche Zählung aller sichtbaren Knöpfe. Direkt an der Überschrift 2 → 1 auf allen Formaten. Während der Navigation lag die Freigabe teils noch außerhalb des Bildes. Nach dem Übergang verdeckte der Streifen die Eingabe (Geometrieprüfung rot). Mit eigener Zeile und Prüfung des gesamten Docks 29/29 in demo-build.spec.ts, PWA-Wächter 21/21. Die vorhandene Aktualisierung genügt.
