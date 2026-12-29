# EPIC-P94 — Tracker im Gleichgang: roter Nightly, SSOT und GitHub, doppelte IDs

**Status:** abgeschlossen 2026-12-14 (alle zehn Aufgaben mit Beleg; Retro am Dateiende; Tracker #545 zuletzt geschlossen) · **Phase:** P94 · **Dauer:** 2–3 Agenten-Wochen · **Tracker:** [#545](https://github.com/securesight-ai/AncientVoid/issues/545)
**Abhängigkeit:** Epic-Gating regulär (P92 grün als letztes abgeschlossenes Epic; P93 offen, P83–P91 in Umsetzung bzw. Entwurf). Der Nutzerauftrag vom 30.11.2026 erlaubt Anlage und Start unabhängig von P93: Querschnitts-Epic zu CI und Tracker wie [EPIC-P71](EPIC-P71-issue-lebenszyklus.md), kein gemeinsamer Code mit P93. P30/P31 bleiben On hold und unberührt.

## 1. Ziel

Vier Zustände, die zusammen „Tracker im Gleichgang" ausmachen:

1. Der Nightly läuft wieder komplett grün, und die E2E-Suite wächst mit der
   Oberfläche, statt hinter ihr her zu hängen.
2. Ein roter Nightly zeigt in seinem Ticket selbst, was rot ist: welche
   Spec-Dateien, seit wann, zum wievielten Lauf in Folge.
3. SSOT (`bugs/`, `epics/`) und GitHub-Tracker weichen nicht mehr voneinander
   ab, ohne dass jemand von Hand sichtet.
4. Doppelte `BUG-NNNN`- und `EPIC-Pn`-IDs können nicht mehr auf `main` landen.

**Ist-Analyse vom 30.11.2026 (Tracker-Sichtung, Belege je Zeile):**

| Befund | Beleg |
|---|---|
| Nightly seit 26.11. in 9 Läufen rot, nur E2E; letzter grüner Lauf 25.11. 23:28 UTC (`dae00453`) | Läufe 45815476829 bis 46315569141; 4 → 43 → 40 fehlgeschlagene Tests |
| 40 fehlgeschlagene Tests in 17 Spec-Dateien, dazu 4 flaky | Lauf 46315569141 (`279bcf89`): Shards 2/15/8/15 fehlgeschlagen |
| 5 Job-Tickets offen, ohne Triage-Kommentar, ohne `bugs/`-Akte | #450, #451, #452, #460, #466 (angelegt 26./27.11., zuletzt aktualisiert 29.11. 22:38 UTC) |
| Ticket für den Aggregations-Job war reine Dublette | #452 fiel per Konstruktion mit den Shards |
| Issue zu, Akte `in-progress`: Planungs-PR schloss mit `Closes #440`, der Fix kam drei Tage später | #442 → #440 am 26.11.; Fix PR #512 am 29.11. ohne Closing-Bezug |
| Offene Akten ohne Issue | BUG-0170 (seit 16.11., S2), BUG-0302 (30.11.) |
| Doppelte IDs auf `main` | `EPIC-P91` (Dark-Factory-Loops und Kontingent/Strom), `bug-0188` (zwei Akten) |
| Veraltete Issue-Inhalte bei richtigem Status | #6 verlinkt das alte Repo `SiLenTTz/AncientVoid`; #421 sagt „Planungsentwurf", Epic in Umsetzung seit PR #438 |
| Epics nach P71 ohne Tracker-Issue | P86, P91, P93 |
| Zeitplan: Soll 03:00/15:00 UTC, Ist 7–10 h später | letzte 12 Planläufe: 11:26–13:04 und 22:03–23:47 UTC |
| Triage-Regel neun Läufe lang nicht ausgeführt | `docs/issues.md`: „Bestand (Sichtung 18.11.2026)" ist die letzte Sichtung |
| Nutzermeldung 30.11.2026, Blatt-Stapelung: Schließen-Taste der Kürzel-Übersicht klebt am Titel; Zwischenablage-Blatt öffnet hinter dem Neue-Session-Modal (Tablet, PC) | BUG-0304 (#547), BUG-0305 (#548) — an `a9780b75` nachgestellt; verwandt: BUG-0303, BUG-0292 |

Seit `dae00453` bis zum 30.11. mittag: 81 PRs gemergt, 72 Commits auf
`apps/pwa/src` (100 Dateien), 58 auf `e2e/specs`. Der PR-Gate `verify` fährt
keine E2E — Oberflächen-Regressionen werden erst im Nightly sichtbar.

**Vorab umgesetzt am 30.11.2026 (nicht Teil der Aufgaben):** PR #543 meldet den
Aggregations-Job `e2e` nicht mehr neben roten Shards und schließt Tickets von
Jobs, die ein Lauf nicht mehr kennt; PR #544 zieht den Abschluss von EPIC-P92
nach und schließt #492.

**Startcheck 30.11.2026:** keine offenen PRs gegen `main` außer #544 (auf
`verify`); alle parallelen Zweige (`fix/e2e-*`, `feat/p92-*`, `race-*`,
`feat/p91-trail-spalte`) stehen auf `main`-Höhe — keine laufende Arbeit am
E2E-Bestand; `fix/bug-0158-codex-ack` ist ein veralteter Zweig (Branch-Hygiene,
nicht Teil des Epics). Hub-Sessions waren nicht einsehbar (`hubctl sessions`:
401, kein Gerätetoken) — laufende Sessions zu diesem Bereich sind unbekannt.
`EPIC-P94` war auf `origin/main` und in Remote-Zweigen frei.

## 2. Scope (In / Out)

**In:**

- E2E-Angleiche über den `bugfix`-Weg: eine Akte, Fixe je Fehlerklasse,
  Beleg über den Nightly (T94.1); dazu die zwei Nutzermeldungen zur
  Blatt-Stapelung, BUG-0304 und BUG-0305.
- Bestand: #440/BUG-0290, #6, #421, offene Akten ohne Issue, Tracker-Issues
  für P86/P91/P93, Doppel-IDs `EPIC-P91` und `bug-0188` (T94.2).
- `scripts/ci-pipeline.mjs`: ein Lauf-Ticket je Workflow mit Spec-Liste und
  Zähler der roten Läufe in Folge, Kommentar bei geänderter Spec-Liste
  (T94.3, T94.4).
- `scripts/issue-audit.mjs` und ein `audit`-Job in `nightly-bugs.yml`:
  Drift SSOT ↔ Tracker melden, Epic-Tracker abgeschlossener Epics schließen
  (T94.5).
- `scripts/check-ids.mjs` als `npm run check:ids` in `gate` und `verify`
  (T94.6).
- Closing-Keywords nur im Fix-PR: Regel in PR-Template, `docs/issues.md`,
  `pr-review` (T94.7).
- Entscheidung über E2E im PR-Gate für Oberflächen-PRs, Umsetzung bei Ja
  (T94.8).
- Cron abseits der vollen Stunde, Doku auf gemessene Zeiten (T94.9).

**Out:**

- Tickets je Test oder Spec-Datei: das Lauf-Ticket mit Spec-Liste genügt;
  Wiedervorlage, wenn die Liste regelmäßig mehr als 20 Spec-Dateien umfasst.
- GitHub Projects, Sync-Tool, automatisierte Triage-Klassifikation — bleibt
  bei der P71-Entscheidung: Triage ist Agenten- und Nutzerarbeit.
- Hub-seitige Anzeige von GitHub-Issues (das Forge-Modul liest nur GitLab);
  eigenes Epic, falls gewünscht.
- Produkt-Code und `@ancientvoid/contracts` — kein ADR nötig, außer für die
  Entscheidung in T94.8.
- Die je main-Push übersprungenen `nightly-bugs`-Läufe (kosmetisch;
  Folgeentscheid nach T94.4).
- P30/P31 unberührt; Epic startet nicht von selbst.

## 3. Design-Details

### 3.1 E2E-Angleiche in vier Klassen

Ausgangsbefund ist Lauf 46315569141; beim Start aus dem jüngsten roten Lauf
neu ableiten, weil `main` weiterläuft. Reihenfolge nach Aufwand und Risiko:

| Klasse | Beispiele (Lauf 46315569141) | Vorgehen |
|---|---|---|
| 1 Erwartungslisten | `settings-layout` (GROUPS um eine Gruppe länger), `navigation` (`.dock .lb`), `statistik` (erwartet 4 Tabs), `funktionsinventar` („nicht erreichbare Funktionen") | Spec an den Stand der Oberfläche ziehen |
| 2 Verschobene Bausteine | `.session-top-meta .status` und der `✕`-Knopf im Benachrichtigungs-Panel nicht gefunden, Dialog „Neue Session", `Stop` löst dreifach auf | Locator folgt dem Baustein; ist das Verhalten geändert, eigene Akte |
| 3 Regressionskandidaten | `layout.spec` 12,8 % Inhaltshöhe statt ≥ 50 %; `breiten`/`zoom-flaechen` „ein Element ragt heraus"; `repo-galaxie` Ziele unter 44 px | erst messen: echter Regress → Akte und Fix; Spec-Annahme veraltet → Spec mit Begründung |
| 4 Flakes | `chat-aeltere-laden`, `harness.spec.ts:330` | Ursache beheben, kein Retry erhöhen |

Eine Akte über `bug-report` mit einem `Fixes`-PR je Klasse. Die fünf offenen
Job-Tickets (#450, #451, #452, #460, #466) schließen sich über den
Auto-Close, sobald ihr Job grün läuft, oder als Dubletten mit Verweis auf die
Akte.

### 3.2 Lauf-Ticket statt Shard-Tickets

Heute entsteht ein Ticket je Job und Shard. Ziel: ein Ticket je Workflow.

- Schlüssel ist der Workflow (`CI-Bug: nightly`, Marker `nightly`); das Ticket
  bleibt offen, solange der Workflow rot ist, und der erste komplett grüne
  Lauf schließt es (`closeResolved` um den Lauf-Schlüssel erweitert).
- Der verwaltete Block im Body führt SHA, Laufzeit, „N. roter Lauf in Folge"
  und je Job das Ergebnis. Für E2E- und Vitest-Jobs steht dort die Liste der
  fehlgeschlagenen Tests je Spec-Datei mit Zählern (fehlgeschlagen, flaky,
  übersprungen), gelesen aus den JUnit-Artefakten (`e2e-junit.xml` je Shard,
  `vitest-junit.xml`) mit `parseJUnit` aus `scripts/ci-e2e-report.mjs` —
  eine Berichtsform, kein zweiter Parser.
- Fehlt ein Artefakt, steht das ausdrücklich im Ticket; es gibt kein stilles
  Zurückfallen auf die Job-Ebene.
- Ein Kommentar entsteht, sobald sich die Liste der roten Spec-Dateien ändert;
  bei unveränderter Liste wächst nur der Zähler im Body. Kommentare tragen
  Verlauf und Benachrichtigung, der Body bleibt der aktuelle Stand.
- Die Triage trägt den Akte-Bezug je Spec-Datei außerhalb des verwalteten
  Blocks ein; der Reporter bewahrt Fremdtext (heute schon so).
- Job-Tickets werden für neue Läufe nicht mehr angelegt. `pipeline-sync` bleibt
  beim Job-Ticket (ein Job). Die Aggregat- und die Verwaisten-Regel aus
  PR #543 bleiben.
- Sicherheitslinie unverändert: Code nur von `main`, Artefakte nur als Daten.

### 3.3 Drift-Audit SSOT ↔ Tracker

`scripts/issue-audit.mjs` (mit Test) und ein Job `audit` in
`nightly-bugs.yml` — nach `close`, in derselben Concurrency-Gruppe, mit der
bestehenden `issues: write`-Berechtigung. Er liest `bugs/`, `bugs/README.md`
und `epics/` vom `main`-Checkout sowie die Issue-Liste und meldet:

| Klasse | Fund |
|---|---|
| a | Epic abgeschlossen (Vokabular und Regel K2 aus `scripts/epic-status.mjs`), Tracker-Issue offen |
| b | Akte `open` oder `in-progress`, Issue geschlossen |
| c | Akte `done`, Issue offen (ohne CI-Marker) |
| d | `forge:` ohne Issue-Nummer oder ohne Akte |
| e | offene Akte ohne Issue |
| f | Epic-Statuszeile ohne Tracker-Nummer |
| g | offene Issue ohne Stand (Kommentar oder Body-Änderung) älter als 14 Tage, außer Planungsentwürfe und On-hold |

Automatisch geschlossen wird nur Klasse a — und nur, wenn kein offener PR das
Epic im Titel führt. Zwei Läufe Schattenbetrieb (nur Meldung) gehen voraus.
Die übrigen Funde stehen in einem gepinnten Issue „Tracker-Drift (automatisch)",
das der Job aktualisiert und bei null Funden schließt; es löst die
Hand-Tabelle „Bestand" in `docs/issues.md` ab. Bug-Akte-gegen-Issue-Drift wird
nie automatisch geschlossen: `done` oder Re-Open ist eine fachliche Entscheidung.

### 3.4 `check:ids`

`scripts/check-ids.mjs` (mit Test), `npm run check:ids`, in `gate` und in der
Gates-Schleife des `verify`-Jobs (`ci.yml`). Regeln: `bugs/bug-NNNN-*.md` —
`NNNN` eindeutig, Frontmatter-`id` gleich Dateiname, eine Indexzeile je ID in
`bugs/README.md`; `epics/EPIC-Pn-*.md` — `Pn` (auch in der Form `P4.5`)
eindeutig, eine README-Zeile je Epic. Geprüft wird der Merge-Ref des PR, denn
die Kollision mit `main` ist im Zweig selbst unsichtbar (0287/0288 am 26.11.,
0301–0303 am 29./30.11., `EPIC-P91` bis heute).

Reihenfolge: erst den Altbestand bereinigen (T94.2), dann scharf schalten.
Eine Baseline für die bekannten Vier (Muster `scripts/check-i18n.baseline.json`)
ist nur eine Brücke bis zur Bereinigung, kein Dauerzustand.

### 3.5 Closing-Keywords nur im Fix-PR

Regel: `Closes`/`Fixes #n` trägt nur der PR, der den Defekt behebt. Planungs-
und Doku-PRs verweisen ohne Keyword (`#440`, nicht `Closes #440`). Steht in
`docs/issues.md` und im PR-Template (die `Closes #`-Zeile wird zur bewussten
Setzung), `pr-review` bekommt eine Prüfzeile, `git-workflow` einen Verweis.

### 3.6 E2E im PR-Gate für Oberflächen-PRs — Entscheidung

Entscheidungsvorlage: Job `e2e-pr` in `ci.yml` auf dem Merge-Ref, 4 Shards
parallel (rund 35 Minuten Wanduhr), Pfad-Filter auf `apps/pwa/src/**`,
`e2e/**` und `packages/contracts/src/**` ohne Fremd-Action (ein
`git diff`-Schritt setzt ein Output); im öffentlichen Repo fallen dafür keine
Minuten an.

- **Variante A:** 14 Tage informativ (nicht Required) mit Messung —
  Merge-Durchlaufzeit je PR und wie oft `e2e-pr` rot bei grünem `verify` —,
  dann Required.
- **Variante B:** Status quo mit Begründung und benannter Ersatzabsicherung.

Die Entscheidung ändert den Laufzeit-Beschluss vom 16.11.2026 (AGENTS.md,
Runbook) und berührt die Auto-Merge-Regel der Dark Factory (Merge bei grünem
`verify`, P91, ADR-0129/0133) — Nutzervotum, Festlegung als ADR.

### 3.7 Zeitplan

Cron abseits der vollen Stunde; Soll-Zeiten in AGENTS.md, Runbook, Skill
`gates` und im Kopf von `nightly.yml` nachziehen; die Ist-Verspätung von sechs
Läufen kommt als Messreihe in den Runbook.

### 3.8 Messlatten-Bezug

Prozess-Epic ohne eigene K-Messlatte (wie P71 §3.6). Indirekt K8 (PRD §9): die
nächtliche Vollmesslatte mit `k8` bleibt nur belastbar, wenn rote Läufe
schnell gesehen und abgearbeitet werden; und K2: die Frame-Lag-Specs der
E2E-Suite sind der Nachweis der 200 ms. Eigene Messgrößen: Zeit von Laufende
bis Ticket mit Spec-Liste, Zahl der Drift-Funde je Audit, Startverspätung des
Nightly. Keine K-Verletzung durch die Änderungen (kein Produkt-Code).

## 4. Aufgaben (Checkliste)

Reihenfolge: T94.1 → T94.2 → T94.3 → T94.4 → T94.6 → T94.5 → T94.7 → T94.8 →
T94.9 → T94.10. Jeder Defekt-PR trägt `Fixes #<nr>` (`docs/issues.md`).

- [x] **T94.1 E2E-Angleiche.** Akte über `bug-report` mit Issue; Befund aus dem jüngsten roten Lauf ableiten; vier Klassen nach §3.1, je Klasse ein PR. Dazu die beiden Nutzermeldungen zur Blatt-Stapelung aus §1 (BUG-0304, BUG-0305 — Akten liegen schon) und, sobald die Stapelreihenfolge angefasst wird, BUG-0303. Beleg: zwei aufeinanderfolgende grüne Nightly-Läufe (Run-IDs) in der Akte; #450/#451/#452/#460/#466 geschlossen; BUG-0304 und BUG-0305 auf `done`.

  Beleg (07.12.2026): zwei aufeinanderfolgende komplett grüne Nightly-Läufe seit
  01.12.2026 — [`47579076339`](https://github.com/securesight-ai/AncientVoid/actions/runs/47579076339) und
  [`47657745519`](https://github.com/securesight-ai/AncientVoid/actions/runs/47657745519) — in
  [BUG-0312](../bugs/bug-0312-e2e-suite-nightly-rot.md) (Status `done`); die fünf Job-Tickets
  geschlossen; BUG-0304/#547 und BUG-0305/#548 `done`.
- [x] **T94.2 Bestand.** #440/BUG-0290 (Akte auf `done` mit P000-Verweis oder Issue neu öffnen), #6 (Link auf `securesight-ai/AncientVoid`, Body auf Stand), #421 (Body „in Umsetzung"); BUG-0170 und BUG-0302: Issue anlegen oder als Ausnahme in `docs/issues.md` benennen; Tracker-Issues für P86, P91 und P93 anlegen, für Epics vor P71 ohne Tracker die Ausnahme in `docs/issues.md` festhalten; Doppel-IDs auflösen — `EPIC-P91`: der Entwurf „Kontingent und Strom" bekommt die nächste freie Nummer (Vorschlag; „Dark-Factory-Loops" steht in neun gemergten PRs und ADR-0129/0132/0133), `bug-0188`: die später angelegte Akte umnummerieren; Verweise in Indizes und ADRs nachziehen.

  Beleg (02.12.2026): #440/BUG-0290 konsistent (closed/`done`), #6-Body auf Stand,
  #421 „in Umsetzung“; BUG-0170→#569, BUG-0302→#568; Tracker-Issues P86→#565, P91→#566,
  P96→#696, P98→#697; Altbestand-Ausnahme (inkl. P93/#554) in `docs/issues.md`;
  Doppel-IDs gelöst: `bug-0188` (Akte umnummeriert) und `bug-0335` (diese Akte →
  `BUG-0345`, Issue-#665-Titel angeglichen; die freie Nummer 0335 bleibt dem früheren
  Issue #663 für seine noch ausstehende Akte); `check:ids` grün.
- [x] **T94.3 Lauf-Ticket.** `reportFailures` und `closeResolved` um den Lauf-Schlüssel erweitern; Spec-Liste über `parseJUnit` aus den Berichtsartefakten; Zähler der roten Läufe in Folge; Kommentar bei geänderter Spec-Liste; Artefakt-Download im `report`-Job (`github-token`, Run-ID). Tests mit aufgezeichnetem Bericht als Fixture, rot→grün.

  Beleg: `385ff8d1` (Tests in `scripts/ci-pipeline.test.mjs`, `scripts/ci-e2e-report.test.mjs`);
  Live-Beweis in #586 (Spec-Liste, Zähler „12. roter Lauf in Folge“, beim grünen Lauf
  `46766714057` am 01.12. geschlossen).
- [x] **T94.4 Live-Beweis und Doku.** Erster roter Lauf nach dem Merge zeigt Spec-Liste und Zähler; `docs/ci-runbook.md` §7 und `docs/issues.md` fortschreiben; Zeit von Laufende bis Ticket messen und hier eintragen.

  Beleg: Lauf `46504630718` endete 30.11.20:50:41Z, Ticket #586 um 20:51:06Z angelegt —
  **25 Sekunden** von Laufende bis Ticket. Doku: `af8a5d41`, `a5425ae6`.
- [x] **T94.5 Drift-Audit.** `scripts/issue-audit.mjs` mit Test (Vokabular und `classifyEpicText` aus `scripts/epic-status.mjs` wiederverwenden); Job `audit` in `nightly-bugs.yml`; zwei Läufe Schattenbetrieb, dann Auto-Close für Klasse a; gepinntes Drift-Issue; „Bestand"-Tabelle in `docs/issues.md` streichen. Beleg: Audit-Ausgabe zweier Läufe.

  Beleg (02.12.2026): Schattenbetrieb-Läufe [`46974314669`](https://github.com/securesight-ai/AncientVoid/actions/runs/46974314669)
  und [`46976000444`](https://github.com/securesight-ai/AncientVoid/actions/runs/46976000444) — jeweils Funde 0 bei den
  sieben dokumentierten Ausnahmen, Klasse a sauber; Triage der offenen Funde in PR #715
  (Akten 0343/0344 abgeschlossen, 0326→#713); das gepinnte Drift-Issue #587 wurde beim ersten
  Lauf mit null Funden geschlossen; `SCHATTENBETRIEB` in diesem PR auf `false` (Auto-Close für
  Klasse a aktiv).
- [x] **T94.6 `check:ids`.** Skript mit Test; `npm run check:ids` in `gate` und `verify`; Negativprobe mit Wegwerf-Branch (Beleg: roter `verify` mit Run-ID); `main` ohne Doppel-IDs; Baseline nach der Bereinigung wieder entfernen.

  Beleg: Negativprobe PR #695 (Wegwerf-Zweig, geschlossen) — `verify` rot in Lauf
  [`46937714346`](https://github.com/securesight-ai/AncientVoid/actions/runs/46937714346),
  Ursache genau `check:ids`; `main` ohne Doppel-IDs (dieser PR); eine Baseline war nie nötig
  (`main` war zur Merge-Zeit sauber).
- [x] **T94.7 Closing-Keywords.** Regel nach §3.5 in `docs/issues.md`, PR-Template und `pr-review`; Verweis in `git-workflow`. (Beleg: `07499fe0`, PR #574.)
- [x] **T94.8 E2E im PR-Gate.** Entscheidungsvorlage nach §3.6; Nutzervotum; bei Variante A: Job, Messbericht nach 14 Tagen (Merge-Durchlaufzeit vorher/nachher, Skill `messlauf`), dann Required; bei Variante B: ADR mit Begründung und Ersatzabsicherung. AGENTS.md, Runbook und Skill `gates` nachziehen.

  Beleg (14.12.2026): Nutzervotum Variante A (30.11.2026, ADR-0134); Messbericht
  `docs/messlauf/2026-12-14-e2e-pr-gate.md` (PR #1226): 159 Pfad-PRs, 142 vom Job
  abgedeckt, 36 Fänge bei rotem `e2e-pr` bei grünem `verify`, Gate-Nähe unverändert.
  Required-Schaltung: Aggregat ohne `continue-on-error` (Test
  `scripts/ci-pipeline.test.mjs`, rot→grün); Ruleset `main-gate` um `e2e-pr`
  (integration_id 15368) ergänzt (API-PUT 14.12.2026, unmittelbar nach Merge von #1227) — SKIPPED ohne Treffer gilt
  als erfüllt, sonst blockierte der Check auf 72 % der PRs ohne Spec-Lauf; Connector `finish-gate`
  unverändert (jede Check-Zeile muss grün sein, SKIPPED zählt — Tests
  `scripts/finish-gate.test.mjs`). Doku nachgezogen: AGENTS.md, Runbook, Inventar,
  `docs/testing-e2e.md`, Skill `gates`.
- [x] **T94.9 Zeitplan.** Cron abseits der vollen Stunde; Soll-Zeiten an den vier Stellen nachziehen; Messreihe über sechs Läufe im Runbook.

  Beleg (07.12.2026): Cron `37 4,16 * * *` (`1506f9f1`); Soll-Zeiten stehen in
  `AGENTS.md`, `docs/ci-runbook.md`, Skill `gates` und dem Kopf von `nightly.yml`
  derselben; Messreihe im Runbook vervollständigt (neun Planläufe seit der
  Umstellung, die Sechs-Läufe-Schwelle war am 05.12. erreicht).
- [x] **T94.10 Retro.** Skill `retro` gegen die AC; Erkenntnisse an diese Datei anhängen.

  Beleg (14.12.2026): Retro am Dateiende — AK-Matrix 8 🟢, Premortem-Bewertung,
  fünf Erkenntnisse, zwei Action Items.

## 5. Acceptance Criteria (AC-P94-k)

1. **AC-P94-1 (Nightly grün):** Zwei aufeinanderfolgende `nightly`-Läufe auf `ci/full-suite` enden komplett grün; die fünf offenen Job-Tickets sind mit Evidenz geschlossen. Beleg: Run-IDs und Issue-Links in der Akte aus T94.1.
2. **AC-P94-2 (Rot wird gesehen):** Spätestens 10 Minuten nach Laufende eines roten Nightly stehen im Lauf-Ticket SHA, Zahl der roten Läufe in Folge und je rotem Job die Zahl und die Spec-Dateien der fehlgeschlagenen Tests; fehlt ein Berichtsartefakt, nennt das Ticket das ausdrücklich. Beleg: Tests mit Fixture und ein Live-Lauf.
3. **AC-P94-3 (Bestand konsistent):** Die Klassen b bis g aus §3.3 ergeben null, abgesehen von Ausnahmen, die in `docs/issues.md` mit Begründung stehen. Beleg: Audit-Ausgabe und `gh issue list --state open`.
4. **AC-P94-4 (Epic-Tracker):** Ein abgeschlossenes Epic mit abgearbeiteter Checkliste und ohne offenen PR verliert sein Tracker-Issue automatisch mit Evidenz; bei offenen Checklistenpunkten oder offenen PRs bleibt es offen. Beleg: Tests und je ein Live-Fall oder eine benannte Negativprobe.
5. **AC-P94-5 (ID-Ratchet):** `check:ids` läuft in `gate` und `verify`; ein PR-Zweig mit doppelter `BUG-NNNN`- oder `EPIC-Pn`-ID wird rot (Negativprobe mit Run-ID); `main` trägt keine Doppel-IDs.
6. **AC-P94-6 (PR-Gate-Entscheidung):** Die Entscheidung zu E2E im PR-Gate liegt als ADR vor; bei Variante A folgt der Messbericht nach 14 Tagen, bei Variante B stehen Begründung und Ersatzabsicherung im ADR.
7. **AC-P94-7 (Closing-Keywords):** Die Regel steht in PR-Template, `docs/issues.md` und `pr-review`; im PR-Template ist `Closes #` eine bewusste Setzung.
8. **AC-P94-8 (Zeitplan):** Cron steht abseits der vollen Stunde; AGENTS.md, Runbook und Skill `gates` nennen dieselben Soll-Zeiten; sechs Läufe mit Ist-Start stehen im Runbook.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P94-9:** Wenn Die E2E-Angleiche wird laufend aufgebrochen. 81 PRs in viereinhalb Tagen auf `main`; jeder Oberflächen-PR ohne Spec-Lauf bricht die nächste Spec, dann muss das System (laut Epic-Scope) sicherstellen: T94.1 zuerst und in kleinen PRs je Klasse; die Klassen 1 und 2 sind Spec-Updates, die künftig mit dem auslösenden Oberflächen-PR mitwandern („PWA-Oberflächenwächter" im Skill `g… (← PM94-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P94-10:** Wenn Das Lauf-Ticket wird ein Sammelbecken ohne Zuordnung — 17 Spec-Dateien, niemand sieht, was erledigt ist, dann muss das System (laut Epic-Scope) sicherstellen: Akte-Bezug je Spec-Datei außerhalb des verwalteten Blocks, Triage-Pflicht aus P71 §3.2 bleibt, die Liste schrumpft sichtbar mit jedem Fix (← PM94-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P94-11:** Wenn Der Reporter liest einen Bericht, der fehlt oder anders aussieht, dann muss das System (laut Epic-Scope) sicherstellen: Das Ticket entsteht immer; ein fehlendes Artefakt steht ausdrücklich drin; Contract-Test mit aufgezeichnetem Bericht; eine Berichtsform (`parseJUnit`) statt zweier; Berichte wer… (← PM94-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P94-12:** Wenn Das Audit schließt Epic-Tracker zu früh — der Status sagt „abgeschlossen", ein PR kommt nach, dann muss das System (laut Epic-Scope) sicherstellen: Nur bei geschlossenem Status, abgearbeiteter Checkliste und keinem offenen PR mit Epic-Bezug; zwei Läufe Schattenbetrieb vor dem ersten Auto-Close; Evidenz-Kommentar mit Re-Open… (← PM94-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P94-13:** Wenn `check: ids` blockiert fremde PRs am Altbestand (`EPIC-P91` ×2, `bug-0188` ×2 liegen auf `main`), dann muss das System (laut Epic-Scope) sicherstellen: Erst T94.2 bereinigen, dann scharf schalten; Baseline nur für die bekannten Vier und nur bis zur Bereinigung (← PM94-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P94-14:** Wenn E2E im PR-Gate bremst die Loops — die Dark Factory mergt bei grünem `verify`, 35 Minuten mehr je Runde stauen den Durchsatz, dann muss das System (laut Epic-Scope) sicherstellen: Pfad-Filter, informativ vor Required, Messung vor der Umstellung; Auto-Merge-Regel aus P91 im selben Zug anpassen; Variante B ist eine zulässige Entscheidung (← PM94-6). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM94-1 Die E2E-Angleiche wird laufend aufgebrochen.** 81 PRs in viereinhalb Tagen auf `main`; jeder Oberflächen-PR ohne Spec-Lauf bricht die nächste Spec.
   → T94.1 zuerst und in kleinen PRs je Klasse; die Klassen 1 und 2 sind Spec-Updates, die künftig mit dem auslösenden Oberflächen-PR mitwandern („PWA-Oberflächenwächter" im Skill `gates`); T94.8 schließt das Loch strukturell; der Zähler im Lauf-Ticket macht den nächsten Bruch am Folgetag sichtbar.
2. **PM94-2 Das Lauf-Ticket wird ein Sammelbecken ohne Zuordnung** — 17 Spec-Dateien, niemand sieht, was erledigt ist.
   → Akte-Bezug je Spec-Datei außerhalb des verwalteten Blocks, Triage-Pflicht aus P71 §3.2 bleibt, die Liste schrumpft sichtbar mit jedem Fix.
3. **PM94-3 Der Reporter liest einen Bericht, der fehlt oder anders aussieht.**
   → Das Ticket entsteht immer; ein fehlendes Artefakt steht ausdrücklich drin; Contract-Test mit aufgezeichnetem Bericht; eine Berichtsform (`parseJUnit`) statt zweier; Berichte werden nur als Daten gelesen.
4. **PM94-4 Das Audit schließt Epic-Tracker zu früh** — der Status sagt „abgeschlossen", ein PR kommt nach.
   → Nur bei geschlossenem Status, abgearbeiteter Checkliste und keinem offenen PR mit Epic-Bezug; zwei Läufe Schattenbetrieb vor dem ersten Auto-Close; Evidenz-Kommentar mit Re-Open-Weg. Bug-Akte-gegen-Issue-Drift wird nur gemeldet.
5. **PM94-5 `check:ids` blockiert fremde PRs am Altbestand** (`EPIC-P91` ×2, `bug-0188` ×2 liegen auf `main`).
   → Erst T94.2 bereinigen, dann scharf schalten; Baseline nur für die bekannten Vier und nur bis zur Bereinigung.
6. **PM94-6 E2E im PR-Gate bremst die Loops** — die Dark Factory mergt bei grünem `verify`, 35 Minuten mehr je Runde stauen den Durchsatz.
   → Pfad-Filter, informativ vor Required, Messung vor der Umstellung; Auto-Merge-Regel aus P91 im selben Zug anpassen; Variante B ist eine zulässige Entscheidung.

## 7. Definition of Done

- `npm run gate` lokal grün (`check:*` inkl. `check:ids` und `check:context`,
  Typecheck, Lint, Tests); `verify` auf dem Abschluss-PR grün; T94.1 zusätzlich
  mit dem Nachtlauf-Beleg aus AC-P94-1. Rote CI allein wegen der Umgebung wird
  benannt, nie als Pass gezählt.
- Neue Tests rot-dann-grün belegt (T94.3, T94.5, T94.6). Keine neue
  Oberflächenfunktion außerhalb der E2E-Specs — keine neue `e2e/specs/`-Spec
  nötig; jede geänderte Spec lief mit `--repeat-each=3` grün.
- AC-P94-1 bis -P94-8 erfüllt und mit Belegen (Run-IDs, Issue-Links,
  Messzahlen) in dieser Datei vermerkt; `epics/README.md` nachgezogen;
  `npm run check:epics` grün.
- Alle Issues des Epics gesichtet und geschlossen (`docs/issues.md`), Tracker
  [#545](https://github.com/securesight-ai/AncientVoid/issues/545) zuletzt;
  Retro (T94.10) gelaufen.

## Retro

Stand 2026-12-14 · 28 Commits mit P94-Bezug (30.11.–14.12.) · Leit-PRs: #574 (Closing-Keywords), #695 (Negativprobe), #715/#700/#800 (Triage), #910/#913 (Nightly-Grün, Cron), #1226 (Messbericht), #1227 (Required-Schaltung) · Messlauf: [2026-12-14-e2e-pr-gate.md](../docs/messlauf/2026-12-14-e2e-pr-gate.md)

AK-Matrix: 8 🟢 / 0 🟡 / 0 🔴 / 0 ⚪

```text
AC-P94-1: 🟢 erfüllt
  Beleg: Läufe 47579076339 und 47657745519 in bugs/bug-0312-e2e-suite-nightly-rot.md (done); #450/#451/#452/#460/#466 geschlossen; BUG-0304/#547 und BUG-0305/#548 done.
AC-P94-2: 🟢 erfüllt
  Beleg: Live-Lauf 46504630718 → Lauf-Ticket #586 nach 25 s mit Spec-Liste und Zähler „12. roter Lauf in Folge"; Tests scripts/ci-pipeline.test.mjs und scripts/ci-e2e-report.test.mjs (385ff8d1).
AC-P94-3: 🟢 erfüllt
  Beleg: bei Übergabe (02.12.) beide Schattenläufe null Funde bei den sieben dokumentierten Ausnahmen (46974314669, 46976000444).
  Bemerkung: Das Audit bleibt Dauerbetrieb — am 14.12. meldet das gepinnte Issue #587 19 Funde; die werden nach docs/issues.md triagiert. Das ist der Betrieb, nicht die Drift.
AC-P94-4: 🟢 erfüllt
  Beleg: scripts/issue-audit.test.mjs; Live-Auto-Close #586, #566, #510, #559; Negativprobe: offene Checkliste bleibt offen. Der letzte Live-Fall ist dieser Epic selbst — Tracker #545 zuletzt, per Hand mit diesem Beleg.
AC-P94-5: 🟢 erfüllt
  Beleg: check:ids in gate (package.json) und verify (ci.yml); Negativprobe PR #695 — verify rot in Lauf 46937714346, Ursache genau check:ids; main ohne Doppel-IDs, eine Baseline war nie nötig.
AC-P94-6: 🟢 erfüllt
  Beleg: ADR-0134 (Nutzervotum Variante A, 30.11.); Messbericht nach 14 Tagen (PR #1226) bestätigt Required; Umsetzung PR #1227 plus Ruleset main-gate (API-PUT 14.12.2026).
AC-P94-7: 🟢 erfüllt
  Beleg: 07499fe0 (PR #574) — docs/issues.md, PR-Template (`Closes #` als bewusste Setzung), Skill pr-review; Verweis in Skill git-workflow.
AC-P94-8: 🟢 erfüllt
  Beleg: Cron `37 4,16 * * *` (1506f9f1); Soll-Zeiten an allen vier Stellen deckungsgleich (AGENTS.md, docs/ci-runbook.md, Skill gates, nightly.yml-Kopf); Messreihe im Runbook: neun Planläufe, die Sechs-Läufe-Schwelle war am 05.12. erreicht.
```

Premortem: 2 eingetreten (1, 2) / 4 nicht eingetreten (3–6)

- **Eingetreten (1):** Der rote Nightly war der Anlass des Epics (seit 26.11. rot, in der Spitze 17 Spec-Dateien im Lauf-Ticket); die Mitigation griff: PRs je Klasse, Zähler im Lauf-Ticket, PWA-Oberflächenwächter im Skill `gates`, und T94.8 schließt das Loch jetzt strukturell (36 Fänge in der Messphase).
- **Eingetreten (2):** #586 wuchs tatsächlich zum Sammelbecken mit 17 Spec-Dateien; die Mitigation griff: Akte-Bezug je Spec, sichtbar schrumpfende Liste, Schluss beim ersten grünen Lauf (`46766714057`, 01.12.). Die Out-Klausel (> 20 Spec-Dateien → Wiedervorlage) war nie nötig.
- Nicht eingetreten: 3 (kein fehlender oder anders aussehender Bericht; `parseJUnit` bleibt die eine Form — die 17 PRs ohne Check in der Messung sind Messseite, siehe Erkenntnis 4), 4 (kein verfrühter Auto-Close; die Schattenläufe gingen voraus), 5 (`main` war zur Scharfschaltung sauber, die Baseline wurde nie nötig), 6 (Gate-Nähe: Median unverändert 0,1 h, p90 3,5 → 2,5 h).

Erkenntnisse:

1. Der Entscheidungspfad „Votum → Werkzeug → Zahlen → Schaltung" hielt komplett: Der Messlauf lieferte die Grundlage (159 Pfad-PRs, 142 abgedeckt, 36 Fänge) am Berichtstag, die Umschaltung auf Required noch am selben Tag (PR #1226 → PR #1227 plus Ruleset), und die Gate-Nähe wurde nicht schlechter. Beleg: Messbericht, PR #1227.
2. Rote CI allein wegen Umgebung blieb ein Einzelfall, passierte aber in der Abschlussphase: PR #1226 rot auf dem Runner (session-manager T5.10), lokal grün; benannter Neustart, dann grün (Lauf 49393348081) — die Regel „nie als Pass gezählt" wurde geschrieben und angewandt.
3. Messlücke ohne Muster: 4 der 159 Pfad-PRs (P101-Batch) hatten Filtertreffer, aber keinen Check-Lauf; 13 weitere lagen vor der Job-Inbetriebnahme. Im Bericht ohne Deutung notiert; die Entscheidung trug auch ohne diese Vier (142/159).
4. Das Audit ist im Übergabestand null und bleibt eine Dauerpflicht: bei Übergabe 0 Funde/7 Ausnahmen, am 14.12. 19 Funde auf #587 — der AC beschreibt den Übergabestand, die Funde seitdem sind der normale Triage-Betrieb nach `docs/issues.md`.
5. Harness-Lehre (Prozess, nicht Code): Commit-Botschaften mit wörtlichen `\uXXXX`-Escapes schlüpfen durch den `commit-msg`-Hook — zweimal in dieser Phase per Amend korrigiert.

Action Items:

- AI-P94-1: Die ersten vollen Tage unter Required zeigen: Ein PR mit Filtertreffer muss bei rotem `e2e-pr` blockieren, einer ohne Treffer bei SKIPPED durchlassen; das Ergebnis als Nachtrag in den bestehenden Abschnitt in `docs/ci-runbook.md` (lebendes Dokument).
- AI-P94-2: `check:commits` soll wörtliche `\uXXXX`-Escapes in Commit-Botschaften ablehnen (Erkenntnis 5) — zurück als: nächste Epic-Aufgabe (Skript `scripts/check-commits.mjs`).

Artefakt: epics/EPIC-P94-tracker-im-gleichgang.md ## Retro
