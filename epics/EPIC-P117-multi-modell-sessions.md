# EPIC-P117 — Modellwahl pro Nachricht, Zweitmeinung und gemeinsame Arbeitssession

**Status:** in Umsetzung — 18 Karten umgesetzt (T117.1–T117.16, T117.20/.21, 17.–18.12.2026); offen: T117.17 Messvergleich (Auftrag 23.12.2026: der Agent misst mit dem lokalen Modell, GLM-5.3-Flash und DeepSeek-Flash), T117.18/.19 (P102 hat Go am 23.12.2026; Voraussetzung ist die Entscheidungsfunktion aus T102.1–T102.3), T117.22 (Offline-Fall der geöffneten Fläche); Live-Abnahmen T000.63–T000.65 nach P000 verschoben · **Phase:** P117 · **Dauer:** geplant 3–5 Entwicklungswochen; 18 Karten in zwei Tagen, der Rest wartet auf P102 und P000 · **Tracker:** [#1342](https://github.com/securesight-ai/AncientVoid/issues/1342).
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
- [ ] **T117.17** Nach 16, P90-Vergleich (K7/K8, AC10). Vergleich aus §5 durchführen und datierten Bericht in docs/ verlinken. Lokale Aufbereitung aus P89 nur bei vorhandenem Modell als eigene Variante ausweisen. — nach P000 verschoben (T000.62; mit ihr die Live-Abnahmen T000.63–T000.65, 18.12.2026): Der Vergleich braucht echte Konten und Budget, die Live-Abnahmen den eigenen Rechner und zwei Geräte. Abgehakt wird nur in P000.
- [ ] **T117.18** Nach 17 und verfügbarer P102-Entscheidungsfunktion (K7, AC11). Empfehlung mit Grund, Kontingent und manueller Übersteuerung anbieten. `session-routing.test.ts` prüft abwesenden Router und verbotene Ziele. Kein zweiter Router. — wartet auf P102 (Stand 18.12.2026).
- [ ] **T117.19** Nach 18 und positiver Auswertung (K7/K8, AC11). Opt-in nur für freigegebene native Einzelzüge. `session-routing.spec.ts` prüft Standard „Manuell“, Empfehlung, Opt-in, Widerruf und erschöpftes Kontingent. Anbieterwechsel bleibt bestätigungspflichtig.

### E — Nacharbeit aus der Retro

- [x] **T117.20** Nach 12 und 15, Desktop-Lauf (K2, AC1/3/8). Die drei Abläufe im Desktop-Verlauf belegen: `@desktop`-Fälle für „Nur diese Nachricht“ in `modus-modell.spec.ts`, für die Zweitmeinung in `second-opinion.spec.ts` und für „Hier weiterarbeiten“ in `session-continuation.spec.ts`. Heute laufen die drei Specs nur im Projekt `mobile`. Nachtrag der Retro vom 18.12.2026 (§7, zweiter Punkt). Umgesetzt 18.12.2026: PR #1448 — die drei Specs tragen `@tablet @desktop` (Suitenname, bei den T117.6-Fällen der Testname); alle Fälle laufen am unveränderten Produktcode in den Projekten tablet und desktop grün, ohne geänderte Assertion, ohne übersprungenen Fall.
- [x] **T117.21** Nach 15, Offline-Fall der Führung (K10, AC3). ADR-0155 §5 verspricht letzten Stand mit Zeitstempel und gesperrten Versand auch für die Führung; `LeadHandover.tsx` zeigt ohne Verbindung nur den Fehler. Entweder wie bei der Zweitmeinung umsetzen und in `session-continuation.spec.ts` belegen oder §5 auf Zweitmeinung und Einmalwahl einschränken (ADR-Entscheidung). Nachtrag der Retro vom 18.12.2026. Umgesetzt 18.12.2026: PR #1448 — wie bei der Zweitmeinung umgesetzt, §5 nicht eingeschränkt (Nachtrag in ADR-0155): ohne Verbindung zeigt der Kopf den letzten bekannten Stand mit der Hub-Zeit des jüngsten bekannten Ereignisses, „Hier weiterarbeiten“ und „Führung zurückholen“ sind gesperrt, online lädt der Dialog nach und das Ziel der Führung wird neu geprüft. Belegt in `session-continuation.spec.ts` (zwei Offline-Fälle, Offline-Phase von „Status unklar“); der offline geöffnete Dialog und die offline geöffnete Session sind nicht belegt (Retro, AC-P117-3, T117.22).
- [ ] **T117.22** Nach 21, Offline-Fall der geöffneten Fläche (K10, AC3). Belegt ist nur die Verbindung, die unter einer offenen Fläche ausfällt (T117.21). Nicht belegt sind der offline geöffnete Zweitmeinungs-Dialog und die offline geöffnete Session, weil die E2E-Konfiguration den Service Worker blockiert (Erkenntnis 6 der Retro). Beide Fälle in einem Lauf mit Service Worker belegen, Muster `workspace.spec.ts` („Offline (K10, T8.2)“), in `second-opinion.spec.ts` und `session-continuation.spec.ts`, je in mobile, tablet und desktop. Bleibt der Lauf mit Service Worker nicht wiederholbar, den Fall an die Menschenabnahme in P000 übergeben und den Delegationsvermerk dann hier nachtragen. Karte angelegt 23.12.2026 als Zielablage von AI-P117-10.

Nach T117.1 zuerst T117.2 und T117.7 bearbeiten. T117.4 braucht beide Pfade. D blockiert die manuelle
Nutzung nicht. Fehlt P102, bleibt D offen. Bei negativem Vergleich die
Entscheidung über Automatik mit Messwerten vorlegen, T117.19 nicht abhaken. T117.20 und T117.21 sind
umgesetzt (PR #1448); offen sind T117.17, T117.18, T117.19 und T117.22.

## 5. Acceptance Criteria (AC-P117-k)

Gemeinsames Testbild: Quelle S mit Standard A, einmaliges B, fremdes Ziel C,
zwei Geräte und ein Diff in Revision r1. Alle AC-Nummern der Karten beziehen
sich auf die folgenden Zeilen.

- **AC-P117-1** Wenn B abbricht, dann muss der nächste normale Zug auf A laufen (← PM117-1). Beweis: A/B/A im echten Adapter mit CLI-Stub und in `modus-modell.spec.ts`.
- **AC-P117-2** Wenn beide Geräte dieselbe Anfrage wiederholen, dann muss der Hub höchstens einmal zustellen (← PM117-2). Beweis: Aufrufzähler in `turn-choice.test.ts`, abweichender Inhalt ergibt Konflikt.
- **AC-P117-3** Wenn die Verbindung ausfällt, dann muss die PWA den letzten Stand mit Zeitstempel zeigen und Versand sperren (← PM117-3). Beweis: Offline-Fälle in `second-opinion.spec.ts` und `session-continuation.spec.ts`, gesperrte Einmalwahl in `modus-modell.spec.ts`.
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

Stand 18.12.2026 nach Merge von #1440 (`main` `d2f459fcc`). Häkchen nur, wo der Beleg steht.
Nachtrag 18.12.2026 nach #1448 (T117.20/.21) in den Punkten 1–3.

- [ ] Alle Karten und AC mit Beleg, keine offenen Agentenreste. ADR, Rückwärtskompatibilität und
  Wiederanlauf auf Altbestand nachgewiesen. — 18 Karten und 9 von 11 AC sind vollständig belegt
  ([Retro](#retro)); Agentenreste: T117.18/.19 (P102). Rückwärtskompatibilität und
  Altbestand: `packages/contracts/test/harness/turn-choice.test.ts` („Altformat: ohne model
  unverändert…“), `apps/hub/test/features/sessions/session-links.test.ts` („Altbestand ohne
  Verknüpfung führt sich selbst…“, „Snapshot plus Rest…“).
- [ ] Alle Aktionen im normalen mobilen und Desktop-Verlauf erreichbar. Jede neue UI-Funktion und
  jeder Ablauf mit Spec in `e2e/specs/`, Inventar und Bedienhilfe aktualisiert. Übersetzungen
  vollständig. — Mobil, Tablet und Desktop belegt: `modus-modell.spec.ts`,
  `second-opinion.spec.ts`, `session-continuation.spec.ts` (seit #1448 in den Projekten `mobile`,
  `tablet` und `desktop`). Inventar in #1410, #1414, #1440, #1448; Bedienhilfe in #1414 und #1440;
  `check:i18n` grün. Nicht belegt: die Aktionen aus T117.18/.19.
- [ ] K2, K5, K7, K8 und K10 belegt. `npm run gate` lokal grün. GitHub-Checks verify und e2e-pr am
  Abschluss-PR sowie vollständige E2E- und K8-Evidenz gemäß [CI-Runbook](../docs/ci-runbook.md) für
  den integrierten Stand prüfen. Skips und Umgebungsfehler zählen nicht als Erfolg. — **Gate-Lauf
  18.12.2026 auf `main` `d2f459fcc` (Wegwerf-Worktree, Node 26.13.1, 16 Kerne): rot, `GATE exit=1`.**
  Alle `check:*`, Typecheck und Lint grün. `npm test`: 764 Dateien, 6028 Tests grün, 1 Datei und 11
  Tests übersprungen (`device-real.test.ts`, `search.test.ts`, `server-search.test.ts` brauchen
  Emulator, `qmd` und ein Embedding-Modell). `npm run test:e2e`: 1134 bestanden, 2 failed, 51
  skipped — davon 50 `@desktop`/`@tablet`-Fälle außerhalb ihres Projekts und ein echter Skip
  (`android-device.spec.ts:57`, echtes Gerät). Die zwei Fälle: `e2e/specs/voice-local.spec.ts:123`
  und `e2e/specs/repo-galaxie.spec.ts:115`, isoliert je 5 von 5 grün (2,2–2,7 s), im vollen Lauf mit
  zwei Workern am geteilten Rechner rot. `repo-galaxie.spec.ts:115` ist als lastabhängig in
  [BUG-0415](../bugs/bug-0415-gate-teardown-enotempty-hubtests.md) beschrieben,
  `voice-local.spec.ts:123` ist neu; kein P117-Code liegt im Pfad. Nach CI-Runbook §3 sind das
  Test-Defekte, kein Pass. K8: Nightly 50279213642 auf `4cf39f86b` grün einschließlich `k8`; für
  `d2f459fcc` steht der nächste Nightly aus. Verify und e2e-pr am Abschluss-PR: siehe dort. Für
  #1448 (T117.20/.21) gab es keinen lokalen Gate-Lauf (Auftrag: sparsam); belegt sind dort die
  gezielten Gates und E2E-Fälle, genannt im PR.
- [x] Falls echte Geräte oder Konten zusätzlich nötig sind, Menschenabnahme mit Prüfweg nach
  [P000](EPIC-000-testsuite-fuer-menschen.md) verschieben und hier vermerken. — 18.12.2026:
  T000.62–T000.65 in P000, Vermerk an T117.17.
- [ ] Defekt-PRs mit Fixes-Verweis, Issues gesichtet, #1342 aktualisiert, Retro, Index und Status
  abgeglichen, `npm run check:epics` grün. — Bis auf den Fixes-Verweis erfüllt (18.12.2026): Retro,
  Index und Status stehen, `check:epics` grün, #1342 hat den Stand als Kommentar, die Issues sind
  gesichtet (#1374 und #1394 geschlossen, #1442, #1444 und #1445 offen). #1393 trägt
  `Fixes #1374`; #1432 (BUG-0418) trägt keinen Fixes-Verweis, das Issue war deshalb offen
  geblieben. Abschluss-PR #1447. Nachtrag 23.12.2026: #1442, #1445 und #1471 geschlossen (#1469 und
  #1472 trugen keinen Fixes-Verweis); offen bleiben #1444 (Entscheidung zur Stufe `^`) und der
  Tracker #1342.

## Retro

Stand 18.12.2026 nach Merge von #1440 (`main` `d2f459fcc`), Nutzerauftrag vom 17.12.2026 („autonom
bis zum Abschluss“). Zeitraum 17.–18.12.2026: 132 Commits auf `main` mit P117-Bezug (90 ohne
Merge-Commits; 53 `^`, 2 `!`, 35 `.`) und 16 Karten-PRs (#1376, #1377, #1378, #1380, #1382, #1390,
#1391, #1392, #1397, #1407, #1409, #1410, #1411, #1414, #1440, #1441). Belege sind Testnamen auf
`main`. Berichte und Rohdaten der Karten liegen außerhalb des Repos und sind nicht dauerhaft; was
bleibt, steht hier und in P000. Funde während der Phase: [BUG-0414](../bugs/bug-0414-claude-recover-verliert-modell.md)
(behoben, #1393), [BUG-0418](../bugs/bug-0418-stopping-ohne-wiederanlauf.md) (behoben, #1432),
[BUG-0420](../bugs/bug-0420-popout-eigene-session-fremd.md) (behoben 19.12.2026, #1469),
[BUG-0421](../bugs/bug-0421-voice-local-gesperrt-voller-lauf.md) (behoben 19.12.2026, #1469; Akte in #1446).
Nachtrag 18.12.2026 ([#1448](https://github.com/securesight-ai/AncientVoid/pull/1448), T117.20/.21): Die drei
Abläufe laufen auch im Projekt tablet und desktop; die Führung hat ihren Offline-Fall (AC-P117-3), die Grenzen
stehen in der Matrix.

Nachtrag 23.12.2026 (Abgleich gegen `main` `62595b931`): Nach der Retro behoben und belegt:
[BUG-0424](../bugs/bug-0424-zweitmeinung-timeout-test-stopp-race.md) (#1472),
[BUG-0425](../bugs/bug-0425-review-isolation-quelle-frist.md) (#1473),
[BUG-0426](../bugs/bug-0426-link-auf-geloeschte-session-stumm.md) (#1478, Issue #1477 geschlossen) und
[BUG-0432](../bugs/bug-0432-handover-lead-test-feste-frist.md) (#1564). Alle acht P117-Akten
(BUG-0414, 0418, 0420, 0421, 0424, 0425, 0426, 0432) stehen auf `done`. Die Issues #1442, #1445 und
#1471 sind geschlossen, weil ihre Fix-PRs #1469 und #1472 keinen Fixes-Verweis trugen. Offen bleiben
#1444 (Bedeutung der Stufe `^`, Entscheidung der Entwicklerin bzw. des Entwicklers) und der Tracker
#1342.

Entscheid der Entwicklerin bzw. des Entwicklers vom 23.12.2026: Der Swarm ist für kleine Aufgaben bisher nicht
sinnvoll einzusetzen — der Befund aus T117.17 wird akzeptiert, nicht als Fehler behandelt. Alle unfertigen
Funktionen tragen deshalb ein sichtbares Beta-Schild mit Grund, damit niemand mit gesichertem Ergebnis
rechnet: die Einmalwahl, die Zweitmeinung, „Hier weiterarbeiten“ und der Swarm
([Funktionsinventar](../docs/funktionsinventar.md), `e2e/specs/beta-kennzeichnung.spec.ts`); die Empfehlung aus
T117.18 zieht mit ihrem PR nach. Das Schild steht neben Knopf und Überschrift, nie darin — die Specs suchen
die Knöpfe mit exaktem Namen. Einzige Ausnahme die Einmalwahl: In der Zeile über dem Eingabefeld ist kein
Platz für ein Schild (EPIC-P119 T119.2), deshalb trägt dort der Tooltip der Wahl den Grund und das Badge der
gewählten Wahl das Schild.

Nachtrag 24.12.2026 (Entscheid der Entwicklerin bzw. des Entwicklers): Im Chat selbst steht kein Beta-Schild,
weder an jeder Antwort noch an der Einmalwahl. Schild und Grund bleiben im Zweitmeinungs-Dialog, bei „Hier
weiterarbeiten“ und beim Swarm. Der Absatz oben gilt insoweit nicht mehr.

### Ak-Matrix

| AC | Stand | Beleg | Bemerkung |
|---|---|---|---|
| AC-P117-1 | 🟢 erfüllt | #1380 `packages/adapters/dummy/test/turn-model.test.ts` („A/B/A über steer…“, „Fehler im Zug B…“); #1391 `apps/hub/test/features/sessions/turn-choice.test.ts` („6 · A/B/A durch den Hub…“); #1397 `turn-choice-claude.integration.test.ts` (A/B/A, Fehler, Abbruch, Ablehnung ohne dauerhafte Wahl); #1410 `e2e/specs/modus-modell.spec.ts` (Init-Modelle opus, sonnet, opus) | Lauf unter dem tmux-Runner des Hubs nicht live belegt → T000.63 |
| AC-P117-2 | 🟢 erfüllt | #1391 `turn-choice.test.ts` („1 · Doppelklick… genau 1 Zustellung“, „2 · Anderer Inhalt unter gleicher ID → input conflict“, „7 · Crash zwischen Versand und Ack“) | Zwei Geräte gleichzeitig am echten Gerät → T000.65 |
| AC-P117-3 | 🟢 erfüllt | #1440 `e2e/specs/second-opinion.spec.ts` („offline: letzter Stand mit Zeitstempel, Senden und Abbruch gesperrt“); #1410 `modus-modell.spec.ts` (Einmalwahl offline gesperrt); #1448 `session-continuation.spec.ts` („offline: Führung und Sperrgrund bleiben an der Quelle stehen…“, „offline: „Hier weiterarbeiten“ ist gesperrt…“, „Status unklar“ mit Offline-Phase) — je in mobile, tablet und desktop | Belegt ist die Verbindung, die unter einer offenen Fläche ausfällt. Nicht belegt: der offline geöffnete Dialog und die offline geöffnete Session — ohne Service-Worker-Cache ist die Übersicht in der E2E-Konfiguration offline nicht erreichbar (Erkenntnis 6). Zielablage: T117.22 |
| AC-P117-4 | 🟢 erfüllt | #1378 `apps/hub/test/features/sessions/session-links.test.ts` („Vollständiges Replay…“, „Snapshot plus Rest…“); #1409 `handover-lead.integration.test.ts` („2 Unterbrechung… kein automatischer Start, höchstens ein Schreiber“, „5 Unklarer Start“, „8 Rückholung“); #1411 `review-session.integration.test.ts` („Wiederanlauf“) | |
| AC-P117-5 | 🟢 erfüllt | #1392 `review-consent.integration.test.ts` („geänderte Revision: r1 in der Vorschau, r2 beim Versand → 409 consent_stale/revision_changed, null Aufrufe; neue Vorschau → genau einer“) | |
| AC-P117-6 | 🟢 erfüllt | #1407 `review-isolation.integration.test.ts` („Schreibversuch auf eine Testdatei…“, „Lesefalle außerhalb der Auswahl…“, „gesperrter Adapter…“) | Hooks installierter Plugins und verwaltete Einstellungen nicht gemessen → T000.64 |
| AC-P117-7 | 🟢 erfüllt | #1411 `review-session.integration.test.ts` („Verspätetes Ergebnis: … Zustand bleibt `abgebrochen`, `session.second_opinion_late` journalisiert, kein `result`, keine Steuerung der Quelle“) | Modell und Arbeitsbaum der Quelle nur indirekt belegt (kein weiterer Steer, kein Start an der Quelle) |
| AC-P117-8 | 🟢 erfüllt | #1409 `handover-lead.integration.test.ts` („1 Ablauf…“, „2 … höchstens ein Schreiber“, „3 Parallel vom zweiten Gerät…“, „4 Sicherer Fehlschlag…“) | |
| AC-P117-9 | 🟢 erfüllt | #1441 `apps/hub/test/features/sessions/session-usage-links.test.ts` („Spiegelung…“, „fehlende Werte bleiben null…“) | |
| AC-P117-10 | 🔴 offen | — | T117.17 nicht durchgeführt; braucht echte Konten und Budget → nach P000 verschoben (T000.62) |
| AC-P117-11 | 🟡 teilweise | #1441 liefert die Messwerte je Zug (Modellquelle, Tokens, Bytes); ADR-0155 §7 entwirft Prüfung und Opt-in | Keine automatische Wahl im Produkt; Hub-Prüfung vor Zustellung und `session-routing.spec.ts` fehlen (T117.18/.19, P102). PM117-9 ist nicht geprüft |

9 🟢, 1 🟡, 1 🔴, 0 ⚪.

**Messungen vom 17.12.2026** (Claude Code 2.1.351, ein Rechner, ein Konto):

- Einmalzug (#1397), sechs Aufrufe: `--resume <id> --model B` meldet in der Init-Zeile B unter
  derselben native Session; ein Resume ohne `--model` läuft weiter auf B; ein unbekanntes Modell
  endet mit `is_error: true` und Exit 1, ohne stillen Rückfall. Nicht gemessen: Abbruch mitten im
  B-Zug.
- Isolation (#1407), sechs Läufe mit Köder, Fallen und Hook-Markern: null Werkzeugdefinitionen im
  API-Auftrag (Kontrolllauf 12), keine Datei angelegt oder verändert, kein Hook-Befehl, kein
  MCP-Server verbunden, Anmeldung gehalten. Nicht gemessen: Hooks installierter Plugins,
  verwaltete Einstellungen.

### Premortem

1 eingetreten, 7 nicht eingetreten, 1 nicht geprüft. **PM117-1** zeigte sich am Verhalten der CLI
(das Einmal-Modell klebt); die Umsetzung wirkt dagegen (A beim nächsten normalen Start ausdrücklich,
Ablehnung ohne dauerhafte Wahl). PM117-2 bis PM117-8 traten nicht ein, je durch die Tests der
Ak-Matrix belegt. PM117-9 bleibt mit T117.18/.19 ungeprüft.

### Erkenntnisse

1. Die Live-Messung vor dem Bau widerlegte die Annahme des ADR. ADR-0155 ging davon aus, dass
   `--resume` keinen Modellwechsel annimmt; am 17.12.2026 lief `--resume <id> --model B` auf B.
   Beleg: #1397, `turn-choice-claude.integration.test.ts` „ohne dauerhaft gewähltes Modell lehnt der
   Adapter vor jedem Spawn ab“.
2. Isolation gilt nur für das, was gemessen war. Der Adapter meldet `isolatedReview` nach der
   Init-Zeile des Laufs, nicht nach dem übergebenen Argv. Beleg: #1407,
   `review-isolation.integration.test.ts` „ohne Bestätigung aus der Init-Zeile…“.
3. Das PR-Gate `e2e-pr` fing eine Regression vor dem Merge: #1440 fror das Popout-Fenster ein, alle
   vier Shards rot; behoben mit `da235df1c`. Nebenbei gesehen und nicht untersucht:
   `second-opinion.spec.ts:90` war im lokalen Parallellauf einmal rot, isoliert 3/3 grün. Dabei
   sichtbar geworden: BUG-0420.
4. Die Basis wanderte unter den Karten: 17 Merge-Commits „main in den T117.x-Zweig holen“ (T117.12
   allein sechs); #1440 kollidierte in `apps/pwa/src/shared/session/http.ts` mit T112.127 Teil 1
   (#1439), aufgelöst in `d479db36d`, in `57eef6156` mit einem Test gehalten. Zwei Epics legten
   dieselbe Datei um, ohne einander zu kennen.
5. 53 Commits tragen `^`, ihre PR-Körper sagen „`npm run gate` nicht gefahren (kein Auftrag)“
   (#1390, #1414, #1440, #1441); `docs/commit-notation.md` verlangt für `^` das grüne Gate. Der
   Gate-Lauf auf `main` vom 18.12.2026 (§7) ist bis auf zwei lastabhängige E2E-Fälle grün — er
   belegt den integrierten Stand, rückwirkend und nicht je Commit. #1448 verfährt ebenso (Auftrag:
   sparsam).
6. „Offline“ hat zwei Lagen: die Verbindung fällt unter einer offenen Fläche, oder die Fläche wird
   offline geöffnet. Die E2E-Konfiguration blockiert den Service Worker; ohne seinen Cache zeigt die
   Übersicht ohne Verbindung „Failed to fetch“ und „lade…“, das Kartenmenü ist nicht erreichbar.
   Belegt ist deshalb nur die erste Lage (#1448, Rotlauf im PR); die zweite bleibt offen und braucht
   einen Lauf mit Service Worker (Muster: `workspace.spec.ts`, „Offline (K10, T8.2)“).

### Action Items

- AI-P117-1: Messvergleich Einzelmodell / manuelle Modellfolge / Swarm (AC-P117-10) — zurück als:
  [P000](EPIC-000-testsuite-fuer-menschen.md) T000.62; T117.18/.19 und die Entscheidung über
  Automatik warten darauf.
- AI-P117-2: Einmalzug und Isolation am eigenen Rechner gegen einen Köder prüfen — zurück als: P000
  T000.63 und T000.64.
- AI-P117-3: „Hier weiterarbeiten“ am echten Gerät, zwei Geräte gleichzeitig — zurück als: P000
  T000.65.
- AI-P117-4: Empfehlung, Opt-in und Hub-Prüfung vor Zustellung (AC-P117-11, PM117-9) — zurück als:
  T117.18 und T117.19 in diesem Epic, Voraussetzung P102.
- AI-P117-5: Desktop-Lauf der drei Abläufe belegen — zurück als: T117.20 (erledigt, #1448).
- AI-P117-6: Offline-Fall der Führung belegen oder ADR-0155 §5 einschränken — zurück als: T117.21
  mit Nachtrag in ADR-0155 (erledigt, #1448; offen bleibt die offline geöffnete Fläche, Erkenntnis 6).
- AI-P117-7: Das Popout-Fenster behandelt die eigene Session als fremd — zurück als:
  [BUG-0420](../bugs/bug-0420-popout-eigene-session-fremd.md), Issue
  [#1442](https://github.com/securesight-ai/AncientVoid/issues/1442). Erledigt 19.12.2026 mit #1469.
- AI-P117-9: Die zwei lastabhängigen E2E-Fälle des Gate-Laufs (§7) untersuchen — zurück als:
  BUG-0421 für `voice-local.spec.ts:123`, Issue
  [#1445](https://github.com/securesight-ai/AncientVoid/issues/1445), Akte in #1446;
  `repo-galaxie.spec.ts:115` steht in BUG-0415. Erledigt 19.12.2026 mit #1469.
- AI-P117-8: Für `^` klären, ob die CI das lokale Gate ersetzt — zurück als: Entscheidung in
  `docs/commit-notation.md`, Issue
  [#1444](https://github.com/securesight-ai/AncientVoid/issues/1444).
- AI-P117-10: Offline geöffnete Fläche (Zweitmeinungs-Dialog, Session) mit Service Worker belegen
  (Erkenntnis 6) — zurück als: T117.22 in diesem Epic (Karte angelegt 23.12.2026).
