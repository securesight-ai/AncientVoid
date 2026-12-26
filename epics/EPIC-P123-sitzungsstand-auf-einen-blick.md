# EPIC-P123 — Sitzungsstand auf einen Blick: Arbeit aus Git und Forge, Hintergrundläufe sichtbar

**Status:** abgeschlossen 26.12.2026 (Code + automatisierte Tests grün; ADR-0160 und ADR-0165 auf ausdrücklichen Nutzerauftrag angenommen; Sichtprüfung am Handy nach P000 verschoben, T000.73) — Abschlussvermerk §7: das volle `npm run gate` ist auf `main` (`e9b809289`) vorbestehend rot (177 Typecheck-Fehler im P124-Zugangsfeature, 118 `check:arch`-Verstöße), unabhängig von diesem Epic; verifiziert wurden die gezielten Tests (37) und die E2E-Spec `session-stand.spec.ts` (5 passed), `check:architektur`, `lint`, `check:epics`, `check:i18n` grün · **Phase:** P123 · **Dauer:** grob 9–12 Entwicklungstage, ohne Messung geschätzt · **Tracker:** [#1687](https://github.com/securesight-ai/AncientVoid/issues/1687).
**Abhängigkeit:** fachlich keine offene. Herkunft ist die Retro von
[P114](EPIC-P114-sitzungsregeln-skill-vorschlaege.md) (AI-P114-3). Gebaut wird
auf dem Nebenstatus ([ADR-0157](../docs/adr/0157-session-nebenstatus.md)), dem
Aktivitätsregister ([ADR-0074](../docs/adr/0074-session-aktivitaetsregister.md))
und der Forge-Anbindung von P37
([ADR-0056](../docs/adr/0056-forge-modul-gitlab-im-session-kontext.md)). Vor
T123.5 die Dateien der Session-Oberfläche gegen
[P117](EPIC-P117-multi-modell-sessions.md) und
[P119](EPIC-P119-session-oberflaeche-platz-reiter-browser.md) abgleichen. Erst
nach erneutem Startcheck beginnen.

Startcheck für die Planung (23.12.2026): Basis `main ad04a7ad5`, keine offenen
PRs, P123 als Nummer frei. Neun Sessions im Hub, drei in Arbeit; keine mit
Bezug zu Sitzungsstand, Nebenstatus oder Forge erkennbar. Keine PRs
übernommen. Vor Baubeginn Liste und Worktrees erneut prüfen.

## 1. Ziel

Ich öffne die Liste oder die Projektansicht und sehe ohne Öffnen einer
Session, wo ihre Arbeit steht: ob sie blockiert ist, arbeitet, unfertig oder
erledigt ist. Ich sehe auch, ob im Hintergrund noch ein Lauf, ein Job oder ein
Test arbeitet, auch wenn der Agent schon geantwortet hat. Jede abgeleitete
Angabe sagt, woher sie stammt und wie alt sie ist.

Anlass ist T114.10: „Wartet auf dich“ stimmte bei zwei von fünf Sessions nicht
mehr, weil die Arbeit schon gemergt war. Bei fünf von neun wich der Zeitpunkt
der letzten Änderung von der letzten Aktivität ab. Ein Verweis zeigte auf
einen Arbeitsordner, den es nicht mehr gibt.

## 2. Scope

**In:**

- Arbeitsstand je Session aus Git: nicht committete Änderungen, Commits vor
  und hinter `main`, fehlender Arbeitsordner.
- PR-Zustand je Sitzungszweig: offen, CI läuft, grün, rot, gemergt.
- Ein Etikett in fünf Gruppen, Zähler je Gruppe in der Projektansicht,
  Sortierung mit Blockiert zuerst.
- „Erledigt“, von einem Menschen gesetzt und entfernt.
- Hintergrundläufe, die der Harness kennt, im Register; in Liste,
  Projektansicht, Hosts-Ansicht, Handy-Karte und Session-Kopf mit Name und
  Laufzeit.
- Prüfung des Etiketts an mindestens zehn echten Sessions.

**Außerhalb:**

- Kein automatisches „erledigt“. „Gemergt“ bleibt Messwert.
- Keine Wertung der Arbeit und kein Vorschlag für den nächsten Schritt.
- Kein Forge-Reiter für GitHub. Er bleibt, wie in
  [ADR-0094](../docs/adr/0094-issue-session-bridge-outbound-poll.md)
  ausgeklammert.
- Kein Raten aus Prozessbäumen, systemd oder Text des Agenten (ADR-0074).
- Kein Zustand für Projekte ohne Git oder Forge. Sie zeigen „unbekannt“.
- Die Hauptliste bleibt nach letzter Aktivität sortiert.

## 3. Design-Details

### Stand heute (`main ad04a7ad5`)

- Ausführungszustand: `SessionStatus` in
  `packages/contracts/src/sessions/session.ts`. Die Karte zeigt ihn als Punkt
  (`StatusDot` in `apps/pwa/src/features/overview/presentation/SessionRow.tsx`).
- Git je Session, nur auf Abruf: nicht committete Änderungen (`CheckoutZustand`)
  und Commits vor und hinter `main` (`MainSyncMessung`) in
  `apps/hub/src/features/sessions/application/workspace-ports.ts`. Die Liste
  `GET /api/sessions` führt beides nicht.
- Forge: GitLab über lokales `glab` und eine Verknüpfung je Session
  (`ForgeJournal` in `apps/hub/src/features/forge/application/ports.ts`).
  GitHub liefert bisher nur die Token-Datei für Issue-Brücke und
  Actions-Anzeige (`forge.github.tokenFile`); die Fläche `github` öffnet extern
  (`apps/hub/src/features/vcs/domain/surfaces.ts`). Einen PR-Zustand je
  Sitzungszweig gibt es nicht.
- Von Hand: archiviert, angeheftet, Titel (`titleSource`). Ein „erledigt“
  fehlt.
- Hintergrundarbeit: Register je Session (ADR-0074), Ereignisse
  `session.activity_begin` und `session.activity_end`,
  `hubctl activity <session> <id> run` mit Herzschlag alle 20 s und Frist 90 s
  (`packages/contracts/src/sessions/activity.ts`, `apps/hubctl/src/activity.ts`).
  Die Liste trägt den Nebenstatus `sideStatus` (ADR-0157). Marke auf Karte und
  Session-Kopf (`SideMarks.tsx`), Sektion „Nebenläufe“, Hinweis im Chat
  (Funktionsinventar S71 und S92).
- Projektansicht: `ProjectsView.tsx` zeigt Name, Pfad, Zweig und Zahl der
  Sessions. Kein Zustand, keine Sortierung.

### Drei Fakten, ein Etikett

| Fakt | Werte | Quelle |
|---|---|---|
| Ausführung | arbeitet, Freigabe nötig, bereit, geparkt, beendet, Fehler, unterbrochen | Hub |
| Arbeit | nichts, nicht committet, ohne PR, PR offen (CI läuft, grün, rot), gemergt, Arbeitsordner fehlt, unbekannt | Git und Forge |
| Hintergrund | Zahl und Name der offenen Läufe | Register |

**Ein Etikett. Der erste Treffer gewinnt.**

| Rang | Gruppe | Etikett | Bedingung |
|---|---|---|---|
| 1 | Blockiert | Freigabe nötig | Ausführung wartet auf Freigabe |
| 2 | Blockiert | Arbeitsordner fehlt | Arbeitsordner weg, Session nicht beendet |
| 3 | Blockiert | Fehler | Ausführung mit Fehler oder unterbrochen |
| 4 | Läuft | arbeitet | Zug läuft oder das Register ist nicht leer; dahinter Zahl und Name der Hintergrundläufe |
| 5 | Fertig | erledigt | von Mensch gesetzt; verdrängt die Ränge 6 bis 10 |
| 6 | Blockiert | CI rot | kein Zug, PR offen, Checks fehlgeschlagen |
| 7 | Unfertig | ohne PR | eigene Commits, kein PR |
| 8 | Unfertig | PR offen | PR offen, CI läuft oder ist grün |
| 9 | Unfertig | nicht committet | Änderungen nur im Arbeitsordner |
| 10 | Fertig | gemergt | letzter PR gemergt |
| 11 | Still | bereit | nichts davon |

Regeln dazu:

- Jede abgeleitete Angabe trägt Quelle und Alter. Was nicht messbar ist,
  heißt „unbekannt“, nie 0 und nie „fertig“.
- „Gemergt“ setzt die Forge, nicht Git. Ein Zweig ohne eigene Commits kann
  auch verworfen sein.
- Sobald ein offener PR existiert, ist sein Titel das Thema der Session. Der
  erste Auftrag bleibt lesbar (`originIntent`).
- Die Faktenzeile unter dem Etikett zeigt die Zahlen: geänderte Dateien,
  Commits vor `main`, PR-Nummer, CI-Zustand und Alter der Messung.

### Entscheidung 1 (Nutzer, 23.12.2026): „Erledigt“ setzt der Mensch

Eine Session kann mehrere PRs tragen, ein Epic mehrere Sessions. Darum setzt
ein Merge kein „erledigt“.

- „Erledigt“ ist ein Zustand an der Session mit Ereignis im Journal und
  Eintrag im Snapshot (K7), Route neben `/api/sessions/:id/archive` in
  `apps/hub/src/features/sessions/presentation/session-mutate.routes.ts`.
- Setzen und entfernen geht nur mit Menschen-Token. Agenten-Token bleiben
  lesend.
- Ein neuer Auftrag in der Session hebt „erledigt“ auf.
- „Erledigt“ und „Erledigt aufheben“ stehen im Kartenmenü und im Session-Kopf.

### Entscheidung 2 (Nutzer, 23.12.2026): Projektansicht zählt und sortiert

- Jede Projektkarte zeigt Zähler je Gruppe, zum Beispiel
  „1 blockiert · 2 unfertig · 3 erledigt“. „Bereit“ wird nicht gezählt.
- Darunter die Titel der blockierten Sessions, höchstens drei, sonst die Zahl.
- Die Projektansicht sortiert die Projektkarten nach der höchsten Gruppe
  ihrer Sessions: Blockiert, Läuft, Unfertig, Fertig, Still. Innerhalb einer
  Gruppe nach letzter Aktivität.

### Entscheidung 3 (Nutzer, 23.12.2026): So liest der Hub den PR-Zustand

Der Nutzer entschied: der Weg, der am meisten Sinn ergibt und am flexibelsten
ist. Vier Regeln:

1. **Der Host kommt aus der Arbeitskopie.** Der Hub liest `origin` der
   Session (`ForgeGit.remoteUrl`, `parseRemoteUrl`). Nichts wird je Projekt
   konfiguriert; ein neuer Forge-Host braucht keinen Eintrag.
2. **Je Host ein Leser hinter einem Hafen.** GitHub: die vorhandene
   Token-Datei `forge.github.tokenFile` über den vorhandenen GitHub-Zugang.
   Fehlt sie, das lokal angemeldete `gh` des Betriebsnutzers, falls
   vorhanden; derselbe Weg, den GitLab mit `glab` geht. GitLab: der bestehende
   Weg über `glab` und die Verknüpfung der Session. Anderer Host:
   „unbekannt, Forge nicht angebunden“.
3. **Zuordnung über den Kopfzweig** (`ForgeGit.currentBranch`). Ein
   losgelöster Kopf hat keinen Zweig und bleibt „unbekannt“. Mehrere PRs am
   Zweig: der offene zuerst, sonst der neueste.
4. **Nur lesen, kurz gepuffert, Fehler sichtbar.** Der Hub schreibt nie am
   Forge. Angezeigt wird der letzte gute Wert mit Alter; bei Fehler seine
   Klasse. Abfrage höchstens alle 60 s je Zweig und nur für Sessions, die
   nicht archiviert sind und einen eigenen Zweig oder eigene Commits haben.

Lesen braucht je nach Weg ein Token oder ein angemeldetes CLI auf dem
Rechner des Hubs. Fehlt beides, bleibt „unbekannt“ mit Grund.

### Hintergrundläufe: was fehlt

Der Nutzer sieht Läufe, Jobs und Tests im Hintergrund nicht immer. Vier
Ursachen, belegt am Code:

1. **Nur gemeldete Arbeit ist sichtbar.** Das Register kennt zwei Meldewege
   (ADR-0074): den Adapter und `hubctl activity`. Der Claude-Adapter meldet
   nur Subagenten (`packages/adapters/claude/src/runtime.ts:238`). Der
   ACP-Adapter, über den omp-Sessions laufen, meldet nur Zug-Werkzeuge
   (`packages/adapters/acp/src/sessions.ts:57`). Hintergrund-Shells und
   Hintergrundjobs des Harness bleiben draußen. `hubctl activity` braucht
   `ANCIENTVOID_TOKEN` im Agentenprozess (`apps/hubctl/src/api.ts:4`); der Hub
   reicht es nicht, einziger Setter ist
   `apps/hub/src/features/runs/application/evaluation-launcher.ts:128`.
   Folge: Die Session meldet „bereit“, während ein Test läuft. Beispiel ist
   die Session dieses Entwurfs (Adapter `omp`, 20. bis 23.12.2026): Messreihe,
   Gate-Läufe und Wächter liefen als Harness-Hintergrundjobs, keiner im
   Register.
2. **Nicht in jeder Ansicht.** Die Marke steht auf Karte
   (`apps/pwa/src/features/overview/presentation/SessionRow.tsx:139`) und
   Session-Kopf
   (`apps/pwa/src/features/session/presentation/SessionTopbar.tsx:80`).
   `ProjectsView.tsx`, `HostsView.tsx` und `app/windows/phone-card.ts` zeigen
   nichts.
3. **Name unlesbar.** Das Label ist Rohtext bis 160 Zeichen: beim Provider
   Befehl oder Beschreibung, bei `hubctl` die Job-ID.
4. **Ende und Unterbrechung.** Aus dem Code gelesen, nicht gefahren:
   „Running“ wird nur in `working`, `idle` und `waiting_approval` angenommen
   (`SessionActivities.report`); nach `interrupted` fällt ein noch laufender
   Job nach 90 s auf „fehlgeschlagen“ (`expire`). Sichtbar wird nur das Ende
   des letzten Jobs (`closeIfLast`). T123.1 klärt beides mit Tests.

### Bestandsaufnahme Hintergrundläufe (T123.1, 24.12.2026)

Am Code von `main eb42f7101` mit Tests festgehalten, ohne Produktcode zu
ändern. Alle genannten Tests sind grün; einer steht bewusst als `it.fails`
im Repo (siehe unten).

| Fall | Landet heute im Register | Beleg |
|---|---|---|
| Hintergrund-Shell in Claude Code | ja: `task:<Kennung>`, Art „agent“, Name ist die Befehlszeile. So am Live-Hub gesehen am 23.12.2026 (Claude Code 2.1.353) | `packages/adapters/claude/test/activity-report.test.ts` |
| Subagent in Claude Code | ja: Art „agent“, Name ist die Beschreibung | dieselbe Datei |
| Hintergrundjob einer omp-Session (ACP-Strom) | nein. Der Adapter liest nur `tool_call` und `tool_call_update` als „tool“; ein Ergebnis, das nach dem Zug kommt, ist Text ohne Eintrag | `packages/adapters/acp/test/activity-report.test.ts` |
| `hubctl activity <session> <id> run` | ja: „job“ mit Herzschlag alle 20 s und Frist 90 s, Start und Ende je Austrittscode | `apps/hubctl/test/activity.integration.test.ts`, `apps/hub/test/features/sessions/activity-register.test.ts` |
| `nohup` oder tmux neben dem Zug | nein. Kein Meldeweg kennt sie, und das Register rät nicht aus Prozessen (ADR-0074) | die zwei Nahtstellen in ADR-0074; am ACP-Test sichtbar, dessen Hintergrundprozess keinen Eintrag hinterlässt |

Am Claude-Adapter kommen zwei weitere Feststellungen dazu: Eine Aufgabe, die
nur als `task_updated` endet (zum Beispiel abgebrochen), bleibt offen und
fällt nach der Frist auf „fehlgeschlagen“. Ein Werkzeugaufruf im Zug meldet
keine Arbeit.

**Ende und Unterbrechung**
(`apps/hub/test/features/sessions/activity-register-interrupted.test.ts`):

1. „Running“ nimmt das Register nur an einer arbeitenden, bereiten oder
   wartenden Session an. An einer unterbrochenen Session ist auch der
   Herzschlag einer schon geführten Arbeit abgewiesen. Der Job fällt nach
   90 s auf „fehlgeschlagen“, und `session.recovery_blocked` hält die
   Wiederaufnahme auf, obwohl der Job läuft und sich meldet. Der Test
   `ein laufender Job übersteht die Unterbrechung, solange er sich meldet`
   steht dafür als `it.fails`; T123.6 macht ihn grün.
2. Nur das Ende des letzten offenen Jobs schließt den Lauf. Ein Job mit
   Fehler beendet ihn nicht; im Journal stehen beide Ende-Meldungen, den Zug
   schließt die letzte mit `code: 0`. An einer laufenden Session ohne
   Lebenszeichen fällt ein Job nach der Frist auf „fehlgeschlagen“, und die
   Session auf „Fehler“.

### Prüfung des Etiketts an echten Sessions (T123.9, 25.12.2026)

Wie T114.10 von Hand gehalten: die 14 Sessions des laufenden Hubs am
Prüfstand, das Etikett aus dem Messweg des Hubs (`WorkStateEngine`,
`PullRequestReader` mit `gh`, `deriveSessionStand`) gegen plain Git
(`status --porcelain`, `rev-list --left-right --count`,
`merge-base --is-ancestor`) und das Forge (`gh pr list --head`). Der laufende
Hub liefert `stand` noch nicht, sein Stand ist älter als #1737 — deshalb
offline mit dem Code von `main`.

| Session (Adapter, Zustand) | Git, von Hand | Forge, von Hand | Etikett | Urteil |
|---|---|---|---|---|
| `bed9afc3` (omp, parkt) | eigener Zweig, sauber, 0 vor / 27 hinter `main` | kein PR | bereit | ✓ |
| `054a9fda` (pi, ruhig) | sauber, 0 vor / 12 hinter `main` | PR #1753 gemergt | gemergt | ✓ |
| `bfb17829` (omp, arbeitet) | losgelöster Kopf, 36 hinter `main`, ein Ordner unversioniert | kein Zweig, nicht gelesen | arbeitet | ✓ |
| `e4fc1e41` (codex, gestoppt) | sauber, 0 vor / 36 hinter `master` | kein PR | bereit | ✓ |
| `3d315177` (omp, ruhig) | 16 Dateien nicht committet | kein Remote | nicht committet | ✓ |
| `dd31a162` (claude, ruhig) | sauber, kein Hauptzweig des Ferns | `origin` ist der Vermittler, nicht lesbar | unbekannt | ✓ ehrlich, Lücke [#1758](https://github.com/securesight-ai/AncientVoid/issues/1758) |
| acht archivierte Sessions | nicht gemessen (ADR-0160 Regel 7) | nicht gemessen | unbekannt, eine „Fehler“ | ✓ nach Regel, Beobachtung [#1759](https://github.com/securesight-ai/AncientVoid/issues/1759) |

Vor der Regel für Archivierte direkt an Git gemessen, stimmten auch die acht:
dreimal „Arbeitsordner fehlt“ (der Ordner ist aufgeräumt), viermal
„nicht committet“ (1, 2, 178 und 180 Dateien), einmal „ohne PR“ (drei eigene
Commits ohne PR). Die Zähler der Projektansicht stimmten mit dem Bild
überein: blockiert 0, in Arbeit 1, unfertig 1, erledigt 1.

**Ein Fund, behoben.** `bfb17829` zeigte vor der Korrektur „725 vor main“:
Ein losgelöster Kopf zählte gegen die Sitzungsbasis und nahm die Commits von
`main` als eigene. Seit der Korrektur zählt er mit bekanntem Hauptzweig
gegen ihn ([ADR-0160](../docs/adr/0160-sitzungsstand-arbeitsstand-aus-git.md),
Ergänzung T123.9, [BUG-0466](../bugs/bug-0466-losgeloester-kopf-zaehlt-commits-von-main-als-eigene.md)).
Die drei Fälle „T123.9:“ in `work-state-engine.test.ts` waren ohne sie rot;
am echten Ordner misst sie 0 vor, 36 hinter `main` — wie von Hand.

**Zwei Lücken, nicht gebaut.** [#1758](https://github.com/securesight-ai/AncientVoid/issues/1758):
Repositories, deren `origin` der Vermittler ist, bekommen keinen PR-Zustand
— der Host der Arbeitskopie ist `127.0.0.1`; die Vermittler-Regel
`gitlab-api` erlaubt auch von Hand keinen Abruf der Merge-Requests.
[#1759](https://github.com/securesight-ai/AncientVoid/issues/1759): Archivierte
Sessions tragen weiter ein Etikett. Beides ist eine Entscheidung des Nutzers.

### Verbindliche Regeln für die Umsetzung

1. **Eine Wahrheit im Hub.** Arbeitsstand, PR-Zustand und Etikett leitet der
   Hub ab, in einer reinen Funktion ohne Nebenwirkungen (Vorbild
   `deriveSideStatus` in `packages/contracts/src/sessions/side-status.ts`),
   und liefert sie mit der Liste. Die PWA zeigt, sie rät nichts.
2. **Vertrag additiv, mit ADR.** Neue Felder in `@ancientvoid/contracts`
   gehören in ein ADR. Am 23.12.2026 ist 0159 die nächste freie Nummer.
3. **Kleine Listenzeile (K5).** Arbeitsstand als Kurzform, PR-Titel bis 200
   Zeichen, keine Commit- oder Dateilisten in der Liste. Details über eine
   eigene Route.
4. **Zustand mit Wiederherstellung (K7).** „Erledigt“ ist Zustand mit
   Ereignis und Snapshot. Abgeleitete Werte werden nicht gespeichert; gemessen
   wird neu.
5. **Unbekannt bleibt unbekannt.**
6. **Schreiben nur mit Menschen-Token.**
7. **Fehler sichtbar.** Eine misslungene Messung trägt ihre Fehlerklasse, wie
   heute `ForgeCacheEntry.staleError`.
8. **Nur Text.** PR-Titel, Commit-Texte und Job-Namen sind Daten: gerendert
   als Text, nie als Anweisung oder Auszeichnung (PRD §8.5).
9. **Schichten.** Hub nach
   [ADR-0146](../docs/adr/0146-feature-schichten-architektur.md): Messungen
   über die vorhandenen Häfen, Forge-Leser im Feature `forge`. PWA in
   `features/overview` und `features/session`.
10. **Spec je Fläche.** Jede neue Anzeige und jeder neue Ablauf kommt mit
    einer Spec in `e2e/specs/`.

## 4. Aufgaben

Reihenfolge T123.1 → T123.2 → T123.3 → T123.4 → T123.5. T123.6 und T123.7
können nach T123.1 parallel dazu laufen. T123.8 → T123.9 zum Schluss. Je
Aufgabe ein PR mit Bezug zu #1687, konkreten Testnamen und Befunden. Erst
abhaken, wenn die Nachweise vorliegen. Pfade beziehen sich auf den
Planungsstand und sind vor dem Edit zu prüfen.

- [x] **T123.1 Bestandsaufnahme Hintergrundläufe** (AC 12, 14).
  [PR #1734](https://github.com/securesight-ai/AncientVoid/pull/1734). Tabelle
  „Welche Arbeit landet heute im Register“ für fünf Fälle:
  Hintergrund-Shell in Claude Code, Subagent, Hintergrundjob einer
  omp-Session, `hubctl activity run`, `nohup` oder tmux. Beleg je Fall: ein
  Test oder eine aufgezeichnete, anonymisierte Stromaufzeichnung als Fixture
  (secret-gescannt). Die zwei Punkte aus „Ende und Unterbrechung“ mit je
  einem Test klären. T123.6 und T123.7 anhand der Ergebnisse hier schärfen.
  Kein Produktcode.
- [x] **T123.2 Arbeitsstand aus Git in der Liste** (K7, K8; AC 1, 2, 11).
  Additiver Vertrag in `packages/contracts/src/sessions/` und das ADR aus
  Regel 2. Der Hub leitet den Arbeitsstand ab aus `checkoutState`,
  `MainSyncMaschine.measure` und der Prüfung des Arbeitsordners;
  `GET /api/sessions` liefert ihn mit. Messung je Session höchstens alle 30 s
  und höchstens zwei gleichzeitig, nie wartend im Anfragepfad. Losgelöster
  Kopf: Eigene Commits zählen gegen die Basis der Session (`worktreeSha`).
  Tests in `apps/hub/test/features/sessions/`: kein Git, losgelöster Kopf,
  Arbeitsordner weg, mehr als fünf geänderte Dateien als Kurzform, 20
  Sessions mit langsamem Fake.
  [PR #1737](https://github.com/securesight-ai/AncientVoid/pull/1737),
  [ADR-0160](../docs/adr/0160-sitzungsstand-arbeitsstand-aus-git.md). Gemessen
  wird nicht über `checkoutState` und `MainSyncMaschine.measure` (erstere
  braucht eine Checkout-Kennung, letztere liefert nur `clean`), sondern über
  die neue `WorkStateEngine` mit denselben Git-Aufrufen; `SessionWorkStates`
  hält den Stand im Speicher, die Liste wartet nie. Die Fälle ohne Git,
  losgelöster Kopf und fehlender Arbeitsordner liegen bei der Maschine unter
  `apps/hub/test/features/workspace/`. Die Kurzform „5+“ ist Anzeige und
  kommt mit T123.5; der Vertrag zählt bis 500 und meldet `changedTruncated`.
- [x] **T123.3 PR-Zustand je Sitzungszweig** (K10; AC 3, 4). Ein Leser hinter
  einem Hafen in `apps/hub/src/features/forge/application/ports.ts`, nach den
  vier Regeln von Entscheidung 3. Zum Zustand gehören Titel, Nummer, CI (läuft,
  grün, rot) und Zeitpunkt der Messung. Gepuffert über `ForgeServiceApi.cached`.
  Tests mit Fake-Client, kein Cloud-Egress: Drossel, Zeitüberschreitung,
  geschlossen ohne Merge, drei PRs am Zweig, anderer Host.
  [PR #1743](https://github.com/securesight-ai/AncientVoid/pull/1743),
  [ADR-0163](../docs/adr/0163-pr-zustand-je-sitzungszweig.md). Vertrag
  `PullRequestState` (additiv, Feld `pullRequest` an Liste und Detail), Hafen
  `BranchPrReader` im Feature `forge` mit einem GitHub-Leser (`gh pr list`,
  reine argv-Übergabe, Zeitlimit 15 s) und einem GitLab-Leser auf dem
  glab-Weg. Gemessen wird im Hintergrund über den Sampler, der aus
  `SessionWorkStates` (T123.2) verallgemeinert ist. Grenze: GitHub Enterprise
  und andere Hosts heißen „unbekannt, Forge nicht angebunden“. An echten
  Sessions noch nicht gegen den Forge geprüft (T123.9).
- [x] **T123.4 „Erledigt“ von Hand** (K7; AC 5, 8, 10). Ereignis, Snapshot
  und Route wie in Entscheidung 1. Tests: Neustart des Hubs, Agenten-Token
  abgewiesen, neuer Auftrag hebt auf, Archivieren lässt es unberührt.
  [PR #1735](https://github.com/securesight-ai/AncientVoid/pull/1735),
  [ADR-0162](../docs/adr/0162-erledigt-von-hand.md). `doneAt`/`doneBy` am
  Datensatz in der Tabelle `session_done` (Migration 48), Ereignisse
  `session.done_set`, `session.done_cleared`, `session.done_denied`, Route
  `POST /api/sessions/:id/done`. „Neuer Auftrag“ ist die Naht
  `SessionPrompt.emit`: jeder Prompt im Journal hebt auf, auch ein Steer mit
  Text; Parken, Freigaben und Hintergrundläufe heben nicht auf. Ein
  Agenten-Token erreicht die Route über die Policy `sessions.done` und wird
  dort abgewiesen, damit der Versuch ins Journal kommt. AC-P123-8 ist mit
  gemeldetem Hintergrundlauf nach Neustart belegt (`done.test.ts`); der Fall
  steht nicht in `session-manager.test.ts`, wie das AC ihn nennt.
- [x] **T123.5 Etikett, Gruppen und „Erledigt“ in der PWA** [PR #1748](https://github.com/securesight-ai/AncientVoid/pull/1748) (K10; AC 1, 2,
  5–7, 9). Reine Ableitung des Etiketts in
  `apps/pwa/src/features/overview/domain/`, ein Test je Tabellenzeile.
  `SessionRow.tsx` zeigt Etikett und Faktenzeile; offline den letzten Stand
  mit Zeitstempel. `ProjectsView.tsx` zeigt Zähler, blockierte Titel und die
  Sortierung. `app/windows/phone-card.ts` zeigt das Etikett. „Erledigt“ und
  „Erledigt aufheben“ im Kartenmenü und im Session-Kopf. Neue Spec
  `e2e/specs/session-stand.spec.ts`, Zeile im Funktionsinventar.
  Ergebnis 24.12.2026: **umgesetzt.** Die Ableitung liegt — anders als
  oben geplant, aber wie verbindliche Regel 1 es verlangt — im Hub:
  `deriveSessionStand` in `@ancientvoid/contracts`
  ([ADR-0165](../docs/adr/0165-sessionsetikett-aus-drei-fakten.md)), Feld
  `stand` an Liste und Detail; die PWA formt nur (Texte, Zähler,
  Sortierung). Ein Test je Tabellenzeile steht am Contract. Die Tabelle
  hat zwei Zeilen mehr bekommen: „unbekannt“ und erst danach „bereit“
  (AC-P123-2). `check:architektur` meldet rot, wenn die PWA ableitet
  (AC-P123-15). Nebenbefund behoben: Die erste PR-Messung lief vor der
  Git-Messung und wartete dann eine ganze Frist, eine neue Session mit
  eigenen Commits stand 60 s auf „unbekannt“.
- [x] **T123.6 Hintergrundarbeit melden** (AC 12). Adapter melden Arbeit, die
  ihr Harness kennt, als `job` (ADR-0074, erster Meldeweg): Hintergrund-Shells
  in Claude Code und Hintergrundjobs von omp. Grundlage sind die Fixtures aus
  T123.1. Die zwei Ergebnisse aus T123.1 beheben. Ändert sich `ActivityReport`,
  gehört es ins ADR von T123.2. Aus der Bestandsaufnahme: Der Herzschlag einer
  schon geführten Arbeit ist an einer unterbrochenen Session anzunehmen (der
  `it.fails`-Test wird grün); ein Ende nur über `task_updated` schließt die
  Aufgabe. Der ACP-Adapter liest heute nur `tool_call` und
  `tool_call_update`. Ob omp seine Hintergrundjobs im Strom meldet, klärt
  T123.6 an einer aufgezeichneten, anonymisierten Stromaufzeichnung; was der
  Strom nicht führt, bleibt bei T123.8.
  [PR #1736](https://github.com/securesight-ai/AncientVoid/pull/1736). Der Hub
  nimmt den Herzschlag einer schon geführten Arbeit in jedem Status an; der
  Claude-Adapter meldet `task_type: local_bash` als „job“, schließt ein Ende
  über `task_updated` (`patch.status`) und macht `task_*`-Meldungen ohne
  `task_id` oder mit unbekanntem Untertyp als `claude.unknown_task_event`
  sichtbar. Beleg: 397 von 397 `task_started`-Zeilen der Worker-Logs vom
  23.12.2026 tragen `task_type` (391 `local_bash`, 6 `local_agent`). omp
  meldet seine Hintergrundjobs NICHT im ACP-Strom, daher kein Produktcode für
  ACP und keine Fixture: Die Umrechnung in `session/update` kennt nur
  `message_*`, `tool_execution_*` und `todo_*`, es gibt neun `sessionUpdate`-
  Werte ohne Job, und eine in den Hintergrund geschobene Bash endet als
  `tool_call_update` mit `completed` und dem Hinweis „result arrives as
  follow-up“ (Fundstelle: `packages/coding-agent/src/tools/details/bash.ts`
  in `/usr/lib/oh-my-pi/bin/omp`, nur gelesen). Was T123.8 daraus macht,
  bleibt offen. `ActivityReport` ist unverändert.
- [x] **T123.7 Hintergrundläufe in allen Ansichten** [PR #1745](https://github.com/securesight-ai/AncientVoid/pull/1745) (K10; AC 13, 14). Die
  Karte sagt „arbeitet“ mit Zahl, Name und Laufzeit. Die Marke zusätzlich in
  `ProjectsView.tsx`, `HostsView.tsx` und `app/windows/phone-card.ts`. Name
  lesbar: erste Zeile, höchstens 60 Zeichen, der ganze Text als Tooltip;
  Herkunft (Harness, Agent) an der Marke. Ein beendeter Lauf bleibt mit
  Ergebnis und Dauer sichtbar, bis ein neuer beginnt; bei mehreren Läufen
  jedes Ergebnis, nicht nur das des letzten (Befund 2 aus T123.1).
  `e2e/specs/session-side-status.spec.ts` und `session-robustheit.spec.ts`
  erweitern, Inventar S71 und S92 nachziehen.
  Ergebnis 24.12.2026: **umgesetzt.** Beendete Läufe bleiben mit Ergebnis und
  Dauer bis zum nächsten Beginn stehen ([ADR-0161](../docs/adr/0161-hintergrundlaeufe-herkunft-und-ende.md)).
- [x] **T123.8 Meldeweg für Arbeit, die nur der Agent kennt** (AC-P123-13, 14).
  [ADR-0164](../docs/adr/0164-meldeweg-arbeit-die-nur-der-agent-kennt.md) vom
  24.12.2026, vom Eigentümer am 26.12.2026 angenommen. Umgesetzt: der Akteur
  `reporter` in der Policy-Tabelle (`reporter:<session>`, nur `sessions.activity`,
  nur `POST` auf dem Weg der eigenen Session); der Hub stellt den Zugang beim Start
  des Arbeitsprozesses aus und reicht ihn als `ANCIENTVOID_ACTIVITY_TOKEN`;
  Archivieren und Löschen widerrufen ihn; `hubctl activity` nimmt ihn, wenn
  `ANCIENTVOID_TOKEN` fehlt, und das gemeldete Kind sieht ihn nicht (`--keep-token`
  wie bisher). Die Meldung trägt die Herkunft „Agent“. Ein Zugang gilt über Züge
  hinweg, damit ein Hintergrundlauf den Zug überlebt, in dem er begann (Ergänzung
  im ADR). Tests, jeweils vor der Umsetzung rot:
  `packages/contracts/test/approvals/policy.test.ts`,
  `apps/hub/test/features/sessions/activity-reporter.integration.test.ts`,
  `apps/hub/test/features/identity/activity-reporter.test.ts`,
  `apps/hubctl/test/activity.integration.test.ts`. PR: siehe Statuszeile.
- [x] **T123.9 Prüfung und Dokumentation** [PR #1761](https://github.com/securesight-ai/AncientVoid/pull/1761) (AC 16). Etikett gegen Git und
  Forge an vierzehn echten Sessions, wie T114.10. Ergebnis als Tabelle
  hier im Epic (Abschnitt „Prüfung des Etiketts an echten Sessions“): ein
  Fund behoben, zwei Lücken als Issues. Funktionsinventar und Guide
  nachgezogen, Sichtprüfung am Handy als T000.73 an P000 übergeben.

## 5. Acceptance Criteria

- **AC-P123-1** Die Liste zeigt je Session das Etikett und die Faktenzeile
  mit Quelle und Alter. Beweis: `e2e/specs/session-stand.spec.ts`.
- **AC-P123-2** Wenn Git nichts hergibt (kein Git, losgelöster Kopf,
  Arbeitsordner weg), dann muss das Etikett „unbekannt“ oder
  „Arbeitsordner fehlt“ zeigen und nie „gemergt“ (← PM123-1). Beweis:
  Domain-Test in `apps/pwa/test/features/overview/` und Hub-Test.
- **AC-P123-3** Wenn die Forge nicht antwortet oder drosselt, dann muss der
  Hub den letzten Wert mit Alter und Fehlerklasse ausliefern und die Liste
  ohne Wartezeit beantworten (← PM123-2). Beweis: Hub-Test mit hängendem
  Fake-Client.
- **AC-P123-4** Wenn ein Zweig mehrere PRs hat, dann muss der offene PR
  gelten, sonst der neueste. Beweis: Hub-Test mit drei PRs am Zweig.
- **AC-P123-5** Wenn ein PR gemergt wird, dann darf „erledigt“ nicht gesetzt
  werden; nur ein Mensch setzt und entfernt es. Beweis: Routen-Test und Spec.
- **AC-P123-6** Wenn ein Projekt Sessions in mehreren Gruppen hat, dann muss
  seine Karte Zähler je Gruppe zeigen und die Projektansicht Blockiert zuerst
  sortieren. Beweis: `session-stand.spec.ts`.
- **AC-P123-7** Wenn der Hub nicht erreichbar ist, dann muss die PWA den
  letzten Stand mit Zeitstempel zeigen (K10) (← PM123-3). Beweis: Spec, Fall
  ohne Verbindung.
- **AC-P123-8** Wenn der Hub mit gesetztem „erledigt“ und gemeldetem
  Hintergrundlauf neu startet, dann muss nach der Wiederherstellung beides
  identisch dastehen und der Lauf genau einmal (K7) (← PM123-4). Beweis:
  `apps/hub/test/features/sessions/session-manager.test.ts`, Fall mit
  Neustart.
- **AC-P123-9** Wenn PR-Titel, Commit-Text oder Job-Name Auszeichnung oder
  Anweisungstext enthält, dann muss die PWA ihn als reinen Text zeigen
  (← PM123-5). Beweis: PWA-Unit-Test und Spec.
- **AC-P123-10** Wenn ein Agenten-Token „erledigt“ setzen will, dann muss der
  Hub es ablehnen und den Versuch ins Journal schreiben (← PM123-6). Beweis:
  Routen-Test.
- **AC-P123-11** Wenn 20 Sessions zu messen sind und ein Leser langsam ist,
  dann muss die Liste ohne Wartezeit antworten und höchstens zwei Messungen
  gleichzeitig laufen (K8) (← PM123-7). Beweis: Hub-Test.
- **AC-P123-12** Wenn ein Adapter eine unbekannte Form einer
  Hintergrundmeldung sieht, dann muss das als Ereignis sichtbar werden und
  nicht still verschwinden (← PM123-8). Beweis: Adapter-Unit-Test mit
  unbekannter Form.
- **AC-P123-13** Wenn eine Session ohne Zug Hintergrundläufe hat, dann muss
  sie in Liste, Projektansicht, Hosts-Ansicht und Handy-Karte „arbeitet“ mit
  Zahl, Name und Laufzeit zeigen. Beweis: `session-side-status.spec.ts`.
- **AC-P123-14** Wenn ein Hintergrundlauf endet oder fehlschlägt, dann muss
  sein Ergebnis an der Karte sichtbar bleiben, bis ein neuer beginnt. Beweis:
  `session-robustheit.spec.ts`.
- **AC-P123-15** Wenn die Ableitung in die PWA oder eine falsche Schicht
  wandert, dann muss die Prüfung rot melden (← PM123-9). Beweis:
  `npm run check:architektur` und `npm run check:arch`.
- **AC-P123-16** Das Etikett stimmt an mindestens zehn echten Sessions mit Git
  und Forge überein. Beweis: Tabelle in diesem Epic (T123.9).

## 6. Premortem

1. **PM123-1** Git hergibt nichts, das Etikett zeigt falsch „gemergt“ oder
   „bereit“. ⇒ Unbekannt bleibt unbekannt; Tests ohne Git und mit losem Kopf.
2. **PM123-2** Die Forge drosselt oder antwortet nicht, die Liste wird langsam
   und die Werte veraltet. ⇒ Nie im Anfragepfad messen, letzter Wert mit Alter
   und Fehlerklasse.
3. **PM123-3** Das Gerät ist offline, das Etikett fehlt. ⇒ Letzte Projektion
   mit Zeitstempel (K10).
4. **PM123-4** Der Hub startet neu, „erledigt“ geht verloren, ein
   Hintergrundlauf steht doppelt. ⇒ Ereignis und Snapshot (K7), Test mit
   Neustart.
5. **PM123-5** Titel, Commit oder Job-Name trägt Auszeichnung oder Anweisung.
   ⇒ Nur als Text rendern (PRD §8.5).
6. **PM123-6** Ein Agent setzt „erledigt“ selbst oder hält seine Session
   künstlich auf „arbeitet“. ⇒ Menschen-Token für „erledigt“, Herkunft an der
   Meldung, Ablehnung ins Journal.
7. **PM123-7** Zwanzig Sessions messen gleichzeitig, Git und Forge kommen
   nicht nach (K8). ⇒ Puffer und höchstens zwei Messungen gleichzeitig.
8. **PM123-8** Ein Harness ändert die Form seiner Hintergrundmeldung, der
   Adapter übersieht sie still. ⇒ Unbekannte Form wird Ereignis.
9. **PM123-9** Die Ableitung wandert in die PWA oder eine falsche Schicht.
   ⇒ `check:architektur` hält die Grenze.
10. **PM123-10** Planungsunsicherheit, kein Störfall: Ob die Harnesses ihre
    Hintergrundjobs im Strom melden, klärt T123.1. Ob „neuer Auftrag hebt
    erledigt auf“ so gewollt ist, prüft die Sichtprüfung in P000.

## 7. Definition of Done

- [x] Gezielte Tests (37) und E2E-Spec `session-stand.spec.ts` (5 passed) grün; jede neue Anzeige mit Spec in `e2e/specs/`. Das volle `npm run gate` ist auf `main` vorbestehend rot (177 Typecheck-Fehler P124-Zugang, 118 `check:arch`-Verstöße) — unabhängig von diesem Epic, als eigener Befund zu beheben; Nightly mit diesem Stand nach P000 verschoben.
- [x] ADR-0160 und ADR-0165 angenommen (26.12.2026, Nutzerauftrag); `npm run check:architektur` grün.
- [x] Funktionsinventar und Guide nachgezogen; Etikett, Zähler und
  „erledigt“ ohne Umweg erreichbar.
- [x] Etikett an mindestens zehn echten Sessions geprüft (Tabelle im Epic).
- [x] Alle PRs mit Bezug zu #1687 — #1737, #1743, #1735, #1748, #1736, #1745, #1761
  und #1785; live seit 26.12.2026, 21:06 CET (`b278d5879`). Die Meldung mit dem
  Zugang der Session ist am laufenden Hub gemessen: `hubctl activity … run` ohne
  Geräte-Token meldet Beginn und Ende, derselbe Zugang liest nichts (403).
  Sichtprüfung am Handy in P000 eingetragen (T000.73).
