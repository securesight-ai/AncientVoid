# EPIC-P113 — Zuverlässigkeit, mobile Bedienung und Sicherheit

**Status:** in Umsetzung, freigegeben am 16.12.2026 · **Phase:** P113 · **Dauer:** geschätzt 4–7 Agententage · **Abhängigkeit:** [P112](../epics/EPIC-P112-architektur-note-1.md) offen. Parallelstart ausdrücklich freigegeben. Tracker [#1265](https://github.com/securesight-ai/AncientVoid/issues/1265).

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

### Repo-Audit 16.12.2026 — Befunde

Gelesen in vier Schnitten: Hub-Sitzungslebenszyklus; EventStore, Streaming,
SQLite und Composition; PWA-Sitzung und -Laufzeit sowie die übrigen Features,
CSS und Bündel; Adapter, Worker, Vermittler, hubctl und CI. Nachgemessen in
Verifikationsreihen mit Wegwerf-Tests. Nicht gelesen wurden unter anderem die
Präsentationsdateien von rund 25 Einstellungs-, Vault- und
Statistik-Komponenten, der größte Teil der Adapter-`index.ts`-Dateien und das
Lockfile außerhalb der `css-what`-Kette — dort liefen nur Mustersuchen.

| Befund | Akte | Behoben in |
|---|---|---|
| Archiv einer laufenden Direkt-Session gibt die Checkout-Lease frei | BUG-0390 | #1319 |
| Prompt auf archivierter Session startet sie unsichtbar | BUG-0391 | #1333 |
| Gleichzeitige Stops schreiben dreifach `session.stopped` | BUG-0392 | #1318 |
| Nightly `prepare` scheitert an nachziehendem `main` | BUG-0393 | #1326 |
| Claude-CLI: `result`-Zeile ohne Newline wird nie geparst | BUG-0394 | #1328 |
| Prozess-Runner dekodiert je Chunk statt je Stream | BUG-0395 | #1317 |
| `ProcessRunner.kill` ohne SIGKILL-Eskalation und Warten | BUG-0396 | #1334 |
| fsync-Fehler im EventStore still verschluckt | BUG-0397 | #1345 |
| Shutdown-Schritt `sessions` ohne Frist, zweites Signal startet zweiten Stopp | BUG-0398 | #1347 |
| Arbeits-Diff startet 2N+3 Git-Prozesse | BUG-0399 | #1356 |
| `reapOrphans`-Fehler erscheint als `reaped: 0` | BUG-0400 | #1349 |
| `void tick()` im Main-Sync ohne `catch` | BUG-0401 | #1348 |
| Token im Klartext im Request-Log über kodierten Query-Schlüssel | BUG-0402 | #1339 |
| `safeHref` macht `[x](\u0001javascript:…)` zum Anker | BUG-0403 | #1354 |
| Tail-Lücke nach erschöpften Resyncs ohne Hinweis | BUG-0404 | #1357 |
| Gerätespeicher wächst je Sitzung | BUG-0405 | #1355 |
| Aktivitätsregister-Test liest das Journal nach dem Status | BUG-0406 | #1341 |
| Archiv während `starting`: der Start läuft trotzdem weiter | BUG-0407 | #1346 |
| Reparatur und Wiederaufnahme holen archivierte Sessions zurück | BUG-0408 | #1351 |

Widerlegt oder ohne Produktbefund:

- „Ein Kontingentabbruch archiviert, versteckt oder löscht die Sitzung“ — nein,
  siehe T113.20.
- „Ein zweiter Deep-Link springt nicht“ — nein; der `hashchange`-Lauscher
  hat eine eigene, richtige Regex. Bleibender Codefehler ohne Wirkung: T113.24.
- Jedes Scroll-Ereignis schreibt `localStorage` (etwa 5 µs je Schreiben in
  Chromium), und der Sekundentakt rechnet die Ableitungen neu (0,3 bis 0,5 ms
  bei 500 Ereignissen): Mechanismus bestätigt, kein messbares Problem — keine
  Optimierung ohne Messgrundlage.
- K8 auf dem Entwicklungsschreibtisch bei Load 14,7: 174 bis 219 Ereignisse/s
  statt mindestens 500. Lastabhängig, kein Ruhewert
  ([Abschlussprüfung P112](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md)).
- Kein `uncaughtException`- oder `unhandledRejection`-Handler im Hub: Die
  unbehandelte Ablehnung beendet den Prozess absichtlich (Fail loud). Der
  Einzelfall BUG-0401 ist behoben; ein Prozess-Handler wäre eine
  Entwurfsentscheidung, kein Defekt.

## 4. Aufgaben

Bereits geleistete Vorarbeiten zählen getrennt von Merge und Abnahme.

- [x] **T113.1** K2/K7 und Architektur prüfen. check:arch meldet 1993 Module und 6663 Kanten ohne Verstoß, check:di, check:core-migration -- --final und check:architektur -- --note-1 grün. [Messprotokoll](../docs/messlauf/2026-12-16-p112-k2-k7.md).
- [x] **T113.2** K2-Messfenster korrigieren, [PR #1262](https://github.com/securesight-ai/AncientVoid/pull/1262). scripts/k2-result.test.mjs vier rot, vier grün. Zwei Chromium-Proben mit je 301 Zuordnungen. → AC-P113-1
- [x] **T113.3** Defensive Tests auf d12ab4d75. Vitest mit apps/hub/test/{composition/log-redaction,shared/logging-redact}.test.ts und apps/pwa/test/{app/token-gate,features/session/turns-kontext}.test.ts, 18 Tests grün. PRD §8.5, K2.
- [x] **T113.4** Build-Abhängigkeit korrigieren, [PR #1263](https://github.com/securesight-ai/AncientVoid/pull/1263). Frische Offline-Installation, Selektoren an apps/pwa/index.html und Build bestanden. → AC-P113-2
- [ ] **T113.5** Verantwortlicher Maintainer · Pin kreuzprüfen. Override ist auf css-select 5 begrenzt, weicht von dessen 6.x-Anforderung ab. Nach kompatiblem Upstream-Update entfernen. Am 16.12.2026 auf main 1c7bbba85 (#1263) geprüft. Lockfile und `npm ls css-what` nach `npm ci --offline --ignore-scripts` zeigen 8.1.0 unter css-select 5.2.2. Dependabot meldet [Warnung 10](https://github.com/securesight-ai/AncientVoid/security/dependabot/10) als `fixed`. Offener Punkt ist der Nachweis der Kreuzprüfung, die Reviews-API zu #1263 liefert keine Einträge. → AC-P113-2
  Stand 16.12.2026, 20:00 UTC: [#1307](https://github.com/securesight-ai/AncientVoid/pull/1307) bewacht Pin und Override (`scripts/lockfile-pins.test.mjs`, läuft in `verify` mit der schnellen Suite); die Dependabot-Warnungen 8, 9 und 10 stehen auf `fixed`. Kein Agent erteilt die Kreuzprüfung: Abhängigkeits-Pins brauchen die zweite Maintainer-Stimme (AGENTS.md). Wegfall des Overrides: verlangt `css-select` künftig eine Range mit `css-what` 8, schlägt der Wächter an — dann den Override in `package.json` streichen, `npm install` das Lockfile neu schreiben lassen und den Wächter mit anpassen.
- [x] **T113.6** [K2-Ruhevergleich, K7-Importprofil und Wiederanlauf](../docs/messlauf/2026-12-16-p112-k2-k7.md) auf 1c7bbba85. K2 p95 25 ms bei maximaler Load 1,68. K7 ready p95 1041 ms. Paarweise gemessene Importzeiten auf btrfs und tmpfs bestätigen den größeren Einfluss des Compile-Caches. → AC-P113-1
- [x] **T113.7** [PR #1304](https://github.com/securesight-ai/AncientVoid/pull/1304). K2, K8. Nur die Chatansicht bildet Züge. Sie erhält auch in Hintergrundkacheln alle geladenen Ereignisse vor der Kürzung. Beim Wechsel zurück löst der aktive Tab die Neuberechnung aus. [Profil](../docs/messlauf/2026-12-16-p113-chat.md). turns-kontext.test.ts rot → grün, fünf Browserfälle in session, workspace-tiles und harness grün. → AC-P113-3
- [x] **T113.8** TerminalEntry lädt TerminalPage erst beim Öffnen, auch über die Feature-Fabrik. Auf 917de9625 mit `npm -w @ancientvoid/pwa run build` Start-JS 1897,20 → 1516,76 kB, gzip 564,09 → 465,23 kB. Separates Terminal-JS 379,60 kB. `e2e/specs/terminal.spec.ts` „Ladefehler lässt sich …“ rot → grün, Handy und Desktop. Playwright zählt null Terminal-JS-Abrufe beim Chatstart, blockiert den Download und prüft Chat-Rückkehr und explizites Neuladen. Dock, lokale Shell und Wiederverbindung grün. → AC-P113-4
- [ ] **T113.9** **Kleines Modell** · Nur Repro für #788 in e2e/specs/media-hub.spec.ts. Mit cliamp-Attrappe bei 660 × 900 und 700 × 521 die Mitte beider Lautstärketasten per elementFromPoint prüfen. Screenshot und Koordinaten bei Überdeckung. Kein Layoutentscheid. → AC-P113-5
- [ ] **T113.10** **Kleines Modell** · K2. In bugs/bug-0346-*.md und bugs/README.md Status mit #799 abgleichen. turns-kontext.test.ts und Verdichtungsfall aus e2e/specs/harness.spec.ts ausführen. Nur bei Grün den ursprünglichen Fix-PR und beide Nachweise eintragen. Kein Produktcode. → AC-P113-3
  *Dateien:* `bugs/bug-0346-antwort-verschwindet-hinter-kontextverdichtung.md` (heute `open`, S1), die Zeile dieses Bugs in `bugs/README.md`, `apps/pwa/test/features/session/turns-kontext.test.ts`, `e2e/specs/harness.spec.ts`. *Befehle:* `npx vitest run apps/pwa/test/features/session/turns-kontext.test.ts`; `npm -w @ancientvoid/pwa run build && npx playwright test e2e/specs/harness.spec.ts -g "verdichtet bei 70" --workers=1`. *Akzeptanz:* beide grün — dann Akte und Indexzeile auf den Stand von Issue [#799](https://github.com/securesight-ai/AncientVoid/issues/799) bringen, den Fix-PR und beide Nachweise in die Akte eintragen; ist einer rot, Akte offen lassen und den roten Fall hier vermerken. Seit [#1269](https://github.com/securesight-ai/AncientVoid/pull/1269) (Chat und Verlauf zusammengeführt) neu zu prüfen: Die Antwort bleibt nach der Verdichtung sichtbar. Fehlt Chromium, scheitert der Lauf laut — melden, nicht überspringen.
- [ ] **T113.11** **Kleines Modell** · K7. Im Messbericht die drei P5-Fehlerzähler und beide strengeren P112-Schwellen als separate Checkliste ergänzen. Mit den vier Messzeilen vom 16.12. gegenlesen. Kein PASS für ready. → AC-P113-1
  *Dateien:* `docs/messlauf/2026-12-16-p112-k2-k7.md` (Tabelle „Kommandos und Zahlen“ mit K1, K7, K8; Zeile „Alle drei Fehlerzähler blieben in beiden Reihen null“) und `docs/messlauf/2026-09-23-p5-discovery-recovery.md` (die drei P5-Fehlerzähler Abweichungen, nicht steuerbar, Steer-Fehler). *Vorgehen:* im Bericht vom 16.12. eine datierte Checkliste „P5-Fehlerzähler und P112-Schwellen“ ergänzen — je Zähler Soll und Messwert (16.12.: alle drei null), dazu `recovery_ms` unter 500 ms (gemessen höchstens 53 ms) und ready p95 bis 2000 ms (gemessen 1062 ms) mit dem Vorbehalt aus der Bewertung: Die Werte gelten für den beschriebenen Host mit beschreibbarem Compile-Cache. Für ready wird kein PASS vergeben. *Befehle:* `npm run check:context`; keine Messung. *Akzeptanz:* die Checkliste steht, jede Zahl stimmt mit ihrer Messzeile überein, der Bericht bleibt unter seinem Zeilenbudget.
- [ ] **T113.12** Großes Modell · Nach Repro #788 kompakte Bedienelemente im schmalen Kopf vorsehen. Abspielen und Lautstärke müssen erreichbar bleiben, keine Überdeckung der Glocke. Beide Ansichten prüfen. → AC-P113-5

### Erweiterung vom 16.12.2026

- [x] **T113.13** Dateibaum zur aktiven oder zuletzt geschlossenen Datei zurückführen. Nur den Zielpfad öffnen, Fokus und sichtbaren Ausschnitt setzen, bei Host- oder Projektwechsel getrennt halten. → AC-P113-6. file-viewers.spec.ts „Baum fokussiert“ auf Handy und PC rot → grün.
- [x] **T113.14** [PR #1269](https://github.com/securesight-ai/AncientVoid/pull/1269). Chat und Verlauf zusammenführen. Auge links unten für den vollständigen Stream, kompakter Chat als Standard, aufklappbare letzte Nachricht, nur eine offene Ausführung mit Live-Wechsel. K2, K5. → AC-P113-7
- [x] **T113.15** [PR #1267](https://github.com/securesight-ai/AncientVoid/pull/1267) (9638cbab1). Übergabekontext prüfen. Quell-Session, Arbeitsort und belegte Basis im Entwurf zeigen, keine automatische Übernahme ungesicherter Arbeit behaupten. K5, K7. → AC-P113-8
- [x] **T113.16** [PR #1268](https://github.com/securesight-ai/AncientVoid/pull/1268) (f25792c23). Abschlussnachweise von P23, P41, P46, P74, P88, P91, P94, P95 und P96 prüfen. Offene Arbeit von veralteten Checklisten trennen. Release-Vorschlag für AncientVoid, Echoes und VoidWarden festhalten.
- [ ] **T113.17** P103 begonnen mit [PR #1271](https://github.com/securesight-ai/AncientVoid/pull/1271). Umsetzungsreihenfolge aus dem Nutzerauftrag nachhalten. P103 vor P102 und P105, danach P110 und P111. Die Detailabnahme bleibt in den jeweiligen Epics.

### Erweiterung vom 16.12.2026, Abend — Repo-Audit und Folge-Epics

- [x] **T113.18** Repo-Audit über die Stichproben hinaus: vier Leseschnitte und Verifikationsreihen (Abschnitt „Repo-Audit 16.12.2026 — Befunde“ in §3); 19 Akten BUG-0390 bis BUG-0408 in drei Reihen ([#1315](https://github.com/securesight-ai/AncientVoid/pull/1315), [#1327](https://github.com/securesight-ai/AncientVoid/pull/1327), [#1337](https://github.com/securesight-ai/AncientVoid/pull/1337)) und einzeln (#1341, #1346, #1351).
- [x] **T113.19** Jeden belegten Defekt an der Wurzel behoben, je Defekt ein PR mit rotem Test und Review nach `pr-review` (Tabelle in §3). → AC-P113-9
- [x] **T113.20** Die verschwundene Sitzung `6ea9b5a2` ist aufgeklärt, kein Produktdefekt. Eine Hygiene-Sitzung hat sie am 16.12.2026 auf ausdrücklichen Auftrag des Nutzers („Kannst du alle 4 Punkte für mich übernehmen?“) zusammen mit zwei archivierten Sitzungen gelöscht; Sitzungsordner und Worktree sind damit entfernt. Der Kontingentabbruch selbst löst im Code nichts dergleichen aus: Ein Worker-Exit setzt nur den Status (`error` oder `interrupted`), die einzige Folge ist der Wiederaufnahme-Versuch über die Warteschlange (höchstens drei je Zug, danach `session.recovery_blocked`). Archivieren, Löschen und Worktree-Prune laufen nur über ausdrückliche Aufrufe (`POST /api/sessions/:id/archive`, `DELETE /api/sessions/:id`, `hubctl worktrees prune --apply`). Belege: Sitzungsjournal der Hygiene-Sitzung (Ereignisse mit Zeitstempel), `apps/hub/src/features/sessions/application/{session-interruption,session-recovery,archive-session}.ts`, `features/workspace/infrastructure/worktree-hygiene.ts`.
- [x] **T113.21** `check:context`-Drift von `docs/backup-restore.md` (80 von 80 erlaubten Commits) durch Review gegen den Code bestätigt: [#1353](https://github.com/securesight-ai/AncientVoid/pull/1353).
- [x] **T113.22** Index in `bugs/README.md` nachgezogen: Zeilen, deren Akte schon `done` war, stehen auf `done`; „nächste freie Nummer“ stimmt (in diesem PR).
- [ ] **T113.23** **Kleines Modell** · `check:ids` vergleicht den Status der Indexzeile in `bugs/README.md` nicht mit dem Frontmatter der Akte — am 16.12.2026 standen 24 Zeilen auf `open`, die Akte auf `done` (BUG-0382 bis BUG-0405). *Dateien:* das Skript hinter `npm run check:ids` (`scripts/`, siehe `package.json`) und sein Test, Regel in `bugs/README.md`. *Vorgehen:* für jede Akte mit `status:` die Indexzeile über den Akten-Link finden und die Status-Spalte vergleichen; Abweichung → Befund `BUG_INDEX_STATUS` mit Dateiname. *Akzeptanz:* der Test ist ohne die Regel rot, mit grün; eine absichtlich abweichende Fixture wird gemeldet; `npm run check:ids` auf `main` grün. *Befehle:* `npm run check:ids`, `npx vitest run <Testdatei>`. Hinweis: `scripts/check-*.mjs` brauchen die Kreuzfreigabe der zweiten Maintainer-Stimme.
- [ ] **T113.24** **Kleines Modell** · Regex im Template-Literal: In `apps/pwa/src/features/session/application/useTailEvents.ts` (bei Zeile 101) steht `(\d+)` statt `(\\d+)`. Der Initialisierer für `#/sessions/<id>/seq/<n>` liefert damit `null`; der Sprung beim Öffnen gelingt nur über den Fallback `seqFromHash()`. Keine Nutzerwirkung, reine Korrektheit (S4). *Vorgehen:* Akte nach `bug-report`, roter Test (Initialisierer für `#/sessions/s1/seq/474` liefert `474`), Ein-Zeichen-Fix, PR mit `Fixes`. *Akzeptanz:* Test rot → grün; `npx vitest run apps/pwa/test/features/session` grün; `npm run lint`, `npm run typecheck`, `npm run check:max-lines`.
- [ ] **T113.25** **Kleines Modell** · Alte Zweige auflösen: 15 Zweige auf dem Server haben je 1 bis 4 Commits vor `main` — `feat/p112-t112-73-fleet`, `feat/p112-t112-74-access`, `feat/p112-t112-81-browser-2`, `feat/p112-t112-83-approvals`, `feat/p112-t112-83-approvals-2`, `feat/p112-t112-84-commands`, `feat/p112-t112-116-hubapp-deps`, `feat/p112-t112-119-n19-pwa`, `feat/p112-m3-shared-session`, `feat/t106-39-mockups-umzug`, `feat/p106-t106-10-push`, `feat/p106-t106-44-harness`, `feat/p106-t106-44-harness-tests`, `docs/beleg-p106-pr-977`, `docs/p106-t106-21-beleg` (Vergleich `main...<zweig>` am 16.12.2026). *Vorgehen:* je vorausliegendem Commit die Patch-ID gegen `main` prüfen (`git cherry` oder `git patch-id`); ist der Inhalt in `main`, Zweig löschen, sonst Akte mit dem, was fehlt. *Akzeptanz:* Liste Zweig → Beschluss im PR; nichts wird gelöscht, was unbelegte Arbeit trägt. Kein Force-Push.
- [ ] **T113.26** **Kleines Modell** · Drei E2E-Fälle bestanden im Gate bei Load 5 bis 8 erst im Wiederholungslauf: `e2e/specs/progress.spec.ts:166` (mobile), `e2e/specs/voice-local.spec.ts:165` (mobile), `e2e/specs/herausloesen.spec.ts:120` (desktop). *Vorgehen:* bei Ruhe (Load unter 2, zehn Sekunden mitschreiben) je Fall `npx playwright test <spec>:<zeile> --project=<mobile|desktop> --repeat-each=10 --workers=1 --retries=0`. *Akzeptanz:* Zahl bestandener und gescheiterter Läufe je Fall steht hier; rot → Akte mit Repro, grün → Vermerk „lastabhängig“ im Bericht.
- [ ] **T113.27** **Kleines Modell** · `apps/pwa/src/features/session/application/draft.ts` (bei Zeile 117) schreibt ohne `try/catch` in `localStorage`; bei voller Quota oder im Privaten Modus wirft der Schreiber (Beobachtung aus dem Fix von BUG-0405, nicht reproduziert). *Vorgehen:* Stub, dessen `setItem` ablehnt, während getippt wird; wirft es → Akte und Fix (Entwurf im Speicher halten, einmal hinweisen). *Akzeptanz:* roter Test, dann grün; `apps/pwa/test/features/session/**` grün.
- [ ] **T113.28** **Kleines Modell** · Zwei Icon-Karten: `apps/pwa/src/app/TabIcon.tsx` kennt `swarms` und `fabric`, die Kopie `apps/pwa/src/features/session/presentation/TabIcon.tsx` nicht (Vermerk „aus shared/TabIcon.tsx (T112.103)“). *Vorgehen:* prüfen, welche Ansicht welche Karte zeichnet; zeigt eine den Ersatztext statt des Icons → Akte und Zusammenführung auf eine Karte. *Akzeptanz:* je Ansicht ein Beleg (Browserfall oder Test) oder der Nachweis, dass beide Karten dieselben Schlüssel brauchen.
- [ ] **T113.29** **Kleines Modell** · P23: In `epics/EPIC-P23-*.md` §7 steht offen „AC-P23-4 E2E, Roll-out (macht Jan)“, als Beleg „E2E-Beleg offen“. *Vorgehen:* Epic-Text zu AC-P23-4 lesen; fehlt der E2E-Fall (laut Epic in `e2e/specs/navigation-desktop.spec.ts`: Hub-Ausfall simulieren), ihn ergänzen, sonst nur den Beleg nachtragen. *Befehl:* `npx playwright test e2e/specs/navigation-desktop.spec.ts --workers=1`. *Akzeptanz:* Fall grün und in der Epic-Datei als Beleg vermerkt; der Roll-out bleibt beim Menschen.

### Stand der Folge-Epics und offene Menschen-Entscheidungen

Geprüft am 16.12.2026 (Stand `main` 76a40f0e7). Reine Plan-Korrekturen stehen als
Nachtrag jeweils im Epic; umgesetzt wurde nur, was kein Menschen-Gate hat.

| Epic | Stand | Ohne Menschen-Gate umsetzbar | Entscheidung beim Menschen |
|---|---|---|---|
| [P103](EPIC-P103-rahmen-a-leitstand.md) | A–C umgesetzt (T103.1–T103.8), T103.9 in [#1358](https://github.com/securesight-ai/AncientVoid/pull/1358) | Inventar, Guide und Skill zu T103.16 | `lo`-Freigabe der fünf Swarms-/Automationen-Screens ([#739](https://github.com/securesight-ai/AncientVoid/issues/739)) für T103.10–T103.15 |
| [P102](EPIC-P102-routing-loops-swarm-lokal-zuerst.md) | Planungsentwurf, nichts umgesetzt | nichts | Umsetzungs-Go (Statuszeile); nach T102.10 Router-Go oder No-go |
| [P105](EPIC-P105-dark-lauf-slices-gate-je-aufgabe.md) | T105.1, T105.4, T105.5 umgesetzt | T105.2, T105.3, T105.6, T105.7 | keine |
| [P110](EPIC-P110-netz-cockpit-traumzyklus.md) | T110.1 umgesetzt | T110.2, Format-Teil T110.6, T110.7–T110.9, Domänen-Teil T110.10–T110.15 | SMART-sudo-Regel, Vault-Zugang, Vermittler-Regel für restic; Roll-out auf drei Hosts und drei Nächte |
| [P111](EPIC-P111-swarm-teams-ueber-privates-vpn.md) | P83-Basis gebaut, T111.1 belegt | T111.2 | Infrastruktur-Gate V2, V4 und V10; Abnahme von ADR-0152 (T111.5); Anlegen des Trackers als Go |

Aus [PR #1268](https://github.com/securesight-ai/AncientVoid/pull/1268) nachgeprüft: P41,
P46 und P94 sind korrekt abgeschlossen; P74 hat vier offene Aufgaben (drei davon im
HiveMind-Repo) und den offenen Review-Gate zu ADR-0096 — seine Menschen-Abnahme ist jetzt
delegiert (T000.60); P88 und P95 warten auf ein Go; T91.8 wartet auf Go und Budget; P96
hat offene technische Aufgaben (T96.14, T96.16, T96.17); P23 fehlt der E2E-Beleg zu
AC-P23-4 (T113.29). Neu in EPIC-000: T000.59 (Note P112) und T000.60 (P74).

## 5. Abnahmekriterien

- **AC-P113-1** Wenn eine DOM-Zuordnung fehlt oder ready p95 über 2000 ms liegt, bleibt die jeweilige P112-Abnahme offen (← PM113-1). Beweis durch K2-Test und K7-Rohwerte.
- **AC-P113-2** Falls npm ci wieder eine betroffene Version installiert, blockiert die Abnahme (← PM113-2). Lockfile, npm ls css-what und Dependabot auf main prüfen.
- **AC-P113-3** Wenn ein Zug nach Tool-Arbeit verdichtet wird, bleibt seine Antwort nach Kachelwechsel sichtbar (← PM113-3). Beweis durch turns-kontext und Browserfall.
- **AC-P113-4** Wenn der Terminal-Download scheitert, bleibt der Chat bedienbar und der Download wiederholbar (← PM113-4). Browsertrace ohne Terminalcode beim reinen Chatstart, danach beide Terminalwege testen.
- **AC-P113-5** Wenn die Kopfzeile schmal wird, treffen die Tasten weiterhin ihr eigenes Ziel (← PM113-5). Beweis mit den zwei Viewports aus T113.9.

- **AC-P113-6** Wenn eine Datei geschlossen wird, bleibt ihr Eintrag im Baum erreichbar und fokussiert. Test in file-viewers.spec.ts auf Handy und PC.
- **AC-P113-7** Wenn bei geöffneter Ausführung eine weitere beginnt, schließt die vorherige. Browserprobe mit zwei Werkzeugaufrufen und einem Live-Text.
- **AC-P113-8** Wenn der Empfänger einen neuen Checkout bekommt, weist der Entwurf auf die Quelle und die nötige Überprüfung hin. Handover-Test mit Git und direktem Modus.
- **AC-P113-9** Wenn ein Befund aus dem Repo-Audit als Defekt übernommen wird, hat er eine Akte und ein PR mit rotem Test; Vermutungen stehen als Vermutung in §3 (← PM113-6). Beweis: Befundtabelle in §3, Akten mit `## Fix`.

## 6. Premortem

1. **PM113-1** Der alte P5-Ausgang verdeckt verschärfte Grenzen. Messlatten getrennt ausweisen.
2. **PM113-2** Ein Lockfile-Update zieht erneut die alte Version. Frisch installieren und Elternpaket prüfen.
3. **PM113-3** Vorzeitiges Kürzen trennt Antwort und Tool-Aufruf. Vollständigen Zug als Vergleich verwenden.
4. **PM113-4** Ein fehlendes Chunk blockiert die gesamte Oberfläche. Ladefehler auf die Terminalansicht begrenzen.
5. **PM113-5** Ein sichtbarer Button liegt unter der Glocke. Trefferfläche im Browser prüfen.
6. **PM113-6** Das Audit bleibt beim Lesen: Eine Vermutung wird zur Akte, ohne dass jemand den Fehler gesehen hat. Jeden Befund mit Wegwerf-Test oder Repro nachmessen, bevor er eine Akte bekommt; Widerlegtes unter „Widerlegt“ festhalten.

## 7. Definition of Done

Parallelstart mit P112, alle Aufgaben mit Belegen, betroffene Funktionen in beiden
Zugängen erreichbar. Lint, Typecheck, gezielte Tests, check:context und
check:epics grün. Jede UI-Änderung mit Spec in e2e/specs/. Zum Abschluss
npm run gate nach ausdrücklichem Auftrag, verify und zutreffendes e2e-pr
sowie die vollständigen E2E- und K8-Läufe auf dem integrierten Stand grün.
Tracker und Restpunkte abgleichen. Menschenabnahmen nach P000 verschieben.
