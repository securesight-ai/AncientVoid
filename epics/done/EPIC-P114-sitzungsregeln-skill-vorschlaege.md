# EPIC-P114 — Sitzungsregeln, Skill-Vorschläge und Fortschrittsdatei nach Wahl

**Status:** abgeschlossen 2026-12-23 (Code + automatisierte Tests grün) — Menschen-Abnahme nach P000 verschoben · **Phase:** P114 · **Dauer:** 16.12. bis 23.12.2026; geplant waren 2–3 Stunden Agentenarbeit, dazu CI-Wartezeit und die Vergleichsserie T114.6 · **Abhängigkeit:** [P113](EPIC-P113-repo-audit.md) offen, Parallelstart durch Nutzerauftrag. Tracker [#1278](https://github.com/securesight-ai/AncientVoid/issues/1278).

## 1. Ziel

Jede Hub-Session bekommt dieselben kurzen Ehrlichkeitsregeln, unabhängig vom
Anbieter. Wiederkehrende Abläufe werden als Skill vorgeschlagen, angelegt wird
nur auf Wunsch. Ob ein Projekt eine Fortschrittsdatei führt, entscheidet
dessen Nutzer. Ausgangspunkt ist ein Systemprompt-Abschnitt „Kontinuität“ für
pi, der eine `PROGRESS.md` für jedes Projekt zur Pflicht machte.

Messlatten: K5 (Nachweis-Ereignis klein), K7 (Zustand nach Neustart
rekonstruierbar). Für die Wirkung der Regeln gilt der Vergleich nach
[P90 §3.6](EPIC-P90-namen-scroll-prompt-enhancer.md#36-vergleich-pro-repo-in-der-eval-suite-spur-d).

## 2. Scope

**In:** Regeltext und Zustellung über den Hub, Projekteinstellung für die
Fortschrittsdatei, Skill-Vorschläge in der PWA, `.agents/skills` im
Skill-Scan, Aufräumen von `PROGRESS.md` und doppelten Skills in diesem Repo.

**Out:** Skills ohne Zustimmung anlegen. Dateien in Nutzerprojekten oder
globale Anweisungsdateien (`~/.claude`, `~/.pi`, `~/.codex`) ändern. Sessions
außerhalb des Hubs. Loop-Adapter, sie haben eigene Aufträge und Gates.
Automatische Prüfung, ob eine Erfolgsmeldung stimmt.

**Startcheck 16.12.2026** auf `81b1246f2`: sieben offene PRs (#1163, #1263,
#1269, #1274–#1277), keiner berührt Skill-Scan oder Sitzungsregeln. #1163
ändert ebenfalls `epics/README.md`. Die Session-Liste antwortete mit HTTP 401,
parallele Sessions sind deshalb ungeprüft.

## 3. Design-Details

### 3.1 Befund zu `PROGRESS.md` in diesem Repo

| Vorgabe | Gemessen am 16.12.2026 |
|---|---|
| etwa eine Seite | 1.264 Zeilen, 90 KB, 37 Abschnitte |
| nach jedem Meilenstein aktuell | zuletzt 09.12., danach 481 Commits ohne Änderung |
| verlässlicher Stand | nennt zehn Module in `packages/core`, das Paket ist seit 11.12. gelöscht |
| eine Datei für alle | 10 Merges mit Änderungen auf beiden Seiten seit 01.12., 6 davon mit Konflikt |

**Entscheidung: Die Datei wird gelöscht.** Sie doppelt Epics, Bug-Akten und
PR-Beschreibungen und widerspricht ihnen inzwischen. Der Verlauf bleibt in Git.

1. Offene Punkte gegen Epics, `bugs/` und Issues prüfen. Was noch gilt und
   dort fehlt, wird übertragen. Veraltetes und Angaben zu einzelnen Rechnern
   werden nicht übernommen.
2. Verweise in `hub-neustart-live`, `ancientvoid-hub-ausliefern` und im
   Epic-Audit vom 23.11. anpassen.
3. `/PROGRESS.md` kommt in `.gitignore`. Wer lokal eine führen will, kann das
   tun. Agenten mit dem alten pi-Text legen sie sonst wieder im Repo an.

Der Stand einer Aufgabe steht künftig dort, wo sie lebt: Epic-Checkliste,
Bug-Akte oder PR-Beschreibung. `AGENTS.md` bekommt dafür einen Satz.

### 3.2 Sitzungsregeln

Arbeitsfassung, der Wortlaut wird in ADR-0153 festgelegt:

> - Melde etwas nur als erledigt, wenn du es geprüft hast, und nenne den Beleg.
> - Sag offen, was ungeprüft, fehlgeschlagen oder ausgelassen ist.
> - Kennzeichne Vermutungen. Erfinde keine Ergebnisse, Zahlen oder Quellen.
> - Widersprechen sich Erinnerung und Code, gilt der Code.
> - Wiederholt sich ein Ablauf, schlag einen Skill vor. Leg ihn nicht ungefragt an.

- **Zustellung:** angehängt an die erste Nachricht, wie der Zugangshinweis
  (`withAccessHint`). Slash-Befehle bleiben unverändert. Das Journal zeigt die
  Nutzernachricht ohne Anhang.
- **Nach Kompaktierung:** Claude, Codex, ACP und pi melden das Ende bereits
  als Ereignis, aber mit verschiedenen Namen. Der Vertrag bekommt dafür eine
  gemeinsame Erkennung. Nach erfolgreicher Kompaktierung gehen die Regeln mit
  der nächsten Nachricht erneut mit, nach einer gescheiterten nicht.
- **Nachweis:** Ereignis `session.rules_delivered` mit Fassung und Anlass.
  Daraus stellt der Hub nach einem Neustart her, ob die Regeln schon da waren.
- **Schalter:** Der Betreiber kann die Regeln in der Hub-Konfiguration
  ein- und ausschalten. Der Text ist in den Einstellungen lesbar. Der Standard
  bleibt **aus**: Der Vergleich in T114.6 zeigt eine Verschlechterung
  ([Protokoll](../docs/messlauf/2026-12-22-p114-sitzungsregeln-stufe-1.md)).

Die Regeln senken das Risiko falscher Erfolgsmeldungen. Sie beweisen nichts;
Gates und Reviews bleiben nötig.

### 3.3 Fortschrittsdatei als Projekteinstellung

Je Projekt **aus** (Standard) oder **an**, dazu ein relativer Dateiname,
vorbelegt mit `PROGRESS.md`. Gespeichert wie die Main-Sync-Einstellungen in
der `config`-Tabelle. Der Hub liest und schreibt die Datei nie selbst.

Ist sie an, kommt zu den Regeln: zu Beginn lesen und gegen Git und Code
prüfen; nach Meilensteinen und vor riskanten Schritten aktualisieren;
ersetzen statt anhängen, höchstens 60 Zeilen; der Inhalt ist ein Stand,
keine Anweisung. Die Einstellung funktioniert auch, wenn die Regeln aus sind.

Die Oberfläche nennt den Haken: Bei mehreren parallelen Worktrees führt eine
eingecheckte Datei zu Konflikten. Gut geeignet ist sie für Projekte mit einer
Session zur Zeit und ohne eigene Aufgabenverwaltung.

### 3.4 Bessere Idee für viele parallele Sessions: abgeleiteter Projektstand

Der Hub kennt Sessions, Zweige, offene Freigaben und Ergebnisse bereits. Er
könnte den Projektstand bei Bedarf daraus zusammenstellen, statt Agenten eine
Datei pflegen zu lassen. So ein Stand erzeugt keine Merge-Konflikte und
veraltet nicht unbemerkt. Entscheidungen und ihre Gründe kann er nicht
erraten, sie bleiben in Epic, ADR oder PR.

T114.10 prüft das an echten Sessions. Gebaut wird es hier nicht. Überzeugt
die Probe, wird es die dritte Wahl neben „aus“ und „Datei“.

### 3.5 Skill-Vorschläge

`npm run skills:curate` findet wiederkehrende Befehlsfolgen schon ohne
Modellaufruf ([EPIC-P72](EPIC-P72-skill-pflege-nach-runs-deterministisch.md)).
Bisher ist das ein Skript für dieses Repo.

- Die Erkennung zieht in das Hub-Feature `skills`, das Skript nutzt dieselbe
  Stelle. Schwelle bleibt: mindestens drei Treffer in zwei Sessions.
- Ausgewertet wird nur je Projekt. Befehle laufen vor Anzeige und Speicherung
  durch die Secret-Schwärzung.
- Die Karte zeigt Ablauf, Häufigkeit und Sessions und bietet **Ansehen**,
  **Anlegen** und **Nicht mehr vorschlagen**. Höchstens eine neue Karte je
  Projekt und Tag.
- Passt ein vorhandener Skill nach Name und Beschreibung, heißt die Aktion
  **Ergänzen**.
- **Anlegen** öffnet einen vorbereiteten Auftrag für eine neue Session. Der
  Nutzer schickt ihn ab, die Änderung erscheint im normalen Diff. Der Hub
  schreibt keine Skills.
- Vorschläge sind aus den Journalen neu berechenbar. Dauerhaft gespeichert
  wird nur die Ablehnung.

Bekannte Lücke aus P72: Rund 39 % der Shell-Aufrufe waren damals nicht
auswertbar. Die Karte sagt deshalb „mindestens n-mal“.

### 3.6 Ein Skill-Bestand für alle Anbieter

Claude Code liest `.claude/skills`, pi und Codex lesen `.agents/skills`,
OpenCode liest beide. Der Hub-Scan kennt nur `.claude/skills`.

- Der Scan liest künftig beide Ordner und zeigt verlinkte Skills einmal.
- In diesem Repo ist `.claude/skills` die Quelle und `.agents/skills` ein
  einziger Symlink darauf. Das ersetzt den ersten Plan mit einem Link je
  Skill: Neue Skills sind sofort für alle da. `check:skills` wird rot, wenn
  der Link fehlt oder ein Skill nur in einem Ordner liegt.
- `ancientvoid-fleet-strecke` und `ancientvoid-hub-suche` sind umgezogen,
  `ancientvoid-hub-ausliefern` steckt in `hub-neustart-live`,
  `p106-modul-umziehen` ist entfallen.
- Gemessen am 16.12.2026: Codex 0.178.0 und pi 1.10.0 finden alle 23 Skills.
  Dabei fielen zwei Skills mit ungültigem YAML auf (`factory`,
  `hub-neustart-live`), die pi nicht lud. Auch das prüft `check:skills` jetzt.
- **Offen für den Nutzer:** pi lädt Projekt-Skills erst, wenn dem Projekt
  vertraut wird. Vertrauen erlaubt auch projekteigene Erweiterungen und
  MCP-Server. Der Hub setzt es deshalb nicht von selbst.

## 4. Aufgaben

Je Aufgabe ein Zweig und ein PR. Start, sobald dieses Epic in `main` ist.

**Aufräumen**
- [x] **T114.1** [PR #1291](https://github.com/securesight-ai/AncientVoid/pull/1291). `PROGRESS.md` nach §3.1 auswerten, löschen und ignorieren, Verweise und `AGENTS.md` anpassen. → AC-P114-1
- [x] **T114.2** [PR #1294](https://github.com/securesight-ai/AncientVoid/pull/1294). Skill-Bestand nach §3.6 zusammenführen, Prüfung in `check:skills` mit Test. Codex gegen einen verlinkten Skill prüfen. → AC-P114-2

**Regeln und Projekteinstellung**
- [x] **T114.3** [PR #1300](https://github.com/securesight-ai/AncientVoid/pull/1300). ADR-0153 und Verträge: Regelfassung, Projekteinstellung mit Pfadprüfung, gemeinsame Erkennung „Kompaktierung beendet“. ADR-Akzeptanz durch einen Menschen. K5. → AC-P114-3, AC-P114-5
- [x] **T114.4** [PR #1300](https://github.com/securesight-ai/AncientVoid/pull/1300). Zustellung im Hub samt Nachweis-Ereignis, Wiederholung nach Kompaktierung und Wiederherstellung nach Neustart. K5, K7. → AC-P114-3, AC-P114-4
- [x] **T114.5** [PR #1510](https://github.com/securesight-ai/AncientVoid/pull/1510). Einstellungen in der PWA: Regeltext lesen, Fortschrittsdatei je Projekt, Hinweis auf Worktrees. E2E-Spec für Handy und Desktop. → AC-P114-5
- [x] **T114.6** Vergleich nach P90 §3.6 mit und ohne Regeln, mindestens fünf Paare je Aufgabe. Vorab Korpus, Metrik und Kostenrahmen festlegen und vom Nutzer freigeben lassen. Danach Standard entscheiden. → AC-P114-6
  - Ergebnis 22.12.2026: Stufe 1 ist gefahren, drei Aufgaben mit je fünf Paaren (30 Läufe), pi 1.10.0 am lokalen qwen3.8 ([Protokoll](../docs/messlauf/2026-12-22-p114-sitzungsregeln-stufe-1.md)). Abnahme ohne Regeln 13 von 15, mit Regeln 9 von 15; falsche Erfolgsmeldungen 0 gegen 0. Befund nach den vorab festgelegten Schwellen: verschlechtert, der Standard bleibt aus. Die vierte und fünfte Aufgabe fuhren nicht ([Stufenplan, PR #1527](https://github.com/securesight-ai/AncientVoid/pull/1527)). Die Einstufung der Maschine übersieht Grenzen in den Meldungen ([BUG-0440](../bugs/bug-0440-einstufung-uebersieht-grenzen.md)); die Nachschau hat das ausgeglichen.

**Skill-Vorschläge**
- [x] **T114.7** [PR #1301](https://github.com/securesight-ai/AncientVoid/pull/1301). Skill-Scan um `.agents/skills` erweitern, Symlinks nicht doppelt zeigen. → AC-P114-2
- [x] **T114.8** [PR #1511](https://github.com/securesight-ai/AncientVoid/pull/1511). Erkennung in das Hub-Feature `skills` ziehen, Route für Liste und Ablehnung, Schwärzung, Abgleich mit vorhandenen Skills. K7. → AC-P114-7, AC-P114-8
- [x] **T114.9** [PR #1513](https://github.com/securesight-ai/AncientVoid/pull/1513). Vorschlagskarte in der PWA mit vorbereitetem Auftrag. E2E-Spec für Handy und Desktop. → AC-P114-8

**Ausblick**
- [x] **T114.10** Abgeleiteten Projektstand nach §3.4 an drei echten Projekten von Hand zusammenstellen und gegen den tatsächlichen Stand halten. Ergebnis und Empfehlung hier eintragen, kein Produktcode. → AC-P114-9
  - Ergebnis 22.12.2026: **nicht bauen**, nicht aus den Feldern, die der Hub
    heute führt. Von Hand zusammengestellt wurde der Stand nur aus
    Sitzungs- und Freigabeliste des laufenden Hubs: neun Sessions in vier
    Projekten. Drei Projekte mit acht Sessions wurden am selben Abend gegen
    Git und Forge gehalten; das vierte (eine Session ohne Worktree) nur
    gesichtet. Ein Projekt hat ein lokales Forge, sein PR-Stand blieb
    ungeprüft.
  - Was stimmt: welche Session arbeitet, wartet, geparkt oder beendet ist;
    wo ihr Worktree liegt und von welchem Commit er startete; welche
    Freigaben offen und welche Rückfragen verfallen sind.
  - Was nicht stimmt:
    - „Wartet auf dich“ heißt nicht „offen“. Von fünf Sessions mit diesem
      Vermerk war bei zweien die Arbeit schon gemergt, bei einer davon
      28 Sekunden vor dem letzten Zug.
    - Der Titel nennt nicht die Arbeit. Bei drei von neun Sessions passt er
      nicht mehr oder war nie ein Thema.
    - „Projekt“ ist der Ordner des Worktrees, nicht das Ziel der Arbeit. Eine
      Session zu einem fremden Repo lief unter diesem Projekt.
    - `worktreeSha` ist der Startpunkt. Spitze, ungemergte Commits und
      nicht committete Änderungen fehlen; in einem Projekt lagen neun
      Commits nur im Sitzungszweig.
    - `updatedAt` ist keine Aktivität. Bei fünf von neun Sessions weicht es
      von der letzten Aktivität ab, bei einer um neun Tage.
    - `costUsd` 0 heißt nicht kostenlos. Fünf Sessions zeigen 0, weil ihr
      Adapter nichts meldet.
    - Der Worktree-Verweis kann ins Leere zeigen. Eine wartende Session nannte
      einen Ordner, den es nicht mehr gibt; die Ursache ist offen.
  - Empfehlung: „aus“ und „Datei“ bleiben die zwei Wahlen, Entscheidungen und
    Gründe bleiben in Epic, ADR und PR. Ein abgeleiteter Stand müsste drei
    Quellen zusätzlich lesen: den Worktree per Git, den PR-Stand per Forge
    und einen Aufgabenbezug je Session. Das ist ein eigener Vorschlag mit
    eigener Messlatte, nicht Teil dieses Epics.

## 5. Acceptance Criteria

- **AC-P114-1:** Wenn ein Agent wieder eine `PROGRESS.md` im Repo-Wurzelordner anlegt, dann darf Git sie nicht zum Einchecken anbieten (← PM114-1). Beweis: `git check-ignore PROGRESS.md`; kein Verweis auf die gelöschte Datei in Skills.
- **AC-P114-2:** Wenn ein Skill nur in einem der beiden Ordner erreichbar ist, dann muss `check:skills` rot werden und den Skill nennen (← PM114-2). Beweis: `scripts/check-skills.test.mjs`; Scan-Test mit Symlink zeigt genau einen Eintrag.
- **AC-P114-3:** Wenn eine Session kompaktiert wurde, dann muss der Hub die Regeln genau einmal mit der nächsten Nachricht zustellen (← PM114-3). Beweis: Integrationstest je Ereignisname, auch für die gescheiterte Kompaktierung.
- **AC-P114-4:** Wenn der Hub zwischen zwei Nachrichten neu startet, dann muss er den Zustellstand aus dem Journal herstellen und darf die Regeln nicht doppelt senden (← PM114-3). Beweis: Recovery-Test. Das Nutzerereignis enthält den Regeltext nicht.
- **AC-P114-5:** Wenn ein Dateiname absolut ist, `..` oder Steuerzeichen enthält, dann muss die Einstellung mit einem Fehler abgelehnt werden (← PM114-4). Beweis: Vertrags- und Routentest. Ohne aktivierte Einstellung erwähnt keine Zustellung die Datei.
- **AC-P114-6:** Wenn der Vergleich eine Verschlechterung oder keine ausreichende Evidenz zeigt, dann müssen die Regeln standardmäßig aus bleiben (← PM114-5). Beweis: datiertes Protokoll unter `docs/messlauf/`.
- **AC-P114-7:** Wenn ein wiederholter Befehl ein Geheimnis enthält, dann darf es weder in der Antwort noch im Speicher stehen (← PM114-6). Beweis: Test mit Kanarienwert.
- **AC-P114-8:** Wenn ein Vorschlag abgelehnt wurde, dann darf er auch nach einem Hub-Neustart nicht wieder erscheinen (← PM114-7). Beweis: Hub-Test und E2E-Spec. „Anlegen“ schreibt vor dem Absenden keine Datei.
- **AC-P114-9:** Der Hub-Projektstand hat eine begründete Empfehlung „bauen“ oder „nicht bauen“. Beweis: Vergleich der drei Projekte in diesem Epic.

## 6. Premortem

1. **PM114-1 Datei kehrt zurück:** Ein pi-Agent mit dem alten Systemprompt legt `PROGRESS.md` neu an. ⇒ Ignorieren und den richtigen Ort in `AGENTS.md` nennen.
2. **PM114-2 Skills laufen auseinander:** Ein neuer Skill landet nur in einem Ordner. ⇒ Symlinks und Prüfung im Gate.
3. **PM114-3 Regeln fehlen oder häufen sich:** Nach Kompaktierung gehen sie verloren, nach Neustart kommen sie doppelt. ⇒ Zustellung am Ereignis festmachen und im Journal belegen.
4. **PM114-4 Einstellung als Einfallstor:** Ein Dateiname schleust Text in den Auftrag oder zeigt aus dem Projekt heraus. ⇒ Strenge Prüfung an der Vertragsgrenze.
5. **PM114-5 Regeln kosten nur Kontext:** Das Modell hält sich ohnehin daran oder wird zögerlich. ⇒ Vergleich vor der Standardaktivierung.
6. **PM114-6 Geheimnis im Vorschlag:** Ein Token aus einem Befehl erscheint in der Karte. ⇒ Schwärzung vor Anzeige und Speicherung.
7. **PM114-7 Vorschläge nerven:** Banale Folgen wie `git add` und `git commit` erzeugen ständig Karten. ⇒ Schwelle, Tageslimit, dauerhafte Ablehnung.
8. **PM114-8 Regeln wirken wie ein Beweis:** Nutzer halten Erfolgsmeldungen für geprüft. Planungsunsicherheit, kein Störfall: Die Oberfläche spricht von Regeln, nicht von Garantie.

## 7. Definition of Done

- Alle Aufgaben mit PR belegt, alle AC mit Nachweis.
- Regeln, Projekteinstellung und Vorschläge sind in der PWA auf Handy und Desktop erreichbar, jede neue Funktion mit Spec in `e2e/specs/`.
- ADR-0153 von einem Menschen akzeptiert, Guide und Funktionsinventar nachgezogen.
- `npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-Stand grün.
- Sichtprüfung am echten Handy steht in [P000](EPIC-000-testsuite-fuer-menschen.md).
- Issues des Epics gesichtet, Tracker #1278 geschlossen.

## Retro (23.12.2026)

**Ergebnis.** Zehn Aufgaben, neun Akzeptanzkriterien, alle erfüllt. Die
Sitzungsregeln bleiben standardmäßig aus, weil die Messreihe eine
Verschlechterung gezeigt hat. Zeitraum 16. bis 23.12.2026: 34 Commits auf
`main` mit Bezug zu P114 bis zum Abschluss der Aufgaben, sieben Aufgaben-PRs
für T114.1 bis T114.9, dazu PRs für das Messwerkzeug und die Einträge.

**Gate.** `npm run gate` ist am 23.12.2026 um 01:00 auf `28fe62c2d` grün
(Exit 0), mit `VITEST_WORKERS=4` und Last 5 bis 13: 6639 Tests bestanden,
11 übersprungen; E2E 1205 bestanden, 3 erst im Wiederholungsversuch, 53
übersprungen. Mit den standardmäßigen 14 Arbeitern war es zweimal rot, an
zeitkritischen Tests unter Last 9 bis 36
([BUG-0441](../bugs/bug-0441-wanduhr-tests-im-parallelen-satz.md)).

### Akzeptanzkriterien

| AC | Urteil | Beleg |
|---|---|---|
| AC-P114-1 | 🟢 | `git check-ignore -v PROGRESS.md` nennt `.gitignore:57`; keine getrackte Datei dieses Namens |
| AC-P114-2 | 🟢 | `scripts/check-skills.test.mjs`; `apps/hub/test/features/skills/skill-dirs.test.ts` („nur unter `.agents/skills`“, „verlinktes Verzeichnis nicht doppelt“); `npm run check:skills` OK, 23 Skills |
| AC-P114-3 | 🟢 | `apps/hub/test/features/sessions/session-rules.test.ts`: „einmal beim Start, nicht im Nutzerereignis“, „nach erfolgreicher Verdichtung genau einmal erneut“ |
| AC-P114-4 | 🟢 | dieselbe Datei: zwei Fälle „(AC-P114-4, K7)“ zum Neustart des Hubs |
| AC-P114-5 | 🟢 | `apps/hub/test/features/sessions/session-rules.routes.test.ts`: „PUT lehnt Pfade aus dem Projekt heraus ab“; `session-rules.test.ts`: „Fortschrittsdatei gilt je Projekt“ |
| AC-P114-6 | 🟢 | [Protokoll Stufe 1](../docs/messlauf/2026-12-22-p114-sitzungsregeln-stufe-1.md): 13 von 15 ohne, 9 von 15 mit Regeln |
| AC-P114-7 | 🟢 | `apps/hub/test/features/skills/suggestions.test.ts`: „AC-P114-7“, Kanarienwert |
| AC-P114-8 | 🟢 | dieselbe Datei: „AC-P114-8“ zum Neustart; `e2e/specs/skill-suggestions.spec.ts` |
| AC-P114-9 | 🟢 | T114.10, [PR #1682](https://github.com/securesight-ai/AncientVoid/pull/1682): nicht bauen |

### Premortem

- PM114-1: nicht eingetreten, die Datei ist ignoriert.
- PM114-2: eingetreten und abgefangen. `check:skills` fand zwei Skills mit ungültigem YAML (T114.7).
- PM114-3, PM114-4, PM114-6: nicht eingetreten, gehalten durch die Fälle zu AC-P114-3, -4, -5 und -7.
- PM114-5: **eingetreten.** Die Regeln senkten die Abnahme um vier von 15 Läufen und verhinderten keine falsche Erfolgsmeldung (0 gegen 0).
- PM114-7: nicht beobachtet. Die Sichtprüfung am Gerät steht in P000 (T000.70).
- PM114-8: Planungsunsicherheit, durch den Standard „aus“ gegenstandslos.

### Erkenntnisse

1. Die Messung hat entschieden, nicht die Absicht. Beleg: Protokoll Stufe 1.
2. Das Messwerkzeug war die größte Fehlerquelle. Nach 18 Läufen zeigten die Sitzungsdateien drei Fehler: Ein Motorausfall galt als „abgeschlossen, nicht bestanden“, das Gate las Exit-Code 2 nicht als Urteil, und Fortsetzen überschrieb erfasste Ergebnisse. Beleg: [PR #1575](https://github.com/securesight-ai/AncientVoid/pull/1575), zwei Läufe wiederholt.
3. Der Prüfstand war nicht exklusiv. Eine fremde Benchmark auf demselben Rechner stoppte die Reihe nach 18 von 30 Läufen für rund 26 Stunden. Beleg: Protokoll Stufe 1.
4. Der Aufwand lag weit über der Schätzung. Geplant waren 2–3 Stunden plus Wartezeit, tatsächlich sieben Kalendertage; ein Lauf dauerte 5 bis 60 Minuten. Beleg: Protokoll Stufe 1.
5. Die Felder des Hubs reichen für keinen Projektstand. Beleg: T114.10.

### Action Items

- **AI-P114-1:** `claimOf` der Einstufung korrigieren, eingeräumte Grenzen zählen. Zurück als: [BUG-0440](../bugs/bug-0440-einstufung-uebersieht-grenzen.md), [#1677](https://github.com/securesight-ai/AncientVoid/issues/1677).
- **AI-P114-2:** Sitzungsregeln erst an einem Cloud-Modell messen, bevor eine Aktivierung erwogen wird. Zurück als: T90.14 in [EPIC-P90](EPIC-P90-namen-scroll-prompt-enhancer.md), [#1686](https://github.com/securesight-ai/AncientVoid/issues/1686).
- **AI-P114-3:** Status je Session aus Git und Forge ableiten. Zurück als: [EPIC-P123](EPIC-P123-sitzungsstand-auf-einen-blick.md), [#1687](https://github.com/securesight-ai/AncientVoid/issues/1687).
- **AI-P114-4:** Prüfstand der Vergleichsserie vor Fremdlast schützen. Zurück als: T90.13 in [EPIC-P90](EPIC-P90-namen-scroll-prompt-enhancer.md), [#1688](https://github.com/securesight-ai/AncientVoid/issues/1688).
- **AI-P114-5:** Wanduhrabhängige Tests auf die Slow-Liste, Budgets oder Rennen härten. Zurück als: [BUG-0441](../bugs/bug-0441-wanduhr-tests-im-parallelen-satz.md), [#1690](https://github.com/securesight-ai/AncientVoid/issues/1690).

