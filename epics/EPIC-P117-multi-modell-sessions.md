# EPIC-P117 — Modellwahl pro Nachricht, Zweitmeinung und gemeinsame Arbeitssession

**Status:** in Umsetzung (Nutzerauftrag 17.12.2026: autonom bis zum Abschluss) — Startcheck und ADR-0155 stehen (T117.1) · **Phase:** P117 · **Dauer:** grob 3–5 Entwicklungswochen ohne Wartezeit auf P102 · **Tracker:** [#1342](https://github.com/securesight-ai/AncientVoid/issues/1342).
**Abhängigkeit:** [P116 Release und Versionierung](EPIC-P116-release-und-versionierung.md) ist ein offener Planungsentwurf. Das Gating „Umsetzung erst nach grünem Vorgänger" hat die Entwicklerin am 17.12.2026 für dieses Epic ausdrücklich außer Kraft gesetzt (Auftrag: „sobald Epic 117 in main ist, sauber abarbeiten"). P102 bleibt Voraussetzung für T117.18 und T117.19.

Startcheck am 17.12.2026 (T117.1) auf origin/main `31172f3ab`:
- Offen gegen main beim Start: nur #1351 (BUG-0408, Archiv bei Reparatur und Auto-Resume; inzwischen
  gemerged). Es berührt `resume-session.ts`, `session-heartbeat.ts` und `session-recover-one.ts` —
  den Wiederanlauf- und Reparaturpfad, an den die Crash-Fälle in ADR-0155 anknüpfen; vor T117.4 und
  T117.11 ist der Stand von main die Basis.
- Am 17.12.2026 gemergt: #1351 (BUG-0408), #1367 (Störfall-Review), #1359/#1360/#1361 (P105
  Slices), #1363 (P110 Netz-Zustand), #1369 (BUG-0410, Zoom-Spec), #1372 (Akten BUG-0411 bis
  BUG-0413). Offen: #1375 (Akte BUG-0414, Claude-Adapter verliert nach Neustart das Modell —
  Voraussetzung für die Einmalwahl an Claude, siehe ADR-0155).
- Sessions und Worktrees: eine Codex-Session (Worktree `55de801e…`, Planung P117) steht sauber auf
  origin/main ohne Auftrag an die Session-Steuerung. Worktrees früherer Sessions unter
  `/var/tmp/av-*` ohne laufende Prozesse; `av-p105b` trägt uncommittete Test-Support-Dateien für
  spätere P105-Aufgaben — nicht Teil dieses Epics, unberührt. Hub-Sessions waren per `hubctl` nicht
  lesbar (401 ohne Gerätetoken); geprüft über Worktree- und Prozessliste.
- Überschneidungen mit P105 und P110: keine — P105 ändert `authorizeMerge` und Slices im Dark-Lauf,
  P110 liegt in `features/netz`. Beide berühren weder `session-steer.ts` noch die Übergabe.
- Arbeitsweise: keine GitHub-Stapel für P117. Der Wächter schließt gestapelte PRs beim Löschen ihrer
  Basis (BUG-0412) und der Retarget-Lauf meldet `retarget / verify` statt `verify` (BUG-0411). Zweige
  werden lokal verkettet und je nach `main` geöffnet.

Frühere Einträge: Startcheck am 16.12.2026 auf origin/main `84c299007` einschließlich #1334; offen
gegen main waren #1318, #1328, #1333, #1336, #1339 und #1341. Abgleich am 17.12.2026 auf
`ef28a42ec` nach Merge von #1336: #1336 belegt P116 für den Release-Plan, deshalb führt #1342 den
Multi-Modell-Entwurf als P117; kein weiterer lokaler P117-Branch erkennbar.

## 1. Ziel

Ich arbeite mit Modell A. Für genau eine Frage wähle ich B. Danach arbeitet
A weiter. Alternativ lasse ich einen Diff von einem zweiten Anbieter prüfen.
Das Ergebnis steht an der Frage im Verlauf. Erst wenn ich ausdrücklich
„Hier weiterarbeiten“ wähle, wechselt die Führung. Ich sehe jederzeit,
wer welchen Stand erhalten hat und wo der nächste Auftrag landet.

Erfolg im [PRD §9](2026-09-12-PRD-Unified-AI-Agent-Command-Center.md)
misst sich an flüssigem Verlauf (K2), kleinen Ereignissen (K5), vollständiger
Rekonstruktion (K7), Parallelbetrieb (K8) und Offline-Anzeige (K10).
Weniger Verbrauch ist eine zu prüfende Hypothese.

## 2. Scope (In / Out)

| Absicht | Umsetzung | Grenze |
|---|---|---|
| Nur diese Nachricht | Natives Modell desselben Adapters für genau einen Zug | Nur mit garantierter Isolation |
| Bis zum nächsten Wechsel | Vorhandene dauerhafte Modellwahl (S49) | Kein neues globales Profil |
| Zweitmeinung | Lesender Auftrag zu Nachricht oder Diff, optional blind | Keine Schreibrechte, keine Rekursion |
| Hier weiterarbeiten | Bestätigte Übergabe in verknüpfte technische Session | Genau eine schreibende Führung |
| Empfehlung, später Automatik | Entscheidung aus [P102](EPIC-P102-routing-loops-swarm-lokal-zuerst.md) | Nur innerhalb genehmigter Grenzen |

[Teams](EPIC-P60-agenten-teams.md) und Swarm bleiben für mehrere
Beteiligte und parallele Teilaufgaben zuständig. Kein neuer Koordinator,
kein eigener Agent, Index oder Modellkatalog. Kein Zusammenführen nativer
Provider-Historien, kein ungefragter Versand des Chats, keine externe
Telemetrie. Freitext startet keine Übergabe. Vergleich von mehr als zwei
Antworten, automatische Übernahme von Review-Vorschlägen und Wechsel
während eines laufenden Zugs bleiben draußen. P30/P31 bleiben pausiert.

## 3. Design-Details

### 3.1 Einstiegspunkte im Stand des Startchecks

Alle Pfade relativ zur Repo-Wurzel. Vor dem ersten Patch am aktuellen main prüfen.

| Bereich | Zuerst lesen | Weiterverwenden |
|---|---|---|
| Vertrag | `packages/contracts/src/harness/adapter.ts`, `gates.ts` daneben | SteerInput, Fähigkeiten, Ablehnung nicht unterstützter Wahl |
| Hub | `apps/hub/src/features/sessions/application/session-steer.ts` | Bestehende Prüfung, Lease, Geheimnisschutz und Zustellung |
| Übergabe | Im selben Feature `domain/handover.ts`, `application/handover-session.ts`, `presentation/handover.routes.ts` | Entwurf und Grenzen aus P21. Auswirkungen von stop und parkFor prüfen |
| PWA | `apps/pwa/src/features/composer/presentation/Composer.tsx`, `apps/pwa/src/features/session/presentation/Handover.tsx` | Auswahl und Vorschau am bestehenden Einstieg |
| Parallelität | `apps/hub/src/features/swarm/application/coordinator.ts` | Nur als Referenz für erlaubte Ziele. Keinen Swarm pro Nachricht starten |

Gemeinsame Typen zuerst in contracts. Änderungen an Adapter-, Event- oder
Worker-Verträgen vorab per ADR festlegen. Logik im jeweiligen Feature,
Verdrahtung in composition bzw. app. Adapter kennen nur AdapterContext.
Keine neue Ablage in shared/. Die folgenden Feldnamen sind Entwurfsnamen.

### 3.2 Zustellung und Wiederanlauf

- Die erste Session-ID identifiziert die sichtbare Arbeit. Jede technische
  Session behält ihre eigene ID, native Referenz, Berechtigungen und Ereignisse.
  Die Projektion verknüpft Auftrag, Ursprung, Ziel und aktive Führung.
  Alte Sessions ohne Verknüpfung führen sich selbst.
- Eine vom Client einmal erzeugte UUID `requestId` bindet Absicht, Quelle,
  Bezugsnachricht bzw. Diff-Stand, Zieladapter und gewünschtes Modell.
  Gleiche ID und gleicher Inhalt liefern den bekannten Stand. Andere Daten
  unter derselben ID ergeben Konflikt. Pro Quelle unter bestehender Sperre
  prüfen. Zwei Geräte dürfen keine zweite Führung eröffnen.
- `configure` wirkt dauerhaft. `modelSwitch` allein belegt keine Einmalwahl.
  Für den Einzelzug ein optionales Prompt-Feld und eine eigene Fähigkeit
  (fehlend = aus) vorsehen. Kein configure → prompt → configure. Bei aktivem
  Zug, Warteschlange oder fehlender Fähigkeit die Einmalwahl ablehnen,
  Entwurf behalten. Bestehende normale Prompts und S49 unverändert lassen.
- Vor Versand Absicht persistieren, danach Ziel und Abschluss korrelieren.
  Zustände der Projektion: vorbereitet → gestartet → fertig, fehlgeschlagen
  oder abgebrochen. Bei Absturz zwischen Versand und Bestätigung anhand
  der Zielreferenz abgleichen. Bleibt es unklar, „Status unklar“ anzeigen,
  keine automatische Wiederholung und keine zweite Schreibfreigabe.
  Wiederanlauf aus JSONL und Snapshot, keine zweite Datenbank als Wahrheit.
- Angefordert, tatsächlich gemeldet und unbekannt unterscheiden. Eine Wahl
  ist kein Beleg für das verwendete Modell. Resultate nach Auftrags-ID an
  der Quelle einblenden, ohne fremde Ereignisse erneut als eigene zu zählen.

### 3.3 Kontext und Rechte

1. Mensch wählt Frage oder Diff und Ziel. Vorschau enthält Auftrag, relevante
   Regeln, Entscheidungen, Referenzen mit Revision, ausgewählte Änderungen,
   Testbefunde und offene Punkte. Nur ausdrücklich gewählte Inhalte senden.
   Blindprüfung lässt Antwort und daraus abgeleitete Zusammenfassung weg.
2. Hub prüft Leserecht, Ziel, Projektgrenze, Kontingent, Secret-Scan und
   ausgehende Freigabe vor Vorschau und Versand. Zustimmung an Nutzer,
   Ziel, Quellrevision und Hash des exakten Inhalts binden. Änderungen
   erfordern neue Vorschau. K5 am serialisierten Event prüfen, große Inhalte
   als zugriffsgeschützte Blobs. Ein Blob umgeht keine Versandgrenze.
3. Review erhält nur die freigegebene Momentaufnahme. Erster produktiver
   Pfad mit technisch abgeschalteten Werkzeugen und ohne Zugriff auf den
   Arbeitsbaum. Fehlt diese Garantie, Ziel sperren. Ein Prompt allein
   reicht nicht. Keine implizite Übernahme von Tokens oder Schreibrechten.
   Ergebnisse als fremde Daten darstellen. Abbruch betrifft nur das Review.
4. Über Hub-Grenzen gelten [ADR-0119](../docs/adr/0119-team-koordination-und-agentengrenze.md)
   und [ADR-0122](../docs/adr/0122-sandbox-fuer-worker.md) unverändert,
   einschließlich teamTaint, Vorschau, Limits und Not-Stopp. Keine neue
   Netzfreigabe durch Modellwahl. Ist der Pfad ungeprüft, bleibt er gesperrt.
5. Fortsetzung nur aus ruhender Quelle. Ziel zunächst ohne Ausführung
   vorbereiten, Schreibrecht der Quelle entziehen, Führungswechsel
   dauerhaft verbuchen, erst dann Ziel starten. Vor Übergabe bei sicherem
   Fehler Quelle wieder freigeben. Bei unklarem Start beide blockieren,
   bis der tatsächliche Zustand geklärt ist. Rückkehr benutzt dieselbe
   Prüfung mit aktualisiertem Arbeitsstand. P21-Ausfallpfad separat erhalten.

## 4. Aufgaben (Checkliste)

**Arbeitsanweisung für kleine Modelle.** Pro Durchlauf genau eine freie
Karte nehmen. Nur deren Vorgänger, den genannten Einstieg und zugehörige
Tests lesen. Erst den benannten Fall rot belegen, minimal umsetzen, denselben
Fall grün zeigen. Danach Lint, Typecheck und Diff prüfen. Im PR Karte,
geänderte Dateien, Testbefehle, Ergebnis und nächste freie Karte nennen.
Bei fehlender Fähigkeit oder ungeklärtem Vertrag am betroffenen Schritt
anhalten und den konkreten Befund im Tracker vermerken. Keine Schutzregel lockern.

Neue Testnamen unten sind Soll-Dateien. Hub-Tests liegen unter
`apps/hub/test/features/sessions/`, Vertragstests unter `packages/contracts/test/`,
Browserfälle unter `e2e/specs/`. Beispiel für eine einzelne Karte:
`npx vitest run apps/hub/test/features/sessions/turn-choice.test.ts`.
Für E2E z. B. `npm run test:e2e -- modus-modell.spec.ts`.
Ein übersprungener Fall bleibt offen.

### A — Einmalwahl

- [x] **T117.1** Startcheck und ADR (K5/K7, AC1). Für Dummy, Claude und ACP je eine Zeile mit Fundstelle für dauerhafte Wahl, Einzelzug, Modellmeldung und isoliertes Review dokumentieren. Unbelegt = aus. ADR mit alten und neuen Beispielpayloads, Zustandsübergängen und Crashfällen prüfen lassen. Umgesetzt 17.12.2026: PR #1376.
- [x] **T117.2** Nach 1, contracts (K5, AC1). Optionale Einzelwahl und Fähigkeit aus §3.2 ergänzen. `turn-choice.test.ts` im Contract-Paket prüft Altformat, fehlende Fähigkeit, leere und ungültige Modell-ID. Umgesetzt 17.12.2026: PR #1377.
- [x] **T117.3** Nach 2, Dummy (K7, AC1). Drei Prompts A/B/A im Adaptertest ausführen. Fehler im mittleren Zug simulieren. Auch danach muss A gelten. Keine echten Provider aufrufen. Umgesetzt 17.12.2026: PR #1380.
- [x] **T117.4** Nach 3 und 7, Hub-Steuerung (K7/K8, AC1/2). Einzelwahl im bestehenden Prompt-Pfad prüfen und atomar zustellen. `turn-choice.test.ts` zählt Zustellungen bei Doppelklick, Queue, Archiv und Ablehnung. Umgesetzt 17.12.2026: PR #1391.
- [x] **T117.5** Nach 4, ein realer Adapter (K7, AC1). Ersten in T117.1 belegten Kandidaten mit kontrolliertem CLI-Stub für Erfolg, Fehler und Abbruch prüfen. Nur dann Fähigkeit aktivieren. Ohne Kandidaten A als blockiert melden. Umgesetzt 17.12.2026: PR #1397 — Claude am Neustart-Pfad, live an Claude Code 2.1.351 belegt; die CLI behält das Einmal-Modell, deshalb startet der nächste normale Zug ausdrücklich mit der dauerhaften Wahl, und ohne dauerhaft gewähltes Modell lehnt der Adapter den Einmalzug vor jedem Spawn ab.
- [x] **T117.6** Nach 5, Composer (K2/K10, AC1/3). „Nur diese Nachricht“ neben dauerhafter Auswahl anbieten. Nach Annahme zurücksetzen, bei Ablehnung Text behalten. `modus-modell.spec.ts` erweitern, `modell-wechsel-acp.spec.ts` als Regression prüfen. Umgesetzt 17.12.2026: PR #1410 — die Auswahl steht nur mit `turnModel: "restart"` und ist offline gesperrt; der Zug trägt im Chat „mit <Modell>“ erst mit dem Echo `session.steer.model`, fehlt es trotz Wahl: Hinweis „Modell nicht angewendet — der Hub kennt die Wahl nicht“; A/B/A am Claude-Stand-in belegt (opus → sonnet → opus).

### B — Zweitmeinung

- [x] **T117.7** Nach 1, Vertrag und Projektion (K5/K7, AC2/4). Auftragsreferenzen und Zustände aus §3.2 ergänzen. `session-links.test.ts` vergleicht Altbestand, vollständiges Replay und Snapshot plus Rest. Umgesetzt 17.12.2026: PR #1378.
- [x] **T117.8** Nach 7, Kontextentwurf (K5, AC5). Reine Funktion neben handover.ts für Auswahl, Blindmodus und Größenlimit. `review-draft.test.ts` prüft Unicode an der Byte-Grenze, fehlende Blobs und ausgeschlossene Antwort. Umgesetzt 17.12.2026: PR #1382.
- [x] **T117.9** Nach 8, Freigabe (K5/K7, AC5/6). Vorschau und Versand serverseitig an §3.3 binden. `review-consent.integration.test.ts` zählt null Aufrufe bei geänderter Revision, Zielwechsel, Secret oder widerrufenem Zugriff. Umgesetzt 17.12.2026: PR #1392.
- [x] **T117.10** Nach 9, isoliertes Ziel (K8, AC6). Für einen belegten Adapter ausführbare Werkzeuge und Arbeitsbaumzugriff technisch ausschließen. `review-isolation.integration.test.ts` prüft Schreibversuch auf eine Testdatei, Lesefalle außerhalb der Auswahl und gesperrten Adapter. Umgesetzt 17.12.2026: PR #1407.
- [x] **T117.11** Nach 10, Review-Lebenszyklus (K7/K8, AC4/7). Lesenden Auftrag starten, Ergebnis referenzieren und nur diesen Auftrag abbrechen. `review-session.integration.test.ts` prüft Quelle, Timeout und verspätetes Ergebnis. Keine Übergabe auslösen. Umgesetzt 17.12.2026: PR #1411.
- [x] **T117.12** Nach 11, PWA (K2/K10, AC3/7). Aktion an Nachricht und Diff, Vorschau, Blindwahl, Abbruch, Herkunft und Ergebnis implementieren. `second-opinion.spec.ts` prüft beide Einstiege, Reload und veralteten Diff. Umgesetzt 18.12.2026: PR #1440.

### C — Übergabe und Rückkehr

- [x] **T117.13** Nach 7 und 9, Hub (K7/K8, AC8). Manuellen Anlass getrennt vom Providerfehler in P21 ergänzen. `handover.test.ts` prüft bestehende S41 und abgelehnte Übergabe bei laufendem Zug. Umgesetzt 17.12.2026: PR #1390.
- [x] **T117.14** Nach 13, Führungswechsel (K7/K8, AC4/8). Übergang aus §3.3 mit exklusiver Schreibberechtigung umsetzen. `handover-lead.integration.test.ts` unterbricht vor und nach jedem dauerhaften Schritt und sendet parallel vom zweiten Gerät. Umgesetzt 17.12.2026: PR #1409.
- [x] **T117.15** Nach 12 und 14, PWA (K2/K10, AC8/9). „Hier weiterarbeiten“, aktive Führung und Rückkehr mit neuer Vorschau anzeigen. `session-continuation.spec.ts` prüft A→B→A, Rückverweise und unveränderte native IDs. Umgesetzt 17.12.2026: PR #1414.

### D — Wirkung und Routing

- [x] **T117.16** Nach 6, 12 und 15, P56-Auswertung (K5/K7, AC9). Je technischer Zug einmal Modellquelle, Tokens, Dauer und übertragene Bytes ausweisen. `session-usage-links.test.ts` prüft Spiegelung, fehlende Werte und Replay. Keine Kostenschätzung ohne Datenbasis. Umgesetzt 18.12.2026: PR #1441.
- [ ] **T117.17** Nach 16, P90-Vergleich (K7/K8, AC10). Vergleich aus §5 durchführen und datierten Bericht in docs/ verlinken. Lokale Aufbereitung aus P89 nur bei vorhandenem Modell als eigene Variante ausweisen.
- [ ] **T117.18** Nach 17 und verfügbarer P102-Entscheidungsfunktion (K7, AC11). Empfehlung mit Grund, Kontingent und manueller Übersteuerung anbieten. `session-routing.test.ts` prüft abwesenden Router und verbotene Ziele. Kein zweiter Router.
- [ ] **T117.19** Nach 18 und positiver Auswertung (K7/K8, AC11). Opt-in nur für freigegebene native Einzelzüge. `session-routing.spec.ts` prüft Standard „Manuell“, Empfehlung, Opt-in, Widerruf und erschöpftes Kontingent. Anbieterwechsel bleibt bestätigungspflichtig.

Nach T117.1 zuerst T117.2 und T117.7 bearbeiten. T117.4 braucht beide Pfade. D blockiert die manuelle
Nutzung nicht. Fehlt P102, bleibt D offen. Bei negativem Vergleich die
Entscheidung über Automatik mit Messwerten vorlegen, T117.19 nicht abhaken.

## 5. Acceptance Criteria (AC-P117-k)

Gemeinsames Testbild: Quelle S mit Standard A, einmaliges B, fremdes Ziel C,
zwei Geräte und ein Diff in Revision r1. Alle AC-Nummern der Karten beziehen
sich auf die folgenden Zeilen.

- **AC-P117-1** Wenn B abbricht, dann muss der nächste normale Zug auf A laufen (← PM117-1). Beweis: A/B/A im echten Adapter mit CLI-Stub und in `modus-modell.spec.ts`.
- **AC-P117-2** Wenn beide Geräte dieselbe Anfrage wiederholen, dann muss der Hub höchstens einmal zustellen (← PM117-2). Beweis: Aufrufzähler in `turn-choice.test.ts`, abweichender Inhalt ergibt Konflikt.
- **AC-P117-3** Wenn die Verbindung ausfällt, dann muss die PWA den letzten Stand mit Zeitstempel zeigen und Versand sperren (← PM117-3). Beweis: Offline-Fall in `second-opinion.spec.ts`.
- **AC-P117-4** Wenn der Hub nach Versand vor Bestätigung abstürzt, dann muss er das Ziel wiederfinden oder den Status als unklar sperren (← PM117-2). Beweis: `session-links.test.ts` und `handover-lead.integration.test.ts`, kein erneuter Start.
- **AC-P117-5** Wenn r1 nach der Vorschau durch r2 ersetzt wird, dann muss der Hub vor Versand eine neue Freigabe verlangen (← PM117-4). Beweis: `review-consent.integration.test.ts` mit null ausgehenden Aufrufen.
- **AC-P117-6** Wenn das Ziel keine Isolation garantiert, dann muss der Hub das Review ablehnen (← PM117-5). Beweis: `review-isolation.integration.test.ts` einschließlich unveränderter Testdatei und ungelesener Lesefalle.
- **AC-P117-7** Wenn C nach Abbruch antwortet, dann muss das Review abgebrochen bleiben (← PM117-6). Beweis: `review-session.integration.test.ts` prüft unveränderte Führung, Modell und Arbeitsbaum von S.
- **AC-P117-8** Wenn der Zielstart scheitert, dann muss der Hub eine zweite schreibende Führung ausschließen (← PM117-7). Beweis: `handover-lead.integration.test.ts` misst zu jedem Schritt maximal einen Schreiber und bei sicherem Fehlschlag eine nutzbare Quelle.
- **AC-P117-9** Wenn C keine Nutzungsdaten meldet, dann muss die Auswertung „unbekannt“ anzeigen (← PM117-8). Beweis: `session-usage-links.test.ts` zählt bekannte Werte trotz Rückverweisen nur einmal.
- **AC-P117-10** Der Bericht enthält je Repo dieselben versionierten Aufgaben für Einzelmodell, manuelle Modellfolge und Swarm. Je Variante drei Wiederholungen mit identischem Ausgangscommit, Budget und Prüfbefehl. Pro Lauf Erfolg, Regelverstöße, Kontextverluste, Dauer, Tokens und menschliche Eingriffe erfassen. Fehlende Messungen kennzeichnen. Automatik nur bei mindestens gleicher Erfolgsquote wie das Einzelmodell, keinen neuen Regelverstößen und geringerem Median für Tokens oder Dauer bei erfolgreichen vergleichbaren Läufen. Ohne vergleichbare Daten bleibt sie aus. Beweis: Rohwerte ohne Prompts, Reproduktionsbefehl und Entscheidung je Repo im Bericht.
- **AC-P117-11** Wenn Freigabe oder Kontingent entfällt, dann muss der Hub die automatische Wahl vor Zustellung stoppen (← PM117-9). Beweis: `session-routing.spec.ts` zeigt den Grund und keinen stillen Ersatzanbieter.

## 6. Premortem

1. **PM117-1** Temporäre Konfiguration bleibt nach Fehler hängen. Gegenmaßnahme ist ausschließlich zuggebundene Wahl.
2. **PM117-2** Retry nach verlorenem Ack erzeugt doppelte Kosten. Dauerhafte Auftrags-ID vor dem Start und Abgleich vor Wiederholung.
3. **PM117-3** Offline wirkt ein altes Ziel noch aktiv. Zeitstempel und gesperrter Versand.
4. **PM117-4** Vorschau und tatsächlicher Versand unterscheiden sich. Inhalt und Ziel binden, Rechte erneut prüfen.
5. **PM117-5** Review liest das Repo trotz Blindmodus. Nur freigegebene Daten in einer technisch begrenzten Ausführung bereitstellen.
6. **PM117-6** Spätes Ergebnis überschreibt den Abbruch. Endzustände bleiben stabil, fremde Ergebnisse lösen keine Steuerung aus.
7. **PM117-7** Zwei Agenten ändern dieselbe Datei. Führung vor Ausführung exklusiv übertragen, bei Unklarheit sperren.
8. **PM117-8** Spiegelung verdoppelt Kosten oder fehlende Werte täuschen Einsparung vor. Nach technischer Zugidentität zählen und Messlücken zeigen.
9. **PM117-9** Veraltete Empfehlung umgeht ein Limit. Unmittelbar vor Ausführung erneut prüfen.

## 7. Definition of Done

- [ ] Alle Karten und AC mit Beleg, keine offenen Agentenreste. ADR, Rückwärtskompatibilität und Wiederanlauf auf Altbestand nachgewiesen.
- [ ] Alle Aktionen im normalen mobilen und Desktop-Verlauf erreichbar. Jede neue UI-Funktion und jeder Ablauf mit Spec in `e2e/specs/`, Inventar und Bedienhilfe aktualisiert. Übersetzungen vollständig.
- [ ] K2, K5, K7, K8 und K10 belegt. `npm run gate` lokal grün. GitHub-Checks verify und e2e-pr am Abschluss-PR sowie vollständige E2E- und K8-Evidenz gemäß [CI-Runbook](../docs/ci-runbook.md) für den integrierten Stand prüfen. Skips und Umgebungsfehler zählen nicht als Erfolg.
- [ ] Falls echte Geräte oder Konten zusätzlich nötig sind, Menschenabnahme mit Prüfweg nach [P000](EPIC-000-testsuite-fuer-menschen.md) verschieben und hier vermerken.
- [ ] Defekt-PRs mit Fixes-Verweis, Issues gesichtet, #1342 aktualisiert, Retro, Index und Status abgeglichen, `npm run check:epics` grün.
