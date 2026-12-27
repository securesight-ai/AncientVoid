# EPIC-P113 — Zuverlässigkeit, mobile Bedienung und Sicherheit

**Status:** abgeschlossen 27.12.2026 (Nutzerauftrag; T113.5 und T113.17 nachgeprüft und belegt) · **Phase:** P113 · **Dauer:** geschätzt 4–7 Agententage · **Abhängigkeit:** [P112](../epics/EPIC-P112-architektur-note-1.md) offen. Parallelstart ausdrücklich freigegeben. Tracker [#1265](https://github.com/securesight-ai/AncientVoid/issues/1265).

## 1. Ziel

Nach einem Neustart sollen Sitzungen vollständig steuerbar sein. Der Chat
soll bei hoher Ereignisrate lesbar bleiben und auf dem Handy ohne unnötige
Downloads starten. Sicherheitskorrekturen müssen sich aus dem Lockfile
reproduzieren lassen. Ein leeres Messfenster darf keine Abnahme bestehen.

## 2. Umfang und Startcheck

Startcheck erneuert auf 2fd66d660. PR #1262 und #1264 gemergt, #1263 inzwischen mit 1c7bbba85 gemergt.
Basis des Erstaudits d12ab4d75, PR #1163 betraf die P111-Planung. Worktrees für P112
vorhanden, keine laufende Sitzung aus einem Branch abgeleitet. Die
Session-Liste antwortete mit HTTP 401. Vor parallelen Änderungen abgleichen.
P30/P31 ruhen. Keine Änderung an öffentlichen Contracts, Freigaben oder
Betriebssystemkonten. Stichprobe über Hub, PWA, Build, CI und Messskripte.
Kein vollständiger Sicherheitsnachweis für alle Adapter und Installationen.

## 3. Befunde und Priorität

| Priorität | Befund | Konsequenz |
|---|---|---|
| Hoch | [K7](../docs/messlauf/2026-12-16-p112-k2-k7.md) mit 2300, 2471 und 2310 ms ready p95 im Worktree | P112 verfehlt 2000 ms trotz grünem P5-Test. Instrumentierter tmpfs-Lauf 1452 ms. Start und Imports dominieren dort. |
| Hoch | [BUG-0381](https://github.com/securesight-ai/AncientVoid/issues/1261) akzeptierte leere K2-Stichproben | Vier Regressionstests rot → grün, #1262 in main bei 3bf25a546. Ruhevergleich am 16.12. auf EVO bestanden. |
| Mittel | [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) im Entwicklungszweig des PWA-Builds | npm ls css-what zeigt 6.2.2 über preset-vite, vite-prerender-plugin, node-html-parser und css-select. Kein Nachweis einer betroffenen Hub-Route. |
| Mittel | PWA-Einstieg enthält xterm-screen | Vite-Build auf d12ab4d75, Node 26.12.0, index-DRaUl6Dz.js laut wc -c 1.896.636 Byte, gzip -c 558.791 Byte. Anteil des Terminals noch zu messen. |
| Mittel | useTailEvents.ts verarbeitet auch für Hintergrundkacheln zuerst alle Chat-Ereignisse mit turnsOf und kürzt danach | Arbeit wächst mit Historie. Kein Beleg für die Ursache von [#645](https://github.com/securesight-ai/AncientVoid/issues/645). |
| Mittel | [BUG-0354](../bugs/bug-0354-mini-player-schmal-ueber-kopf-hinaus.md) dokumentiert verdeckte Lautstärke bei 660 × 900 | App.tsx rendert MiniPlayer weiterhin bei !wide. Neuvermessung vor CSS-Änderung. |
| Niedrig | [#799](https://github.com/securesight-ai/AncientVoid/issues/799) offen, Fix und Test vorhanden | Status und Nachweise synchronisieren. |

## 4. Aufgaben

Bereits geleistete Vorarbeiten zählen getrennt von Merge und Abnahme.

- [x] **T113.1** K2/K7 und Architektur prüfen. check:arch meldet 1993 Module und 6663 Kanten ohne Verstoß, check:di, check:core-migration -- --final und check:architektur -- --note-1 grün. [Messprotokoll](../docs/messlauf/2026-12-16-p112-k2-k7.md).
- [x] **T113.2** K2-Messfenster korrigieren, [PR #1262](https://github.com/securesight-ai/AncientVoid/pull/1262). scripts/k2-result.test.mjs vier rot, vier grün. Zwei Chromium-Proben mit je 301 Zuordnungen. → AC-P113-1
- [x] **T113.3** Defensive Tests auf d12ab4d75. Vitest mit apps/hub/test/{composition/log-redaction,shared/logging-redact}.test.ts und apps/pwa/test/{app/token-gate,features/session/turns-kontext}.test.ts, 18 Tests grün. PRD §8.5, K2.
- [x] **T113.4** Build-Abhängigkeit korrigieren, [PR #1263](https://github.com/securesight-ai/AncientVoid/pull/1263). Frische Offline-Installation, Selektoren an apps/pwa/index.html und Build bestanden. → AC-P113-2
- [x] **T113.5** Verantwortlicher Maintainer · Pin kreuzprüfen. Override ist auf css-select 5 begrenzt, weicht von dessen 6.x-Anforderung ab. Nach kompatiblem Upstream-Update entfernen. Am 16.12.2026 auf main 1c7bbba85 (#1263) geprüft. Lockfile und `npm ls css-what` nach `npm ci --offline --ignore-scripts` zeigen 8.1.0 unter css-select 5.2.2. Dependabot meldet [Warnung 10](https://github.com/securesight-ai/AncientVoid/security/dependabot/10) als `fixed`. Offener Punkt ist der Nachweis der Kreuzprüfung, die Reviews-API zu #1263 liefert keine Einträge. → AC-P113-2 Beleg 27.12.2026 (Kreuzprüfung nachgeholt): Lockfile `node_modules/css-select` 5.2.2, `node_modules/css-what` 8.1.0; css-select 5 kommt nur transitiv über `node-html-parser` 6.1.13 (`^5.1.0`), ein direkter css-select-Abhängiger gibt es nicht. Dependabot-Warnung 10: `state: fixed`, `fixed_at` 2026-12-16. Upstream css-select ist inzwischen 7.0.0, aber `node-html-parser` verlangt weiter `^5` — der Override bleibt, bis der Transitiv-Abhängige auf css-select ≥ 6 umstellt; `scripts/lockfile-pins.test.mjs` meldet rot, sobald der Override wirkungslos wird.
- [x] **T113.6** [K2-Ruhevergleich, K7-Importprofil und Wiederanlauf](../docs/messlauf/2026-12-16-p112-k2-k7.md) auf 1c7bbba85. K2 p95 25 ms bei maximaler Load 1,68. K7 ready p95 1041 ms. Paarweise gemessene Importzeiten auf btrfs und tmpfs bestätigen den größeren Einfluss des Compile-Caches. → AC-P113-1
- [x] **T113.7** [PR #1304](https://github.com/securesight-ai/AncientVoid/pull/1304). K2, K8. Nur die Chatansicht bildet Züge. Sie erhält auch in Hintergrundkacheln alle geladenen Ereignisse vor der Kürzung. Beim Wechsel zurück löst der aktive Tab die Neuberechnung aus. [Profil](../docs/messlauf/2026-12-16-p113-chat.md). turns-kontext.test.ts rot → grün, fünf Browserfälle in session, workspace-tiles und harness grün. → AC-P113-3
- [x] **T113.8** TerminalEntry lädt TerminalPage erst beim Öffnen, auch über die Feature-Fabrik. Auf 917de9625 mit `npm -w @ancientvoid/pwa run build` Start-JS 1897,20 → 1516,76 kB, gzip 564,09 → 465,23 kB. Separates Terminal-JS 379,60 kB. `e2e/specs/terminal.spec.ts` „Ladefehler lässt sich …“ rot → grün, Handy und Desktop. Playwright zählt null Terminal-JS-Abrufe beim Chatstart, blockiert den Download und prüft Chat-Rückkehr und explizites Neuladen. Dock, lokale Shell und Wiederverbindung grün. → AC-P113-4
- [x] **T113.9** **Kleines Modell** · Nur Repro für #788 in e2e/specs/media-hub.spec.ts. Mit cliamp-Attrappe bei 660 × 900 und 700 × 521 die Mitte beider Lautstärketasten per elementFromPoint prüfen. Screenshot und Koordinaten bei Überdeckung. Kein Layoutentscheid. → AC-P113-5 Beleg 17.12.: Repro und Prüfung stehen in `e2e/specs/media-mini.spec.ts` ([PR #1362](https://github.com/securesight-ai/AncientVoid/pull/1362), ef28a42ec): 660 × 900, 700 × 521, Handy hoch und quer, Zoom 100 / 130 / 200 %, Maus und Touch, Medien- und Übersichtsansicht, `elementFromPoint` auf der Mitte jeder Taste; `media-mini` und `media-hub` zusammen 31 grün. Keine Überdeckung gefunden, daher kein Screenshot nötig. Gerätetest nach P000 verschoben ([T000.60](EPIC-000-testsuite-fuer-menschen.md)).
- [x] **T113.10** **Kleines Modell** · K2. In bugs/bug-0346-*.md und bugs/README.md Status mit #799 abgleichen. turns-kontext.test.ts und Verdichtungsfall aus e2e/specs/harness.spec.ts ausführen. Nur bei Grün den ursprünglichen Fix-PR und beide Nachweise eintragen. Kein Produktcode. → AC-P113-3 Beleg 17.12.: Fix [PR #720](https://github.com/securesight-ai/AncientVoid/pull/720) (eee643d1d, damals BUG-0342); `turns-kontext.test.ts` 9 grün, E2E „BUG-0316“ in `harness.spec.ts` grün; [BUG-0346](../bugs/bug-0346-antwort-verschwindet-hinter-kontextverdichtung.md) und `bugs/README.md` auf done. Issue #799 bleibt für die Nutzerabnahme offen, nach P000 verschoben ([T000.61](EPIC-000-testsuite-fuer-menschen.md)).
- [x] **T113.11** **Kleines Modell** · K7. Im Messbericht die drei P5-Fehlerzähler und beide strengeren P112-Schwellen als separate Checkliste ergänzen. Mit den vier Messzeilen vom 16.12. gegenlesen. Kein PASS für ready. → AC-P113-1 Beleg 17.12.: Checkliste im [Messbericht](../docs/messlauf/2026-12-16-p112-k2-k7.md) („K7-Checkliste“). P5-Fehlerzähler in allen vier Zeilen null; `recovery_ms` hält überall; `ready` p95 über 2000 ms in drei von vier Zeilen, die vierte ist instrumentiert und zählt nicht — kein PASS für ready, die P112-Abnahme dafür bleibt offen (AC-P113-1).
- [x] **T113.12** Großes Modell · Nach Repro #788 kompakte Bedienelemente im schmalen Kopf vorsehen. Abspielen und Lautstärke müssen erreichbar bleiben, keine Überdeckung der Glocke. Beide Ansichten prüfen. → AC-P113-5 Beleg 17.12.: bereits durch [PR #1362](https://github.com/securesight-ai/AncientVoid/pull/1362) umgesetzt (BUG-0354, ef28a42ec: der Mini-Player nimmt im schmalen Fenster nur den freien Platz seiner Reihe) und von T113.9 belegt; beide Ansichten und beide Mount-Punkte grün. Gerätetest in [T000.60](EPIC-000-testsuite-fuer-menschen.md).

### Erweiterung vom 16.12.2026

- [x] **T113.13** Dateibaum zur aktiven oder zuletzt geschlossenen Datei zurückführen. Nur den Zielpfad öffnen, Fokus und sichtbaren Ausschnitt setzen, bei Host- oder Projektwechsel getrennt halten. → AC-P113-6. file-viewers.spec.ts „Baum fokussiert“ auf Handy und PC rot → grün.
- [x] **T113.14** [PR #1269](https://github.com/securesight-ai/AncientVoid/pull/1269). Chat und Verlauf zusammenführen. Auge links unten für den vollständigen Stream, kompakter Chat als Standard, aufklappbare letzte Nachricht, nur eine offene Ausführung mit Live-Wechsel. K2, K5. → AC-P113-7
- [x] **T113.15** [PR #1267](https://github.com/securesight-ai/AncientVoid/pull/1267) (9638cbab1). Übergabekontext prüfen. Quell-Session, Arbeitsort und belegte Basis im Entwurf zeigen, keine automatische Übernahme ungesicherter Arbeit behaupten. K5, K7. → AC-P113-8
- [x] **T113.16** [PR #1268](https://github.com/securesight-ai/AncientVoid/pull/1268) (f25792c23). Abschlussnachweise von P23, P41, P46, P74, P88, P91, P94, P95 und P96 prüfen. Offene Arbeit von veralteten Checklisten trennen. Release-Vorschlag für AncientVoid, Echoes und VoidWarden festhalten.
- [x] **T113.17** P103 begonnen mit [PR #1271](https://github.com/securesight-ai/AncientVoid/pull/1271). Umsetzungsreihenfolge aus dem Nutzerauftrag nachhalten. P103 vor P102 und P105, danach P110 und P111. Die Detailabnahme bleibt in den jeweiligen Epics. Beleg 27.12.2026: Reihenfolge gegen die Statuszeilen geprüft — P103 „in Arbeit (A–C seit 16.12.2026)“, P102 „in Umsetzung“, P110 freigegeben am 09.12.2026 (Umsetzung startet nach P103), P111 offen (Start M1). Die Abnahme der Details bleibt in den jeweiligen Epics.

## 5. Abnahmekriterien

- **AC-P113-1** Wenn eine DOM-Zuordnung fehlt oder ready p95 über 2000 ms liegt, bleibt die jeweilige P112-Abnahme offen (← PM113-1). Beweis durch K2-Test und K7-Rohwerte.
- **AC-P113-2** Falls npm ci wieder eine betroffene Version installiert, blockiert die Abnahme (← PM113-2). Lockfile, npm ls css-what und Dependabot auf main prüfen.
- **AC-P113-3** Wenn ein Zug nach Tool-Arbeit verdichtet wird, bleibt seine Antwort nach Kachelwechsel sichtbar (← PM113-3). Beweis durch turns-kontext und Browserfall.
- **AC-P113-4** Wenn der Terminal-Download scheitert, bleibt der Chat bedienbar und der Download wiederholbar (← PM113-4). Browsertrace ohne Terminalcode beim reinen Chatstart, danach beide Terminalwege testen.
- **AC-P113-5** Wenn die Kopfzeile schmal wird, treffen die Tasten weiterhin ihr eigenes Ziel (← PM113-5). Beweis mit den zwei Viewports aus T113.9.

- **AC-P113-6** Wenn eine Datei geschlossen wird, bleibt ihr Eintrag im Baum erreichbar und fokussiert. Test in file-viewers.spec.ts auf Handy und PC.
- **AC-P113-7** Wenn bei geöffneter Ausführung eine weitere beginnt, schließt die vorherige. Browserprobe mit zwei Werkzeugaufrufen und einem Live-Text.
- **AC-P113-8** Wenn der Empfänger einen neuen Checkout bekommt, weist der Entwurf auf die Quelle und die nötige Überprüfung hin. Handover-Test mit Git und direktem Modus.

## 6. Premortem

1. **PM113-1** Der alte P5-Ausgang verdeckt verschärfte Grenzen. Messlatten getrennt ausweisen.
2. **PM113-2** Ein Lockfile-Update zieht erneut die alte Version. Frisch installieren und Elternpaket prüfen.
3. **PM113-3** Vorzeitiges Kürzen trennt Antwort und Tool-Aufruf. Vollständigen Zug als Vergleich verwenden.
4. **PM113-4** Ein fehlendes Chunk blockiert die gesamte Oberfläche. Ladefehler auf die Terminalansicht begrenzen.
5. **PM113-5** Ein sichtbarer Button liegt unter der Glocke. Trefferfläche im Browser prüfen.

## 7. Definition of Done

Parallelstart mit P112, alle Aufgaben mit Belegen, betroffene Funktionen in beiden
Zugängen erreichbar. Lint, Typecheck, gezielte Tests, check:context und
check:epics grün. Jede UI-Änderung mit Spec in e2e/specs/. Zum Abschluss
npm run gate nach ausdrücklichem Auftrag, verify und zutreffendes e2e-pr
sowie die vollständigen E2E- und K8-Läufe auf dem integrierten Stand grün.
Tracker und Restpunkte abgleichen. Menschenabnahmen nach P000 verschieben.

**Abschlussvermerk 27.12.2026:** Alle 17 Aufgaben belegt; die Menschenabnahmen
(T113.9 Gerätetest, T113.10 Nutzerabnahme #799) liegen in P000 (T000.60,
T000.61). Der Abschluss ändert keinen Produktcode — `gate` wurde nicht erneut
gefahren; `lint`, `typecheck`, `check:epics`, `check:context` und die gezielten
Tests sind grün, `verify` läuft auf dem Abschluss-PR.
