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

- V3 2026-12-31
  - **Context:** Codex, Vitest, Nightly #2002, d35ed13fd
  - **Change:** Prozessende während des Installationsabschlusses im Test anhalten.
  - **Why:** Zwischen Schreiben des Manifests und Rücksetzen des Fehlerzählers kann das erste Diktat starten.
  - **Hypothesis:** Die neue Version meldet sich zu früh bereit.
  - **Expected (before the test):** Vorher Testohr trotz ausstehendem stop, danach null bis zum Abschluss. Die alte Version bleibt beim Download verfügbar.
  - **Result:** Vorher Testohr bei angehaltenem stop, danach null. 14/14 inkl. Wechsel grün. Promise.withResolvers war im TS-Ziel nicht enthalten, nach Umstellung auf Promise auch typecheck und lint grün.
  - **Decision:** Die neue Version erst nach dem Abschluss freigeben. Der exakte Zeitablauf auf dem Hosted Runner bleibt unbekannt.
  - **Evidence:** apps/hub/test/modules/voice/stt-engine.test.ts

- V4 2026-12-31
  - **Context:** Vitest, scripts/evo/server.test.mjs, Nightly #2002
  - **Change:** stderr bis nach dem zweiten HTTP-Ergebnis pausieren und anschließend fortsetzen.
  - **Why:** HTTP und stderr sind getrennte Streams.
  - **Hypothesis:** Die Prüfung liest das Journal vor der zweiten Meldung.
  - **Expected (before the test):** Vorher eine Ablehnung statt zwei, danach zwei und kein Start.
  - **Result:** Beide Zeilen pausiert ergab null, nur die zweite pausiert die identische Meldung wie im Nightly (1 statt 2). Mit expect.poll auch bei verzögerter Zustellung grün.
  - **Decision:** Nur im Test auf das Journal warten, anschließend den Startausschluss prüfen. Künstliche Pause entfernt.
  - **Evidence:** scripts/evo/server.test.mjs, Fall Neben Halogen

- V5 2026-12-31
  - **Context:** Playwright mobile, Nightly #2002, accent-color.spec.ts
  - **Change:** Vorbedingungen des Aussehens gegen den tatsächlichen Start prüfen.
  - **Why:** Neun Ausfälle derselben Spec.
  - **Hypothesis:** Die Tests setzen das dunkle Thema voraus, der Browser startet hell.
  - **Expected (before the test):** Erste Prüfung erwartet #b58cff, erhält den hellen Standard. Nach expliziter Themenwahl ist der dunkle Start reproduzierbar.
  - **Result:** #6a3cc9 und rgb(106, 60, 201) statt der dunklen Werte. Mit explizitem Start 17/17 plus Presets 2/2. Der weiße Hintergrund war im hellen Preset zulässig.
  - **Decision:** Dunkle Vorbedingung nur in betroffenen Fällen, System als Standard explizit prüfen.
  - **Evidence:** e2e/specs/{accent-color,appearance-font,appearance-presets,settings-layout,windows}.spec.ts

- V6 2026-12-31
  - **Context:** Playwright, mobile, 14 weitere fehlgeschlagene Fälle aus #2002
  - **Change:** Gemeldete Zeilen gegen den aktuellen Arbeitsstand prüfen.
  - **Why:** Reproduzierbare Abweichungen von sporadischen CI-Ausfällen unterscheiden.
  - **Hypothesis:** Einzelne Selektoren treffen nach UI-Änderungen nicht mehr.
  - **Expected (before the test):** unbekannt, erste Messung pro Fall.
  - **Result:** 11/16 rot (die Inventarzeile erzeugt drei Fälle). Codex hatte nach seiner Antwort einen offenen Plan, pi verglich die Regeln mit der Eingabe. Das Evo-Feld verschwand beim erneuten Start nach Fokusverlust. Zwei Startfehler bleiben separat.
  - **Decision:** Testagenten realistisch abschließen, Auswahl im Test fokussieren und Fokus beim Wiederholen im Evo-Panel halten. Nur fachlich belegte Texte und Wege aktualisieren.
  - **Evidence:** e2e/specs/{harness,steer,modus-modell,dock-visibility,tool-pane,statistik,chat-standort}.spec.ts, ADR-0189 und ADR-0193
