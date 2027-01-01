---
id: P0085
title: Nightly rot und Epic-Stand widersprüchlich durch fehlende Prüfungen
status: solved
area: ci
opened: 2026-12-31
updated: 2027-01-01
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

- V7 2026-12-31
  - **Context:** 28ffd3182, Playwright, #2002
  - **Change:** Vor dem Ende von adapter.start eingetroffene Statuswechsel erhalten.
  - **Why:** Die Statusänderungen treffen bereits vor session.started ein.
  - **Hypothesis:** starting ignoriert Freigabe und Zugende, der spätere Start setzt working.
  - **Expected (before the test):** Vorher zweimal rot, danach ACP waiting_approval und Kontingent error mit Fortsetzung.
  - **Result:** Beide E2E-Fälle vorher rot, danach grün. Neuer Test für das frühe Zugende vorher error statt idle, danach 27/27 in fünf Dateien.
  - **Decision:** Freigabe und Arbeitsbeginn schon während starting anerkennen, nach Rückgabe des Handles den fortgeschrittenen Zustand erhalten.
  - **Evidence:** turn-state, waiting-approval-heal, limit-auto-resume, engine-hold, handover-lead.integration sowie harness.spec.ts:453 und limit-auto-resume.spec.ts:10.

- V8 2026-12-31
  - **Context:** verify #2107 und #2108, check:context
  - **Change:** Lokale Prüfung mit den beiden CI-Ergebnissen vergleichen.
  - **Why:** Beide PRs scheitern im gleichen Schritt.
  - **Hypothesis:** Eine gemeinsame Dokumentationsregel betrifft beide Branches.
  - **Expected (before the test):** Mindestens ein identischer Befund in beiden Läufen.
  - **Result:** Unterschiedliche Befunde. Design-System 101/100, Backup 81/80. Nach Prüfung von Tokenquelle, Demo-Layout, CLI und Timer-Recovery beide lokal grün.
  - **Decision:** Bedienung und Wiederanlauf präzisieren, Grenzen unverändert lassen.
  - **Evidence:** 201f2cb23, 96d178942

- V9 2026-12-31
  - **Context:** Nightly 52966575977 auf 9f2fa249e, Playwright auf 96d178942
  - **Change:** Zusätzliche Ausfälle und zweite Limit-Variante gezielt prüfen.
  - **Why:** Frühe Zustandswechsel könnten auch andere Adapter betreffen.
  - **Hypothesis:** Der frühe Status erklärt die zweite Limit-Variante. Für die beiden Desktop-Timeouts fehlt noch ein lokaler Befund.
  - **Expected (before the test):** Limit ohne Option grün, übrige Fälle erste Messung auf diesem Stand.
  - **Result:** Limit ohne Option und Chatsteuerung bestanden. Beim Maximieren fängt die Session den Klick vor dem eingeklappten Dock ab.
  - **Decision:** Desktop-Dock wie in session-bedienung vor dem Klick per Maus öffnen.
  - **Evidence:** quellenchips.spec.ts:116, 13-status-and-inventory.css ab Zeile 308

- V10 2026-12-31
  - **Context:** 28ffd3182, Desktop, Tablet, Mobil
  - **Change:** Vor Größenprüfung und Klick am Desktop den Griff ansteuern.
  - **Why:** Ein eingezogenes Dock deaktiviert Zeigerereignisse der Kinder.
  - **Hypothesis:** Hover macht die Taste bedienbar.
  - **Expected (before the test):** Maximieren und Verkleinern bestehen in allen drei Projekten.
  - **Result:** Mobil und Tablet grün, Desktop erneut vom Session-Element blockiert.
  - **Decision:** Hover unmittelbar nach Navigation verwerfen.
  - **Evidence:** Playwright Klickprotokoll quellenchips.spec.ts:125

- V11 2026-12-31
  - **Context:** Desktop-Dock während der kurzen Testantwort
  - **Change:** Auf idle und den eingezogenen Griff warten, danach die Eingabe per Maus aktivieren.
  - **Why:** Ein Statuswechsel verändert die Höhe des Docks.
  - **Hypothesis:** Stabile Ausgangslage und Eingabefokus halten das Dock geöffnet.
  - **Expected (before the test):** Drei Desktop-Durchläufe ohne blockierten Klick.
  - **Result:** 3/3 in 8,1 Sekunden mit drei parallelen Desktop-Browsern.
  - **Decision:** Übernehmen. Größenprüfung und beide echten Klicks bleiben bestehen.
  - **Evidence:** e2e/specs/quellenchips.spec.ts:116

- V12 2026-12-31
  - **Context:** 8d3b7d6ce, Nightly 52966575977
  - **Change:** Die weiteren mobilen Fälle für Codex und Live-Antwort gezielt nach #2107 prüfen.
  - **Why:** Nur der neue Lauf nennt auch den Modellkatalog.
  - **Hypothesis:** Die Testadapter-Änderung wirkt auch beim Befehl, die Live-Anzeige ist zeitabhängig.
  - **Expected (before the test):** Beide Fälle bestehen lokal, andernfalls den ersten verlorenen Zustand ermitteln.
  - **Result:** Codex grün, ACP zeigt nur die fertige Antwort. Der erste Abschnitt wird direkt beim Erstellen gesendet.
  - **Decision:** Live-Zug erst aus dem geöffneten Chat senden.
  - **Evidence:** nachricht-aus-abschnitten.spec.ts:120 und acp-agent:196

- V13 2026-12-31
  - **Context:** ACP mobile, Playwright
  - **Change:** Leere Sitzung öffnen und STREAM aus dem Chat abschicken.
  - **Why:** Ein Stromereignis vor dem Öffnen ist keine Beobachtung des Live-Verlaufs.
  - **Hypothesis:** Mit geöffnetem Chat kommt der erste Abschnitt vor der fertigen Nachricht an.
  - **Expected (before the test):** 3/3 zeigen erst Live-Text und dann genau einen Journaleintrag.
  - **Result:** 0/3. Ohne Startauftrag bleibt die Sitzung bei „arbeitet“, die Taste heißt Vormerken.
  - **Decision:** Leere Sitzung verwerfen. Einen echten ersten Zug abschließen lassen.
  - **Evidence:** Playwright Zustandsbaum vor dem Klick

- V14 2026-12-31
  - **Context:** ACP mobile, Playwright
  - **Change:** Einen normalen Zug voranstellen, Zähler um dessen eine Antwort erhöhen.
  - **Why:** Nur nach einem abgeschlossenen Zug ist Senden möglich.
  - **Hypothesis:** Der zweite Zug wird bei aktiver Verbindung vollständig beobachtet.
  - **Expected (before the test):** 3/3 zeigen während des Streams eine gespeicherte Antwort und danach zwei.
  - **Result:** 3/3 in 13,4 Sekunden. Der erste Zug bleibt im Verlauf, der zweite fügt erst nach Abschluss einen Eintrag hinzu.
  - **Decision:** Übernehmen. Keine längeren Fristen und keine Änderung am Testadapter.
  - **Evidence:** e2e/specs/nachricht-aus-abschnitten.spec.ts:114

- V15 2027-01-01
  - **Context:** Entwürfe #2099, #2111, #2114 und main 075fd3ac9.
  - **Change:** Merge-Bäume vergleichen, Konflikte auf den betroffenen Zweigen lösen und gezielt prüfen.
  - **Why:** Zwischenzeitliche Änderungen an Stand, Index und Tutorial.
  - **Hypothesis:** Die fachlichen Änderungen sind unabhängig, gemeinsame Dokumente können kollidieren.
  - **Expected (before the test):** Nach Abgleich drei konfliktfreie Bäume, CI-Tests und Zugangstests grün.
  - **Result:** #2099 konfliktfrei, #2111 Index, #2114 Index, Stand und Bugliste kollidieren. #2111 check:context grün, node --test scheitert vor den Fällen.
  - **Decision:** Index neu generieren, vorgesehenen Testrunner verwenden.
  - **Evidence:** git merge-tree, scripts/ci-pipeline.test.mjs

- V16 2027-01-01
  - **Context:** Vitest, Git-Hooks und CI
  - **Change:** CI-Tests mit Vitest prüfen, zwei betroffene Zweige mit main zusammenführen.
  - **Why:** node --test lädt die Vitest-Tests nicht.
  - **Hypothesis:** Mit dem Runner des Projekts laufen die Fälle unverändert.
  - **Expected (before the test):** 53 CI-Fälle je Workflow-Zweig, 29 Zugangstests, keine Konflikte, verify grün.
  - **Result:** 53/53 je Workflow, 31/31 für Zugang und Tutorial, 5/5 Browser mobil und Desktop. Beide Push-Hooks grün. GitHub meldet alle drei konfliktfrei. Zwei verify laufen noch.
  - **Decision:** Entwürfe bis zur unabhängigen Prüfung beibehalten.
  - **Evidence:** 6635edfc1, 77eee8c33 und 1ff1d3182, zugaenge-eingabe.spec.ts

- V17 2027-01-01
  - **Context:** Gemeinsame Vorschau außerhalb des Arbeitsbaums und GitHub Actions
  - **Change:** Alle drei Diffs auf exportiertem main anwenden und die gemeinsame Testdatei prüfen.
  - **Why:** Beide Workflow-Änderungen ergänzen dieselbe Datei.
  - **Hypothesis:** Die Änderungen laufen auch zusammen und der Index bleibt reproduzierbar.
  - **Expected (before the test):** 54/54 CI-Tests, identischer generierter Index, drei erfolgreiche verify.
  - **Result:** Alle Diffs anwendbar, Index identisch. Workspace-Wächter stoppt vor Vitest wegen 28 Paketverweisen in den Originalbaum.
  - **Decision:** Eigene Paketinstallation im Export verwenden.
  - **Evidence:** Vitest globalSetup, INDEX.md unchanged

- V18 2027-01-01
  - **Context:** Gemeinsamer Export, isolierte npm-Workspaces
  - **Change:** npm ci offline mit Lockfile, GitHub-Status der drei Köpfe abgleichen.
  - **Why:** Nur den Code des gemeinsamen Standes prüfen.
  - **Hypothesis:** Lokale Workspace-Links lassen den Teststart zu.
  - **Expected (before the test):** 54/54 CI-Tests und drei grüne verify.
  - **Result:** 54/54 zusammen, alle drei verify erfolgreich. Keine unabhängigen Reviews.
  - **Decision:** Konfliktlösungen behalten. Entwürfe bis zur Kreuzprüfung offen lassen. Bei #2111 erst nach vollständig grünem Nightly übernehmen, bei #2114 Zertifikat auf dem Gerät separat prüfen.
  - **Evidence:** GitHub-Jobs 163983254735, 164471857726, 164472543879 und scripts/ci-pipeline.test.mjs

- V19 2027-01-01
  - **Context:** Persönliche Owner-Freigabe im Chat für die drei geprüften Köpfe.
  - **Change:** Entwürfe nacheinander über GitHub freigeben und Merge-Commits kontrollieren.
  - **Why:** Der Owner entscheidet für diese drei PRs selbst.
  - **Hypothesis:** Die geprüften Köpfe sind unverändert und der GitHub-Wächter führt die PRs zusammen.
  - **Expected (before the test):** Drei grüne verify, drei Merge-Commits auf main, keine offenen PRs dieser Gruppe.
  - **Result:** Alle drei Köpfe unverändert und grün. Drei Merge-Commits, Baum fe2bae44c5 wie vorher berechnet. Remote-Zweige entfernt. Neu hinzugekommen ist #2126.
  - **Decision:** Owner-Freigabe auf diese drei PRs begrenzen. Auslieferung und Geräteprüfung getrennt behandeln.
  - **Evidence:** b96858793, 113fe54b4, 3acb1185a, git merge-base --is-ancestor und git ls-remote.

- V20 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, Playwright Chromium, main efe04a2dc, Nightly 53143065305 (1695 Tests, 1 Fehler, zweimal auch im Retry)
  - **Change:** `herausloesen.spec.ts:126` am Desktop ohne Retry dreimal lokal wiederholen; vorher die zwei Stellen benannt, die die gesetzte Position löschen können (`writeTailScroll` mit 0 aus `onScroll`, `setToken` beim Tokenwechsel).
  - **Why:** Der Nightly ist seit 53046403605 nur noch wegen dieses Falls rot (`getItem` → null statt „360").
  - **Hypothesis:** Das Fenster löscht die Position selbst, bevor der Test sie liest: `onScroll` schreibt 0, weil die Änderungsfläche beim ersten Scroll-Ereignis noch kurz ist (am Grund → `stickRef` wahr). Der Init-Script-Lauf ist nicht die Ursache.
  - **Expected (before the test):** unbekannt, erste Messung — lokal entweder 0/3 (ursächlich im Code, an einer der zwei Stellen sichtbar) oder 3/3 (lastabhängig, nur im Nightly reproduzierbar).
  - **Result:** 0/3 lokal, deterministisch. Die alte Fassung des Falls war nur rot, weil die Kachel zufällig auf Position 57 stand. Speicher-Protokoll mit Wegwerf-Spec: Das Init-Script läuft im Fenster und setzt die Position, im Fenster löscht sie niemand. Das Hauptfenster löscht: Beim Herauslösen tauscht die Kachel die Ansicht gegen den Platzhalter (Inhalt 1122 → 132 px), die Fläche klemmt von 57 auf 0, `onScroll` schreibt 0 und `writeTailScroll` entfernt den Schlüssel. Die Hypothese lag beim Auslöser daneben (Kachel, nicht Fenster), im Mechanismus richtig. Neue Fassung des Falls mit Mausrad in der Kachel: rot an der richtigen Stelle (Erwartet „357“, gelesen `null`), 0/3. Ein programmatisch gesetztes `scrollTop` zählt nicht (ohne Nutzereingabe bleibt `stickRef` wahr). Mit Fix 3/3 grün in 21,4 s; Nachbarn (herausloesen, session-scroll, windows, chat-fenster, chat-aeltere-laden) 48 bestanden, 5 sichtbar übersprungen.
  - **Decision:** Übernehmen. Die herausgelöste Kachel schreibt keine Position mehr (BUG-0526). Der Fall liest jetzt mit dem Mausrad in der Kachel, statt die Position ins Fenster zu schreiben.
  - **Evidence:** BUG-0526, [#2130](https://github.com/securesight-ai/AncientVoid/issues/2130), e2e/specs/herausloesen.spec.ts:126–180, apps/pwa/src/features/session/presentation/SessionScrollArea.tsx:61, Nightly 53143065305

- V21 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, main dff45e0f5, 22 Epics unter `epics/active/`, Nutzerfrage „welche offenen Epics lassen sich sinnvoll schließen“
  - **Change:** Statuszeile und offene Checkboxen aller 22 Epics herausgehoben; Kandidaten mit „Code steht/fertig“ gegen ihre DoD gelesen (P91, P74, P90, P109, P117); für P91 die 29 benannten Testdateien mit Vitest und die zwei E2E-Specs ohne Retry gefahren; Nightly-Artefakte von #2111 geprüft.
  - **Why:** Epic-Stand und tatsächlicher Rest sollen zusammenpassen; der Nutzer will einen sauberen Stand.
  - **Hypothesis:** Mehrere Epics sind nur noch wegen Menschen-Abnahmen offen und ließen sich nach der Schlussregel (Code und automatisierte Tests fertig, Rest nach P000) schließen.
  - **Expected (before the test):** unbekannt, erste Zählung je Epic.
  - **Result:** Die Hypothese traf kaum zu. Schließbar sind zwei: P91 (DoD §7 erlaubt den Abschluss mit ausdrücklich vertagtem T91.8; 29 Dateien 335 Tests grün, E2E 14 bestanden, 1 bestimmungsgemäß übersprungen; Retro gefunden: Sperrliste der pstack-Playbooks nur im Prompt, AC-P91-18 🟡) und P109 (T109.7 ist mit #2111 gemergt, aber kein Nightly hat seitdem `echoes-demo` geladen, weil Shard 1 am Herauslösen-Fall rot war). P74 hängt an HiveMind-Seite und ADR-Review, P84/P87/P90/P117 an Budget, Hub-Neustart oder P102; der Rest hat echte Agenten-Reste oder ist nicht begonnen. Acht Kandidaten wurden nur an Status und offenen Punkten gelesen, nicht gegen Tests geprüft.
  - **Decision:** P91 abschließen mit Vertagung von T91.8 nach P000 (T000.93). P109 erst nach dem ersten grünen Lauf mit Artefakt. Die übrigen bleiben offen, mit Grund im Bericht.
  - **Evidence:** epics/done/EPIC-P91-dark-factory-loops-pstack-entire-trails.md (Retro 1.1.2027), epics/EPIC-000-testsuite-fuer-menschen.md T000.93, GitHub-Artefakte der Läufe 53046403605 und 53143065305

- V22 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, Nightly 53158410011 auf `dff45e0f5` (per Hand auf `ci/full-suite`), Playwright Chromium, Projekte `mobile` und `desktop`
  - **Change:** (1) `herausloesen.spec.ts`: Kachelfolge 600 px, Ruhe durch vier gleiche Lesungen, Fenster-Prüfung „näher an der Stelle der Kachel als an Anfang oder Ende" statt exakter Gleichheit. (2) `session-bedienung.spec.ts`: vor dem Öffnen des Docks auf „Zug fertig" warten und Öffnen mit Klick wiederholen.
  - **Why:** Shard 1 ist grün (Fix BUG-0526 hält, `echoes-demo` erstmals geladen), Shard 4 rot: `herausloesen` im Projekt `desktop` (Erwartet 300, gelesen 368) und `session-bedienung` „Chatsteuerung am unteren Rand" (Zeiger 45 s von `.session-live` abgefangen).
  - **Hypothesis:** Herauslösen: Das Fenster stellt exakt wieder her; nachladender Inhalt verschiebt die Fläche um 69 px (Scroll-Anker) und das Fenster speichert die neue Position — die exakte Gleichheit war zeitabhängig. Session-bedienung: Der Statuswechsel der laufenden Session (working → idle) ändert nach dem Hover die Dock-Höhe, das Dock klappt ein und die Session-Fläche fängt den Klick ab.
  - **Expected (before the test):** Herauslösen in `mobile` und `desktop` je 3/3 grün; ohne den Produktfix bleibt der Fall rot, weil das Fenster bei 0 startet. Session-bedienung am Desktop in 6 Läufen grün; der rote Fall ist lokal noch nicht reproduziert (unbekannt, erste Messung unter Last mit vier Parallelen).
  - **Result:** Herauslösen: Zeitreihe bestätigt die Hypothese in beiden Projekten (`desktop` 600 → 669, Schlüssel ab t+247 ms 669; `mobile` 657 → 726); die alte Fassung war auch lokal nur durch die Lesereihenfolge grün. Neue Prüfung mit Produktfix 6/6, ohne Produktfix 2/2 rot. Session-bedienung: Mechanismus gemessen — das Dock ist `position: sticky`; mit dem Zugende verschiebt es sich (Unterkante 553 → 532), `:hover` fällt weg, die Einzieh-Regel greift (22 px, `overflow: clip`), das Feld bleibt von `.session-live` verdeckt. Getreue Kopien mit längerem Zug: ohne Last 8/8 grün (der Klick landet vor dem Ereignis), unter CPU-Last 2 von 15 rot mit der Signatur des Nightly. Die Erwartung „auf Zugende warten genügt" wurde widerlegt: unter Last damit 3 von 15 rot, weil die Seite auch nach dem Zug noch Ereignisse verarbeitet. Mit Wiederholung von Öffnen und Klick 15 von 15 grün unter Last, die ganze Datei in allen Projekten 8/8.
  - **Decision:** Beide Spec-Änderungen übernehmen. Das Verhalten des Docks ist ein Produktbefund, kein Testfehler: als BUG-0527 festgehalten, ohne Fix in diesem PR (Designfrage Öffnen-Halten).
  - **Evidence:** e2e/specs/herausloesen.spec.ts:126–195, e2e/specs/session-bedienung.spec.ts:14–38, Zeitreihen der Wegwerf-Specs, Call-Log von Lauf 53158410011, bugs/bug-0527-dock-klappt-unter-ruhendem-zeiger-ein.md

- V23 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, `main` ab `b3c1b9b37`, EPIC-P109, Nightly-Läufe seit #2111 (53046403605, 53143065305, 53158410011)
  - **Change:** P109 gegen DoD und fünf ACs prüfen (Demo-Unit-Tests, `demo-inventory` und `demo-build` ohne Retry), Artefakte der Nightly-Läufe lesen, Akte mit Retro nach `done/` ziehen, P000 T000.94 anlegen.
  - **Why:** Neben P91 das einzige Epic, dessen offener Punkt (T109.7) bereits gemergt ist.
  - **Hypothesis:** T109.7 lässt sich abhaken, sobald ein Nightly das Artefakt `echoes-demo` geladen hat.
  - **Expected (before the test):** unbekannt, erste Zählung — seit #2111 noch kein Lauf mit Artefakt, weil Shard 1 am Herauslösen-Fall rot war.
  - **Result:** Bestätigt. Kein Lauf zwischen #2111 und dem Fix hatte `echoes-demo`: Der Schritt „Demo für Echoes sichern“ folgt erst nach grünem Shard. Lauf 53158410011 ist der erste mit Artefakt (4 167 585 Bytes), Shard 1 grün, insgesamt rot (zwei E2E-Fälle in Shard 4, V22). Nachweise des Epics: Demo-Unit-Tests 4 Dateien 28 Tests, E2E 39 bestanden. Retro: 4 🟢, 1 🟡 — AC-P109-2 ist nur auf Funktionsebene belegt, der Abbruch von `demo-record` vor dem Schreiben hat keinen Test (BUG-0528). Premortem PM109-3 (Drift) und PM109-5 (Konflikt mit dem core-Umzug) traten ein und wurden gefangen.
  - **Decision:** P109 abschließen. Übernahme aus einem insgesamt grünen Lauf, Einbettung in Echoes und Handy-Sichtung nach P000 (T000.94).
  - **Evidence:** epics/done/EPIC-P109-demo-build-fuer-die-produktreise.md (Retro 1.1.2027), GitHub-Artefakte der drei Läufe, bugs/bug-0528-demo-record-abbruch-ohne-test.md

- V24 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, Nightly 53167146981 auf `18c543e80` (Handlauf auf `ci/full-suite`, weil die planvollen Läufe Stunden später kommen: 04:37 → 13:10, 16:37 → 22:10 am Vortag)
  - **Change:** keine; Prüfung des ersten Laufs nach #2131 (BUG-0526) und #2135 (beide Specs).
  - **Why:** Nachweis, dass der Nightly wieder grün ist und #2002 sich schließt.
  - **Hypothesis:** Mit den beiden berichtigten Specs ist der Lauf grün.
  - **Expected (before the test):** 0 Fehler in vier Shard-Berichten (1699 Tests), Artefakt `echoes-demo`, #2002 schließt automatisch.
  - **Result:** Bestätigt. „E2E-Aggregation: 4/4 Shard-Berichte, 1699 Tests, 0 Failures, 103 Skips → GRÜN“, alle Jobs grün, Artefakt `echoes-demo` 4 167 585 Bytes, #2002 am 1.1.2027 um 17:19:16 UTC automatisch geschlossen — der erste grüne Gesamtlauf seit Eröffnung des Tickets am 29.12.2026. Der Tracker-Audit lief danach: Klasse a und c ohne Fund, #566 (P91) automatisch geschlossen.
  - **Decision:** P0085 auf gelöst. Offen bleibt die Tracker-Drift in #587 (53 Funde Bestand, keiner aus dieser Runde) als eigener Block. Lehren fürs Testen notiert, nicht in einen Skill geschrieben (Skill-Pflege läuft über `skills:curate`): eine geänderte Spec in allen Projekten fahren, nicht nur in einem; nach dem Wiederherstellen einer Scrollposition keine exakte Pixel-Gleichheit prüfen; Hover und Klick am eingezogenen Dock wiederholen.
  - **Evidence:** https://github.com/securesight-ai/AncientVoid/actions/runs/53167146981, https://github.com/securesight-ai/AncientVoid/issues/2002
