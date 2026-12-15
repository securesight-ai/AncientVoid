# AncientVoid · Epic-Prüfung und Release-Vorschlag vom 16.12.2026

Prüfstand 2fd66d660. Prüfumfang sind die Checklisten, ausgewählte Quellen
und Regressionstests sowie die vorhandenen CI-Nachweise. Die Fremdprojekte
wurden über Repository-Metadaten und ausgewählte Manifeste abgeglichen.
Die Prüfung löst keine produktive Bereitstellung aus.

## Neun Abschlussentscheidungen

| Epic | Ergebnis | Beleg und Restarbeit |
|---|---|---|
| [P23](../epics/EPIC-P23-desktop-navigation-reste.md) | Code abgeschlossen | T23.1–2 erledigt. Letzte Session und Statusaggregation beim Umbau in P103 erhalten. Der neue Ort der Statusanzeige ist eine neue Anforderung. |
| [P41](../epics/EPIC-P41-automationen.md) | Automatisierter Exit belegt | Crash zwischen Claim und Dispatch, Lease, Projekt-Auth, Restart und ungültige Vorprüfung erneut grün. Provider-Live-Abnahme in P000. |
| [P46](../epics/EPIC-P46-projekt-explorer-dateiansicht.md) | Code abgeschlossen | T46.1–9 erledigt, Gerätetermin T000.20. Der neue Dateifokus gehört zu T113.13, Playwright auf Handy und PC grün. |
| [P74](../epics/EPIC-P74-knowledge-mcp-brick.md) | Offen | ADR-0096 ist vorgeschlagen. Für T74.4/.5/.8 fehlen bestätigte HiveMind-Nachweise für Fassade, Tenant-Trennung, Konnektoren und Benchmark. KnowledgeQuery hat bereits fusion und minScore. Den alten Hinweis am Dateiende nicht als Implementierungsauftrag lesen. |
| [P88](../epics/EPIC-P88-empfehlungen-routing.md) | Teilweise umgesetzt | T88.8a/b liefern feste Auswahlen. Für Empfehlungen fehlen belegte Auswahlregeln, Journal und Replay, die UI, Einbindung in Loops, Automationen und Teams sowie Feedback und gedeckelte Eskalation. Mit P102 abstimmen. |
| [P91](../epics/EPIC-P91-dark-factory-loops-pstack-entire-trails.md) | Offen | Nur T91.8. [Versuchsplan](messlauf/2026-12-02-p91-pstack-eval-vorbereitung.md) ohne Resultat. Kein kostenpflichtiger Lauf ohne Modell, Freigabe und Budget. |
| [P94](../epics/EPIC-P94-tracker-im-gleichgang.md) | Abgeschlossen | Zehn Aufgaben und Retro vorhanden. scripts/issue-audit.test.mjs erneut grün. Neue Driftfälle gehen in den laufenden Betrieb. |
| [P95](../epics/EPIC-P95-kontingent-und-strom-statusseite.md) | Offen | StatusPage zeigt bereits quotaLine mit formatWindow. Keine vollständige Abnahme zu GLM, Reset-Genauigkeit, PAYG-Provenienz, lokaler Leistungsaufnahme über 5 h und 7 d und status-kontingent.spec.ts. T95.1–7 abgleichen. |
| [P96](../epics/EPIC-P96-dark-fabric-entire.md) | Offen | Vier fachliche Aufgaben T96.12/.14/.16/.17. Reale Worker-Vergleiche, Laufzeitverdrahtung, Wiederherstellung von Grants, Budget und Evidence sowie echte Eingriffs- und Kostenzahlen fehlen. Projektjournal und Snapshot existieren bereits. Die übrigen offenen Kästchen sind Start- und Abschlussprüfung. |

Die fünf Testdateien apps/hub/test/features/automations/{k8,exit-criteria}.test.ts,
packages/contracts/test/knowledge/knowledge.test.ts, scripts/issue-audit.test.mjs
und apps/pwa/test/features/files/source-filter.test.ts bestanden zusammen 85 Fälle.
Der [Nightly vom 14.12.](https://github.com/securesight-ai/AncientVoid/actions/runs/49398316161)
lief auf a22c6eabb, nicht auf den neuen PRs.

## Release-Vorschlag für drei unabhängig versionierte Repos

Stand der Prüfung über die GitHub-API am 16.12.2026. Alle drei Hauptzweige
heißen main. AncientVoid hat Version 0.1.0 und den Testzweig ci/full-suite.
VoidWarden und @voidwarden/protocol stehen bei 1.0.0, Tag v1.0.0.
Echoes steht bei 0.0.0 und bindet AncientVoid bereits mit commit,
manifestSha256, inventory und tourProtocol ein.

1. Kurze feat/, fix/ und docs/-Zweige per PR nach main. ci/full-suite
   bleibt ausschließlich für die Tests. Keine zweite Entwicklungs-Historie.
2. Version aus letztem stabilen Tag und eingecheckten Änderungsdateien
   je Produkt ableiten. Jede Änderung enthält Produkt, Stufe und Kurztext.
   Höchste Stufe gewinnt, alphabetisch nach Dateiname sortieren.
   Inkompatibler Vertrag erhöht Major, additive Funktion Minor, Korrektur
   Patch. Reine Dokumentation löst keine Version aus. Auch vor 1.0 die
   Regel ausdrücklich festlegen. Fehlt der erste Tag, Basis aus dem
   freigegebenen Paketstand einmalig festschreiben.
3. Je Commit mit Änderung ein unveränderlicher Kandidat vX.Y.Z-rc.N.
   N ist die Zahl der First-Parent-Commits ab der festgelegten Basis.
   SHA, Lockfile-Hash, Laufzeit und Werkzeugversionen festhalten.
   Mit identischer Eingabe denselben Kandidaten wiederverwenden.
4. Einmal bauen und das geprüfte Artefakt über seinen SHA-256-Digest
   befördern. Die Versionsinfo im Artefakt enthält Zielversion und Commit.
   Kanal und rc-Nummer stehen im separaten signierten Release-Manifest.
   Zeitstempel im Demo-Build aus dem Commit ableiten. Der heutige Wert
   builtAt aus der Wanduhr verhindert identische Manifestbytes beim Neubau.
5. preview zeigt auf geprüfte main-Builds, beta auf Kandidaten mit grüner
   Vollsuite. stable verweist auf einen signierten stabilen Tag und denselben
   Digest. Nur bei Bedarf für bestehende Git-Installer einen geschützten
   stable-Zweig automatisch vorwärtsschieben. Keine direkten Commits.
6. Ein gemeinsames Kompatibilitätsmanifest pinnt alle drei Versionen,
   Commit- und Artefakt-Hashes, Tour-Protokoll, Inventarstand sowie die
   unterstützte VoidWarden-Protokollversion. Echoes führt demo:import und
   demo:check gegen den Kandidaten aus. VoidWarden prüft Kopplung,
   Freigabe und Verbindungsabbruch mit diesem Hub. Inkompatible Paare
   sperren die Beförderung, selbst wenn Einzelbuilds grün sind.
7. Veröffentlichungen je Produkt serialisieren. Nur exakt geprüfte SHAs
   mit grünem verify, relevanten E2E, vollständigem Nightly und K8
   befördern. Bei veraltetem Manifest abbrechen. Rollback durch erneute
   Auswahl des letzten kompatiblen Manifests, nur bei rückwärtslesbaren
   Daten oder verifiziertem Restore. Tags bleiben unverändert.

Ein Hotfix beginnt am letzten stabilen Tag auf hotfix/X.Y.Z und geht
über einen geschützten release/X.Y-Pflegezweig. Anschließend den Fix per
PR nach main übernehmen. Solange nur eine Version gepflegt wird, entfällt
der Pflegezweig außerhalb des Hotfix-Zeitraums.

Die Empfehlung ändert keine Branch-Regel, Version oder Veröffentlichung.
