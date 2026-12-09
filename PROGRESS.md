# PROGRESS — AncientVoid (Lagebericht)

## 09.12.2026 abends — Welle 3: die zwei fehlenden Schnittpläne, Testdrift neu gemessen

- **Gemergt:** #962 `e7cc6741` — Schnittpläne **fabric** (T106.52) und **sessions**
  (T106.59) in `docs/core-umzug-schnittplaene.md`, je eine Zeile im Überblick, beide
  M4-Häkchen, plus BUG-0368-Nachtrag. #963 `d3c8af10` — Skill `bug-report` nennt jetzt die
  elf Frontmatter-Felder, das Format der Indexzeile und ihren Nachweis
  (`npm run check:ids`) im Anlage-Lauf. Beide über Auto-Merge auf `verify`; Doku und Skill,
  keine Tests. T106.52/T106.59 sind in der Epics-Checkliste mit 40-stelligem Beleg abgehakt,
  `check:epics` lautlos.
- **Warum das die Strecke öffnet:** fabric und sessions sind zusammen **16.622 der 28.276
  Zeilen**, die noch in `packages/core/src/modules` liegen (59 Prozent). Für beide fehlte
  jede Vorlage — ohne Plan konnte niemand M4 freigeben.
- **Neuer Befund in fabric:** `qualification-e2e.ts` (1.316 Z.) und
  `qualification-fixture.ts` (269 Z.) sind **kein Produktcode**. Gemessen: die Exporte
  `runQualificationE2E` und `formatQualificationE2EReportMarkdown` haben im Hub keinen
  einzigen Nutzer, nur `fabric/index.ts` und der eigenen Test. 1.585 Zeilen gehören in den
  Testschatz; der Kern-Barrel versteckt sie vor knip, weil er Einstiegspunkt ist.
  Nebenbefund: Die Zielfläche existiert bereits (`features/fabric/presentation/
  fabric.routes.ts`, 50 Z.) — der Umzug führt zwei Hälften zusammen. Reihenfolge:
  fabric Teil 1 **vor** `dark-factory` (T106.26), sonst importiert core ein Feature.
- **BUG-0368 ausgemessen (war zu klein gemeldet):** nicht vier, sondern **neun der zehn**
  Kernmodule betreffen abweichende eingefrorene Testdateien — **66 Dateien** insgesamt
  (sessions 40, workspace 11, access 5, inference 3, devices 2, media 2, discovery/fabric/
  mockups je 1, dark-factory 0). Billigster Hebel: je ein `testChanges`-Eintrag für
  `discovery/dedupe.test.ts`, `fabric/fabric.routes.test.ts` und
  `mockups/mockups.integration.test.ts` macht 12.831 Zeilen regel-6-fähig.
- **Lage danach (gemessen):** `packages/core/src/modules` 10 Module, 28.276 Zeilen;
  `packages/core/src` gesamt 30.750; `composition/legacy.ts` 720; `RouteDeps` 50 Felder.
- **Entscheidungen, die jetzt einen Menschen brauchen (Vertrag 3.5):** M4-Freigabe für
  fabric (T106.53–55, drei PRs) und sessions (T106.60–64, fünf PRs); `testChanges`-Nachträge
  für BUG-0368 (66 Dateien) und BUG-0369 (Hafen im Konstruktor: `factory`, `media`,
  `inference-queue`, `voice-mesh`, `session-watch`, `secrets-file`). Agentisch ist kein
  Umzug mehr frei: `dark-factory` folgt sequentiell nach fabric Teil 1, die übrigen
  Kandidaten hängen an M4.

## 09.12.2026 nachmittags — Welle 2: `code` verlässt den Kern, zwei Sperren gemeldet

- **Gemergt bzw. gestellt:** #956 BUG-0368 (gemergt 16:24 UTC) und #957 `code`
  (T106.57, Auto-Merge auf `verify`). Messzahlen nach dem Umzug: Kern
  **32.320 → 30.908 Zeilen**, Module **11 → 10**, Kanten 2/34, Feature-Dateien mit
  Kern-Import 14/60, `composition/legacy.ts` unverändert 720, RouteDeps 50.
  `check:core-migration -- --moved code` erfüllt Regeln 1–6; `check:arch`, `check:di`
  (D4/D5/D9), `lint`, `typecheck`, `check:context`, `check:epics` lautlos.
  Gezielt grün: `code.routes.test.ts` 5 (darin die 422 außerhalb der Projektwurzeln —
  belegt die neue Hafenbindung), `explorer.routes.test.ts` 4, `code.test.ts` 14,
  `formats.test.ts` 3 (deckt die `officeText`-Kopie), `diagnostics.routes.test.ts` 6,
  `diagnostics.test.ts` 13, `attachments-byte-paritaet.test.ts` 6,
  `artifacts-save.integration.test.ts` 4.
- **Neue Befunde, beide brauchen einen Menschen:** BUG-0368 — vier eingefrorene
  Testdateien (`access-watch`, `device-setup`, `pforte`, `media`) weichen seit den
  Umzügen vom 07.12. von main ab und sind nicht in `testChanges` freigeschaltet;
  damit melden `access`, `devices`, `inference`, `media` Regel 6 für immer rot.
  BUG-0369 — `dark-factory` ist technisch fertig (Hafen `DarkFabric` statt
  Fabric-Import), aber der eigene Test baut `new DarkFactory(...)` und verlangt den
  Fabric-Plan: schon die Hafen-Zeile wirft den Abdruck raus
  (`f6d05cb669 → 0f4c5bd273`, gemessen mit `withoutImports`/`digest`).
- **Lage danach (gemessen am Epic, nicht gefühlt):** alle noch offenen M3-Umzüge
  hängen an einem Tor — `discovery`, `devices`, `mockups`, `workspace`, `inference`
  und `fabric` Teil 1 tragen `Deps=Mensch:M4-<modul>`; `access`, `media`,
  `dark-factory` brauchen die `testChanges`-Entscheidung der CODEOWNERS. Agentisch
  frei ist nichts mehr; `code` war der letzte saubere Block.
- **CI-Flake, nicht als Pass verbucht:** auf dem reinen Doku-PR #956 war `verify` rot
  durch `packages/core/test/modules/sessions/recovery-parallel.test.ts`
  („recoverAll arbeitet parallel“, Zeitfall). Einmal neu gestartet, dann grün; der
  Fall gehört in die Familie der Zeit-Tests (BUG-0366/0367).

## 09.12.2026 — P106-Kette gelandet: swarm, scan, automations, team in main; Gate gelockert

- **Gemergt (Merge-Commits in main):** #918 swarm `17b8c800`, #926 scan `2a5c58f4`,
  #929 automations `72df9570`, #912 team `bd5329f6`. Stand danach: Kern-Module
  17 → **11**, `apps/hub/src/composition/legacy.ts` 784 → **720 Zeilen**. Am neuen
  main-Kopf lautlos: `check:arch`, `check:arch-ratchet`, `check:di`,
  `check:max-lines`, `check:feature-cycles`, `check:core-migration`, `check:epics`,
  `check:context`, `check:skills`, `check:commits`. Prüfbelege je Glied (sechs
  Dimensionen, Gate 0–E, Messzahlen) stehen auf den vier PRs.
- **Gate gelockert und gelebt:** Ruleset `main-gate` ohne `require_code_owner_review`
  (Patch von `SiLenTTz`, 15:18 UTC). Nachgeprüft: Required Check bleibt `verify`,
  dazu `non_fast_forward`, `deletion`, als Merge-Typ nur Merge-Commit. Seitdem
  mergen beide Seiten eigene PRs bei grünem `verify` — zuerst #950/#952/#954 ohne
  Owner-Pfad, dann die Kette. Regel steht in `AGENTS.md`, `docs/ci-runbook.md`,
  `git-workflow`-Skill und EPIC-P106 Vertrag 3.5 (PRs #952, #953).
- **Die Lehre aus der Blockade, jetzt Regel:** vier Freigaben auf #918 waren binnen
  zwei Sekunden als `review_dismissed` mit Akteur `SiLenTTz` entwertet; zusammen mit
  GitHub's Block der eigenen Freigabe war niemand mehr freigabefähig. Neu:
  **fremde Freigaben nicht entwerten**; ist eine Freigabe nicht erreichbar, kehrt
  eine Seite die Autorschaft um — so getragen durch #949 (gleiche Commits, gilt als
  gemergt, weil die Aufgaben-PRs landeten).
- **Offener Nachzug (nicht blockierend):** `node:*`, Netz- und TLS-Zugriff bleibt in
  `application/` bei swarm (`store.ts`, `coordinator.ts`), scan (`journal.ts`,
  `service.ts`, `fetch` in `backend.ts`/`backend-artex.ts`), automations (`fs`,
  `crypto`) und team (`net`, `tls`, `dns`); `infrastructure/` fehlt in swarm, scan
  und automations. Ein Nachzug-PR für alle fünf Flächen (auch `graph`). Freie
  P106-Flächen danach: `tasks`, `usage`, `prompt`, `devices`, `webchat`.
- **Fällig:** #939 (`@types/node` 22 → 26) bleibt rot in `verify` durch
  `packages/core/src/modules/devices/device-service.ts(78,37) TS2352`; Fix vor der
  Freigabe. Und: Git-Identität auf Kais Rechner ist `Jan Pfrommer
  <18572085+SiLenTTz@users.noreply.github.com>` — beide Seiten committen unter Jans
  Konto, während die PR-Autoren gemischt sind; unified stellen, bevor
  Review-Regeln wieder Personensachen prüfen. Der Haupt-Worktree
  `/home/kaib/repos/AncientVoid` war mitten in der Arbeit 26 Commits hinter
  `origin/main` — dort nicht bauen oder committen.

**Nachmittag/Abend 09.12.2026 (derselbe Abschnitt):**

- **BUG-0367 und BUG-0366 sind gemergt** (#955 `7d2787c8`, #956 `1becbf0b`): Timeout-
  Fälle im Parallel-Gate und die drei Flanken der Doku-Autoren-Wächter. Damit ist
  `test:fast` auf main wieder grün.
- **Die Sperre beim Umziehen ist der Test-Änderungs-Riegel, nicht der Code.** Regel 6
  vergleicht jeden Test mit einem Snapshot *und* verlangt in `testChanges` je Datei die
  Begründung. Zwei echte Lücken, gemeldet und dokumentiert: **BUG-0368** (#956, gemergt)
  — die Snapshots von `access-watch`, `device-setup`, `pforte`, `media` haben die
  `porten(...)`-Ergänzung vom 01.12. nie bekommen, weil die Dateien beim Eintrag noch
  nicht existierten: die Umzüge `access`, `devices`, `inference`, `media` sind dauerhaft
  blockiert. **BUG-0369** (#958, gemergt) — Eigen-Tests bauen ihre Module mit dem
  Konstruktor statt `CoreDeps`: `factory.test.ts`, `media.test.ts`,
  `inference-queue.test.ts`, `voice-mesh.test.ts`, `session-watch.test.ts`,
  `secrets-file.test.ts` (Seiteneffekt: auch `inference` und `voice` blockiert).
  Nachtragen kann das nur ein Mensch in `.core-migration.json`.
- **T106.57 `code` ist umgezogen (PR #957, Messzahlen im Abschnitt oben).** Die
  Präsentation bleibt **eine** Datei: `code.routes.ts` hält die eingefrorenen 422
  Zeilen mit einzeiligem Import und Hafenbindung direkt in der Abfragezeile — die
  angedachte Teilung in `explorer.routes.ts` ist nicht gebaut worden. Neu in der
  Composition ist `composition/code.ts` (13 Z., `codeSurface` für `artifacts` und
  `diagnostics`); ein `registerCodeFeature` gibt es nicht. Im Kern bleiben
  `containedFile`, `desktopEnv`, `CODE_SEARCH_EXCLUDES`, `parseTestResults`
  ( Adapter ), `zipStore` und `normalizeTsPath` ( Fabric ). Zwei Wächter-
  Fundstellen korrigiert: `check:max-lines` (der Ausnahme-Pfad von `explorer.ts`
  zieht mit, Liste bleibt 92) und `check:knip` (22 Funde, weil die Flächen-Tür die
  Kern-Barrel-Fläche 1:1 nachbaute — Tür auf Genutztes gestutzt, fünf nur innerlich
  gebrauchte Exporte innenliegend). Lehre: der Umzug endet nicht mit dem Umzug.
- **Gate-Flanke: BUG-0370 — gefunden, gemeldet, gefixt (PR #960).**
  `apps/hub/test/tutorial-schritte.test.ts` verliert im Teardown: `ENOTEMPTY` im eigenen
  Temp-Ordner, weil `app.close()` zurück ist, der Rest-Flush (Event-Store,
  Session-Ordner) aber weiterschreibt. Belege: JUnit-Artefakt des Laufs 48353280221
  (`gh run download <lauf> --name vitest-junit`, 1 Fehler von 5080 Fällen, genau diese
  Datei), lokal dreimal `Tests 2 passed (2)`; Wettlauf nachgebaut — ohne Wiederholung
  12/12 `ENOTEMPTY`, mit `maxRetries: 10, retryDelay: 100` 12/12 durch. Dasselbe Muster
  ohne Wiederholung steht in 91 Testdateien; Sammel-Fix (gemeinsamer Aufräum-Helfer) ist
  als eigene Aufgabe in der Akte.
  **Zwei Lehren, die beim nächsten Mal Zeit sparen:** (1) `check:ids` verlangt je
  Bug-Akte den **Frontmatter-Block** (`id`, `slug`, `status`, `severity`, `area`,
  `instance`, `commit`, `epic`, `created`, `reporter`) **und** die **Indexzeile in
  `bugs/README.md`** — die Datei allein reicht nicht, der Gate-Lauf 48367481292 fiel
  genau darauf. Das `bug-report`-Skill beschreibt den Frontmatter nicht; nachziehen.
  (2) **Worktree-Pfade sind eine echte Fehlerquelle:** Commit `6172cc84` (in #957)
  kündigte Testdatei und Akte an, enthielt aber nur `PROGRESS.md` — die Änderungen
  waren in einem anderen Arbeitsbaum gelandet. Beim Nachliefern stellte sich zudem
  heraus, dass die dortige Testdatei von einem alten Stand stammte und die
  Sessions-Flächen-Bindung von main zurückgedreht hätte; der Fix sitzt jetzt als
  4+/1−-Diff auf main. Nach einem Push **die Dateiliste des Commits nachlesen**
  (`git show --stat`), nicht nur seine Botschaft.
  `gh run download <lauf> --name vitest-junit`.
- **Verlustregel für PROGRESS:** Einträge aus den scan-, automations- und team-Zweigen
  sind in den Merge-Konflikten dieser Zweige untergegangen (Konflikt jeweils auf main
  gelöst). Nach einem Merge, der PROGRESS berührt, **nachprüfen, dass die Einträge in
  main stehen** — sonst schreibt die nächste Sitzung gegen eine veraltete Lage.
## 08.12.2026 — Jans Kette halbiert: vier PRs gemergt, swarm hängt an Dismissals von seiner eigenen Seite

- **Gemergt (Merge-Commits in main):** #935 Bug-Akten BUG-0366/0367 `ff14fa8427` (direkt, kein
  CODEOWNERS-Pfad), #914 ADR-0148/0149 `d5da4a2fb1`, #931 Dependabot-Automatik plus
  typescript-Exaktpin `34260bd6af`, #934 `search` nach `features/search` `a7d6edda16`.
- **PR #931 geprüft statt vertraut:** das Lockfile löst `typescript` schon auf 6.0.3 (lokal
  installiert, `npx tsc --version` = 6.0.3) — der Exaktpin ändert am Installationsbild nichts.
  `versioning-strategy: increase-if-necessary` hält künftige Patch/Minor-PRs vom `package.json`
  fern; Exaktpins bleiben Freigabefall.
- **PR #934 geprüft:** Köpf-Guards lokal lautlos (arch, arch-ratchet, di, max-lines,
  feature-cycles, knip, context, epics, ids, skills, commits), `--moved search` OK, `tsc` 0;
  `apps/hub/test/features/search` 5 Dateien / 55 Fälle grün, **6 Fälle übersprungen** (brauchen
  `qmd`, zählt nicht als Pass). Neu: `application/ports.ts` (nur `SearchDb`),
  `composition/search.ts` mit `wireSearch(wiring)`.
- **Blocker der Kette, nicht der Code:** #918 (`swarm`) ist checks-grün und dreimal von mir
  freigegeben (13:40:02, 13:45:21, 13:54:48 gegen Kopf `4528ab96`); jede Zustimmung wurde binnen
  zwei Sekunden von `SiLenTTz` als `review_dismissed` vermerkt (13:40:04, 13:45:22, 13:54:50).
  `main-gate` verhindert das direkte Mergen; `--admin` habe ich nicht benutzt. #926/#929/#912 sind
  checks-grün, bleiben aber unreviewt, weil ein späteres Stapelglied sonst seine Vorgänger
  ungeprüft mitnimmt. Statuskommentare auf jedem PR hinterlassen.
- **#939 (`@types/node` 22 → 26) bewusst nicht freigegeben:** `verify` rot durch
  `packages/core/src/modules/devices/device-service.ts(78,37) TS2352` (`ExecException` →
  `ErrnoException` überlappt mit den 26er Typen nicht mehr). Fix gehört in einen eigenen PR.
- **Eigene Korrektur:** ich hatte behauptet, T106.28 verlange „application-Dateien ohne `node:*` =
  0“; dieser Satz steht nicht im Epic. Regelnd sind Review-Checkliste 3.6 Punkt 2 und die
  Schichttafel in `docs/architecture.md`; main trägt bereits 24 solche application-Dateien in 13
  Flächen (`graph` steht als „Nachzug nötig“ im Epic). Nachzug-Punkte: `swarm/application/
  {store,coordinator}.ts`, `search/application/{project-discovery,project-policy,
  session-text-index}.ts`.
- **Nach der Kette fällig:** Kreuzbelege T106.23/29/30/31 (und T106.28, dessen Beleg auf den
  Zweig-Commit `2b71344e…` statt auf den Merge-Sha zeigt) als Beleg-PR nach Muster #900.
  team (#912) braucht nach den vier Abhängigkeits-Mergs (#937/#940/#941/#938) einen Lockfile-
  Nachzug, nicht Handarbeit.

## 08.12.2026 — P106 M3: attachments, forge, notifications, approvals umgezogen

**Ziel:** Mittlere Module aus `packages/core` in Feature-Schichten (M3), Sperrklinke hält.

**Erledigt (verifiziert, Auto-Merge scharf):**
- #882 `attachments` (T106.49): Fläche `apps/hub/src/features/attachments`, `composition/attachments.ts`.
  Extraktor `extractText` und `SettingsStore` nach `packages/core/src/platform`.
- #883 `forge` (T106.49): Fläche `features/forge`; Journal und Dienst liegen in `infrastructure/`
  (sie nutzen `node:*`), `application/` hält nur Häfen (`ForgeJournal`, `ForgeServiceApi`, `ForgeGit`).
- #888 `notifications` (T106.71): Fläche `features/notifications`, `NotificationDraft` nach contracts,
  `projectName` ohne `node:path`; Kern-Tests nutzen ein Doppel (`test/support/notifications-double.ts`),
  die echten Texte reichen `realNotificationHelpers` in `session-manager.ts` nach.
- #890 `approvals` (T106.46): Fläche `features/approvals` (application: api, ports, decision-types,
  approval-service, operation-store). Kanten von `knowledge` und `scan` laufen über eigene Ports
  (`KnowledgeApprovals`/`KnowledgeOperations`, `ScanApprovals`/`ScanOperations`) — Regel D1. Formen
  `OperationDecisionSource`, `DecideResult`, `ApprovalDecisionListener`, `SecretHoldReport` nach
  contracts. Besitz in `composition/approvals.ts` (`wireApprovals`, `wirePermissionBridge`);
  `legacy.ts` bleibt bei 940 Zeilen, weil das bridge-Wiring mit hinüberzog.
- #891 `knowledge` (T106.19): Fläche `features/knowledge` (application: knowledge.service,
  mcp-source, ports, api), Fabrik `createKnowledgeFeature`, Besitz `composition/knowledge.ts`,
  Instanz reicht `app.ts` ein — deshalb bleibt `legacy.ts` bei 940. MCP-SDK-Abhängigkeit von
  `packages/core` nach `apps/hub` gezogen. Kante `scan → knowledge` weg (Kern verliert 437 Zeilen).
- Sperrklinke (Stand #891): Module 29, Kanten 8, Feature-Dateien mit core-Import 47, RouteDeps 55,
  `legacy.ts` 940 — alles auf oder unter main.

- #907 `runs` (T106.47): Flaeche `features/runs` (application: derive, estimate, evaluation,
  evaluation-summary, turn-metric-store, ports, api), Fabrik `createRunsFeature`, Besitz
  `composition/runs.ts` und `composition/statistics.ts`; `legacy.ts` bleibt bei 811
  Zeilen (main: 811).
- #911 `statistics` (T106.27, Zielzweig `feat/p106-t106-47-runs`): application traegt
  distribution, gate-wait, rollup, session-facts, session-statistics, swarm-statistics,
  tool-statistics, turn-statistics plus `api.ts` und `ports.ts` (`StatsDb`, `StatsSessions`,
  `StatsSwarmStore`); presentation importiert kein `@ancientvoid/core` mehr, der unbenutzte
  `db`-Parameter des StatisticsService fiel. Fabrik `createStatisticsFeature({ db, deriveTurns })`,
  der `deriveTurns`-Hafen kommt aus runs (D1). Kern 20 → 19 Module,
  `packages/core/src/modules` 36.637 → 35.350 Zeilen. Tests:
  `apps/hub/test/features/statistics` 8 Dateien / 45 Fälle grün (routes.test.ts wanderte mit);
  core-migration `--moved statistics` Regeln 1–6; rollup-, session-facts- und routes-Test stehen
  als verstärkte Dateien in `.core-migration.json`.
- #908 `issues` (T106.21, gemerged 8d8e7021): Fläche `apps/hub/src/features/issues`
  (application: bridge 164, ports 35; domain: prompt 23, token 9, types 49; index 38;
  infrastructure: github-client 96, issue-journal 185 = 599 Zeilen), Besitz
  `composition/issues.ts` (`wireIssues`), Zugang zu `access` über das Vertragswort
  `SECRET_HELD` statt der Klasse `SecretHeldError`, `IssueView`/`WorkflowRunView` nach
  contracts (die Automations-Fläche braucht sie). Kern 19 → 18 Module,
  `packages/core/src/modules` 35.350 → 34.798 Zeilen, `legacy.ts` 784. Test 10 Fälle grün am
  neuen Ort; verify und vier e2e-Shards grün.

**Drei Lehren aus dem doppelten issues-Umzug (gemessen, 07.12.2026):** (1) Dieselbe Aufgabe
lief parallel zweimal — meine Zweitversion (application + index-Fabrik, Commit 6883dd4d, lokal
`spare/p106-t106-21-zweitversion`) wurde nicht als PR gestellt, damit es keinen zweiten PR für
dasselbe Modul gibt. Vor einem Umzug also: `gh pr list --search <modul>` und die offenen Zweige
`feat/p106-t106-*` prüfen. (2) Ein PR, dessen Basis ein **Feature-Zweig** ist, bekommt keinen
CI-Lauf (`ci.yml` triggert nur auf main) und Auto-Merge ist dort wirkungslos — Umzüge immer
gegen main stellen. (3) Ein PR des **anderen Kontos** blieb trotz grüner Checks `BLOCKED`: die
Basisschutzregel verlangt eine Genehmigung; erst `gh pr review <nr> --approve` (mit eigener
Prüfung des Diffs) ließ `gh pr merge --merge` durch. Belegzeilen brauchen den vollen
40-stelligen Sha (`epic-status.mjs`, K3).

**Zwei Lehren der Kette:** ein PR gegen einen **Feature-Zweig** bekommt keinen CI-Lauf (ci.yml triggert nur auf main) und Auto-Merge ist dort wirkungslos — #911 mergierte ungeprüft in den runs-Zweig. Umzugsketten also vermeiden, sonst gilt das Gate nicht. Und der Beleg-Wächter `scripts/epic-status.mjs` verlangt `Beleg: <PR-URL> @<40-hex>`; ein Kurz-Sha ergibt einen K3-Fund.


- **Behobener Eigenschaden (#890):** ein Regex-Umbau hatte Importzeilen im ganzen Repo umgeschrieben —
  auch in Template-Strings. Der fabric-Qualifikations-Fixture fehlte die generierte Zeile
  `import { dirname, join } from "node:path";`, CI rot mit `ReferenceError: dirname`. 123 Dateien auf
  main zurückgezogen, 17 echte approvals-Importe nachgezogen; Fixture-Test 2/2 grün. Lehre steht in
  `docs/how-to-modul-aus-core-umziehen.md` (Fallstriche).
- **Warten auf Menschen-Tor:** die Ruleset `main-gate` verlangt eine zustimmende Review (Jan);
  Auto-Merge steht für #882, #883, #888, #890, #891 bereit — `verify` grün, Merges folgen auf Review.

**Vierte Schicht (08.12.2026, Lage nach Reviews):** Die Merges hängen an der **Owner-Review**,
nicht am Code: `main-gate` verlangt `require_code_owner_review`, CODEOWNERS deckt
`packages/core/**`, `.core-migration.json`, `scripts/check-*.mjs`, `apps/hub/src/modules|features/**`,
`epics/EPIC-P106-*.md` und `e2e/**` ab — eigene PRs kann man nicht selbst freigeben, es braucht die
Zustimmung des anderen Kontos (so merge-te Jans #907 erst nach meiner `gh pr review --approve`).
Auto-Merge steht auf #927 (harness: verify, e2e-pr, vier e2e-Shards grün), #891 (knowledge: main
113 Commits nachgezogen, die zwei roten Tests `features/statistics/routes` 6 und
`sessions/recovery-parallel` 3 sind am frischen Stand grün, knowledge 37 Fälle) und #900.
Grund für den roten harness-Wächter war ein **zweiter `harness:`-Eintrag** in `.core-migration.json`
(der Wächter zählt den letzten; der alte verlangte 19 Tests aus einem Stand, in dem
`custom-models.test.ts` noch bei harness lag) — auf die sechs eigenen Dateien korrigiert (21 Fälle,
71 Prüfungen); BUG-0365 meldet, dass connections mit eigenen Dateien nur 16 zählt. Auf Jans #918
der Grund für das rote verify behoben (Beleg-Sha auf 9 Zeichen gekürzt, `check:epics` will 40 —
Fix 5322fce7) und ein inhaltlicher Befund hinterlassen: seit der Schichttafel (#923) fordert
T106.28 „application-Dateien ohne `node:*` = 0“, dort tragen aber
`features/swarm/application/store.ts` (node:fs) und `coordinator.ts` (node:crypto) welche — keine
Gate-Verletzung (die Wächter prüfen Importgrenzen), also Kommentar statt Blocker. Eigener Schaden:
ein Kommentar mit Backticks in doppelt zitierter Bash-Zeile wurde weginterpoliert; gelöscht und über
`--body-file` neu gepostet. Regel: Markdown-Kommentare immer über Datei, nie durch doppelte
Anführungszeichen.

**Erkenntnis für die nächsten Umzüge:** `application/` bekommt kein `node:*` (Datei-/Prozessablage
bleibt `infrastructure/`), aber **Kern-Tests dürfen nur `application/`-Dateien einer Fläche
importieren** — dep-cruiser meldet `verdrahtung-nur-in-composition` für `index.ts` und
`infrastructure/`. DB-dienende Dienste müssen daher in `application/` liegen (Vorbilder:
`identity/application/token-hash.ts`, `reviews/application/review-store.ts`). Offener Fund bleibt
`features/graph/application/scan.ts` (nutzt `node:child_process`).

**Nächste Schritte:** `knowledge` (418 Z., Ports liegen schon durch #890), `harness` (350),
`runs` (468), `loops` (412), `issues` (552). Große Brocken danach: `fabric`, `sessions`, `code`,
`team`, `statistics`, `dark-factory`. `workspace`, `devices`, `inference` bleiben zu (T106.41,
T106.35, T106.51; Tor `M4-<modul>`).

## 07.12.2026 — Sperrklinke gegen main; graph und connections ohne Feld in der Routen-Sammelkiste

**Ziel:** M3-Kleines zu Ende führen, ohne dass `RouteDeps` und `composition/legacy.ts` weiterwachsen.

**Erledigt (verifiziert):**
- Sperrklinke in `check:core-migration` (PR #875, wartet auf Freigabe): Module, Kanten zwischen
  core-Modulen, Feature-Dateien mit core-Import, Felder in `RouteDeps` und Zeilen in
  `composition/legacy.ts` dürfen gegenüber origin/main nicht steigen; Zeilen in core +50.
- #869 (`graph`) und #854 (`connections`) darauf umgebaut: Fabrik gibt ein Feature mit
  `registerRoutes`, das composition-Modul bindet den Hafen, der Einstiegspunkt ruft die
  Registrierung. `registerConnectionRoutes(app, ctx, conn)` und
  `registerHarnessRoutes(app, ctx, harness)` nehmen die Dienste als **Parameter**. harness — noch
  nicht umgezogen — importiert nicht aus `features/connections`, sondern definiert seinen eigenen
  schmalen Port (`HarnessModelRegister`, `HarnessPiWriter`) über Contracts-Typen. Checker aus #875
  in beiden Zweigen: „nichts gewachsen gegenüber origin/main".
- Zwei weitere Kleine umgezogen: #873 `player`, #874 `entire` (der Kern verliert seine
  Implementierungsbindung auf `entire` und bekommt den Hafen `TrailBridge`).
- #872 behebt die Frischhalte-Drift in `docs/stoerfall-kriterien.md` (Kategorie Struktur/Umzug);
  main war dadurch rot, damit war jedes Gate blockiert.

**Belege (gezielt, kein Breitlauf):** connections 22, graph 21, entire 21 + dark-factory 27,
player 8/4/2, loops 15, server 50 grün / 1 übersprungen, route-inventory grün; je Zweig
`check:core-migration` (Regeln 1–6), `check:di`, `check:knip`, `check:max-lines`, `check:arch`,
`check:arch-ratchet`, `check:feature-cycles`, `check:epics`, `check:context`, `check:names`,
`check:ids` OK; tsc 0, eslint leer.

**Grenze (Nutzerentscheid 07.12.2026):** `workspace`, `devices`, `inference` bleiben bis
freigegebenem Schnittplan (T106.41, T106.35, T106.51; Tor `M4-<modul>`). Ein Modul `memory-graph`
existiert nicht — die Nachbarn heißen `graph` (#869) und `knowledge`.

**Abends nachgelegt (07.12.):** `attachments` (449 Z., T106.58) als #882 und
`forge` (764 Z., T106.49) als #883 hinausgeschickt — beide mit `verify`
success auf dem Kopf nach main-Merge. Drei Lehren aus dem Tag:
1. **`check:context` gehört vor jeden Push.** Beide PRs fielen zuerst dort:
   Frischhalte-Review für `docs/architecture.md` war fällig (über 150 Commits
   in `packages/`+`apps/` seit letzter Berührung). main hat die Stelle am
   07.12. gefrischt (`12aa227d`), die Zweige tragen main-Stand.
2. **`application/` bekommt kein `node:*`** — die Schichttafel in
   `docs/architecture.md` sagt es, kein Guard prüft es, und die forge-Fläche
   war genau dort falsch gelandet. Nachgezogen: Journal und Dienst nach
   `infrastructure/`, presentation nur über die application-Häfen
   (`ForgeJournal`, `ForgeServiceApi`, `ForgeCacheEntry`). Gilt für alle
   künftigen Umzüge: Dateiablage ist immer infrastructure. Beim Nachzug ertappt:
   `features/graph/application/{scan,diagnose}.ts` benutzen `node:child_process` und `node:fs`
   (#869, gemergt) — die Regel ist nicht gesperrklinenfest, der Nachzug ist offen.
3. **Zweig auf altem main → Vorsicht beim Rebase.** #882 führte kurz
   unbewusste Rückgänge mit (eigener Checker, graph-/player-Stände). Behoben
   durch main-Merge mit Auflösung zugunsten von main; Diff gegen main danach
   auf Fremdänderungen geprüft. Kein Force-Push.

Neue Wartezeit im Gate: seit 30.11. laufen auf PRs, die PWA-/e2e-/contracts-
Pfade berühren, vier **informative** `e2e-pr-shards` (ADR-0134). Sie halten
`mergeStateStatus` auf `BLOCKED`, bis sie fertig sind — Auto-Merge lässt sich
vorher nicht scharf stellen (#882, #883 betraf es).

## 06.12.2026 abends — P106-Welle: T106.17, T106.25, T106.42 und T106.9 gemergt

**Erledigt (verifiziert, gemergt):** T106.17 `artifacts` (PR #843, Merge `95b90cd8`),
T106.25 `skills` (PR #845, Merge `95b90cd8`) und T106.42 `identity` (PR #847, Merge
`8a41b05490310ca22394c783cec92d04230d3fc1`) und T106.9 `observability` (Jans PR #838, Merge
`a889877b7499969826f120736d402fda311b8159`) und T106.43 `diagnostics` (PR #849, Merge
`ac6445654f30156d19b80ca0ec5c92652fce8da6`) — dazu T106.4 `sessions` und T106.20 `commands`.
In der Epics-Checkliste stehen die 40-stelligen Belege (K3 in `scripts/epic-status.mjs` verlangt
diese Form). T106.42 war der erste Umzug mit einer geteilten Instanz: `get database()` ist aus
`TokenService` geflogen, die **Composition besitzt die eine Hub-Datenbank** und reicht sie als
`db` an die Routen (Weg B1).

**In Arbeit (Zweige gepusht, Auto-Merge gestellt, Jan als Reviewer):**
- Jans Review-Fund zu diesem Zweig ist behoben: die Top-Level-Datei `tty size` war fehlgeleitete
  PTY-Probe aus den Terminal-Tests (sie tippen `stty size`); sie ist entfernt und steht jetzt in
  `.gitignore`, damit sie nie wieder in einen Merge gerät.
- T106.17 `artifacts` → `features/artifacts`, PR https://github.com/securesight-ai/AncientVoid/pull/843
  (Ports `OrdnerDateien`, `AnhangAblage`; verify + gate + alle vier e2e-pr-Shards grün).
- T106.25 `skills` → `features/skills`, PR https://github.com/securesight-ai/AncientVoid/pull/845
  (`check:core-migration --moved skills` OK Regeln 1–6; 30 Feature-Tests + 47 Sessions-Tests grün).
- Zwei Fundstellen an Jans observability (in PR #838 notiert, nicht blockiert): core-testseitige
  Kante in `packages/core/test/support/session-manager.ts` (nach dem Muster
  `skill-chain-double.ts` entkoppeln) und doppelte Hafen-Form (`HealthStorePort` in
  `route-context.ts` gegen `HealthStore` in `features/observability/application/ports.ts`).
- T106.73 `push` → `features/push` (Zweig gepusht, PR folgt): Dienst in `application/push.service.ts`,
  Versand-Näht `infrastructure/web-push.sender.ts`, öffentliche Typen `application/api.ts`, vier Häfen
  in `application/ports.ts` (auch der Textbaum: `ServerMessageRenderer` statt Import aus
  `modules/notifications` — die Kante war die eigentliche Blockade), Fabrik `createPushFeature(PushPorts)`,
  Composition `wirePush`. Paketkante wandert mit: `web-push` + `@types/web-push` von core nach apps/hub.
  Tests 10 + 1 grün, `test/server.test.ts` 50 grün / 1 übersprungen, route-inventar-Guard grün,
  check:di OK, check:knip 0, check:arch 0 (Baseline um 6 tote Einträge verkleinert),
  check:core-migration exit=0, typecheck 0.
- T106.70 `desktop` → `features/desktop` (Zweig gepusht, PR folgt): Quelle (211 Z.) liegt in
  `application/desktop.service.ts` mit Hafen `DesktopDb` (kein `@ancientvoid/core`-Import im Feature,
  Regel 3), öffentliche Typen in `application/api.ts`, Factory `createDesktopFeature({ db })`,
  Composition-Bindung `wireDesktop`. Der eine Kern-Test lief nach `apps/hub/test/features/desktop/`
  (8 Prüfungen grün), companion-Test 11 → 13 grün, `test/server.test.ts` 50 grün/1 übersprungen,
  route-inventar-Guard grün, check:arch 0 (Baseline um 6 veraltete Verstände verkleinert),
  check:core-migration Obergrenzen exit=0, typecheck 0.
- Nächste Kandidaten in M3: T106.43 `diagnostics` (Ports für `code`), T106.44 `harness`; dazu die
  fünf Knoten ohne Kernrest (`intents`, `plugins`, `prompt`, `prompt_packages`, `push`).

**Entscheidungen (gelten für die folgenden Umzüge):**
1. **Geteilte Instanzen: Weg B1** — `composition/` erzeugt sie einmal und reicht sie weiter;
   Instanz-Identität zählt (T74.6/ADR-0019).
2. **D1 („keine Feature-Importe untereinander") ist der Engpass, nicht core.** Wer wie
   `features/prompts` Verfahren eines anderen Features braucht, bekommt sie **durch den
   Route-Kontext** (`ctx.deps.skills.…`) oder über einen eigenen Port, gebunden in
   `composition/`. Direkte Importe sind verboten und landen im Ratchet.
3. **D2:** Verbraucher außerhalb von `composition/`/`main.ts` dürfen `index.ts` und
   `infrastructure/` eines Features **nicht** importieren — Typen für Verbraucher gehören in
   `application/api.ts` (Muster `commands`, `vault`).
4. **D4:** Feature mit Schichten braucht `createXxxFeature(ports)` mit genau einem Pflicht-
   Parameter. Für `skills` ist das `projectRoots` — vorher Konfigurationswissen in
   `route-context.ts` (BUG-0021), jetzt `skillsFor`/`catalogRootFor` im Feature.
5. **Core-Tests dürfen kein Hub-Feature importieren.** Lösung: Test-Doppel in
   `packages/core/test/support/` (`skill-chain-double.ts`) bzw. Nachreichen der echten Helfer
   über `artifactHelpers` (`session-manager.ts`). Beides ist beschriftet und wurde gegen die
   früheren grünen Läufe verglichen — kein stiller Defekt.

**Bekannte Probleme:** `#838` ist DIRTY (Rebase nötig). Der Wächter `/tmp/av-pr-monitor.sh`
(PI: alle ~12 min) meldet Merges und Hub-Shas nach `/tmp/av-monitor.log`.

**Nächste Schritte:** nach Merges von #843/#845 — Belege in EPIC-P106 (T106.17, T106.25),
Auslieferung auf den Hub nach `ancientvoid-hub-ausliefern` (Neustart nur ohne laufenden Zug),
dann T106.26 `dark-factory` oder die Schnittplan-Aufgaben T106.34/T106.36 (Wer nicht gesetzt ist).

---


Kai entschied **B1**: die Composition besitzt die Instanzen, nicht sessions. Umgesetzt
in PR #836 (Branch `feat/p106-t106-4-teil3`, `verify` grün, Auto-Merge gestellt,
Code-Owner Jan angefragt). Beleg: `check:core-migration --edges sessions` = **0**
(zuvor 11 Kanten, nach Teil 1+2 = 4).

Was sich änderte: `composition/sessions.ts` erzeugt **eine** `OperationStore` pro Hub
und reicht sie an sessions (`collaborators.approvals.operations`), scan und die
Knowledge-Route; `SessionManager.operations()` ist weg — ein Zweitexemplar ist damit
nicht mehr baubar (`OperationStore.exact()` hängt an ihrer `unredacted`-Map, T74.6/ADR-0019).
Ebenso aus der Composition: `WorkspaceRuntime`, `ServiceSupervisor`,
`ManifestApprovalStore`, `CheckoutLeaseStore` (Lese-/Schreib-Lease-Generation und
Setup-Journal bleiben pro Hub einmal). Formen bleiben beim Verbraucher:
`packages/core/src/modules/sessions/application/workspace-ports.ts` (179 Z., schmale
Ports, Datenformen kopiert statt `shared/` — Regel 7, Bedarf als Issue zu melden).

Budget ohne Deckenerhöhung gehalten: `check:core-migration` OK (coreLines 48 4xx unter
48 506), `check:max-lines` OK mit **unveränderter** Ausnahmeliste (92 == origin/main);
session-manager-runtime.ts 1584 → 1574, composition/legacy.ts 951 → 952.

Offen nach Merge: K7/K8-Messung für T106.4 (Epics-Ausstiegskriterium „K7 und K8 danach
messen"), Menschen-Abnahme nach EPIC-000, und der Hub läuft noch auf `eee643d1` vom
03.12. — Auslieferung des Stands nach `ancientvoid-hub-ausliefern` (Neustart nur ohne
laufenden Zug).


## 02.12.2026 — Hub von c9181194 auf 243e9726 (262 Commits), sauber übernommen

Lage: Der laufende Hub (Start 30.11. 14:19) stand auf `c9181194`, main war **262 Commits
voraus** (`243e9726`, Loop-Aufgabenliste EPIC-P96 UI-1). Ausgeliefert nach dem üblichen
Ablauf: DB + WAL nach `data/backups/hub-vor-auslieferung-2026-12-02.db{,-wal}` kopiert,
altes PWA-Bundle nach `data/backups/pwa-dist-c9181194-2026-12-02.tar.gz`,
`git pull --ff-only`, `npm install` (neues Workspace **apps/broker**, EPIC-P97; plus
`@fastify/static` 11, `@xterm/addon-search`, knip/vitest-Punkte), PWA-Neubau
(`assets/index-DK3aL78I.js`), Neustart über `/tmp/hub-update-2026-12-02.sh`
(detacht, Protokoll `/tmp/hub-neustart-watch.log`, Rückbau auf `c9181194` eingebaut).

Nachweis: health 200 nach 2 s, `runtimeSha == checkoutSha == pwaSha == main == 243e9726`,
`runtimeDirty` false, `consistent` true, `recovery finished recovered: 9 failed: 0 reaped: 0`,
keine Fehler im Journal seit Neustart, fünf tmux-Worker blieben erhalten (die eigene
Session lief währenddessen weiter). `/api/vcs-surfaces` und `/api/settings/pentest`
liefern 401 statt 404 — die Datei `apps/hub/src/modules/vcs/vcs.routes.ts` existiert in
`c9181194` noch nicht, der alte Prozess konnte die Route also nicht haben. Rückfall-Stand
für einen erneuten Neustart: `c9181194` (Bundle im Backup).

Neues sichtbar geprüft (Kratz-Hub auf 7399, eigene DB, Token nur gegen diese DB):
Der Zugangs-Vermittler (EPIC-P97) scannt beim ersten Start und meldet
`/home/kaib/.config/Deskflow/tls/deskflow.pem` **Modus 644** und drei Schlüssel ohne
Passphrase — die Glocke im Live-Hub zeigt dieselbe Meldung. Pentest-Seite erklärt ehrlich,
dass der `pentest`-Block in `hub.config.json` fehlt (bewusst nicht gesetzt).

Fund + PR #678: Die Pentest-Statuszeile klebt (`configuration unreadablenever checked`) —
Inline-`gap` ohne Flex-Container; Rechtecke gemessen Abstand 0, mit injiziertem
`display:flex` 8 px. Fix (3 Zeilen CSS) als PR #678 gestellt, main nicht angefasst.

## 01.12.2026 — Terminal in herdr: Neuzeichnen und Auswahl (Sitzung ee88001e, zweite Runde)

Lage: Nach #653 meldete das Handy „geht noch nicht, Darstellung noch nicht
korrekt" — die Arbeit läuft in **herdr** (TUI). Zwei weitere Defekte, PR #658
gemergt (ea0dc30d): BUG-0332 der 64-KB-Backlog ist für herdr ein Schwanz
ohne Anfang (eine Vollzeichnung ~8–9 KB) → nach dem Wiederanhängen zerstückelte
Panels; jetzt stößt der Hub per doppeltem SIGWINCH ein Voll-Neuzeichnen an.
BUG-0333 herdr schaltet Maus-Tracking, xterm schaltet dann die Auswahl ab →
die Touch-Geste trägt Shift; dazu Taste „Markieren" (Ziehen ohne Langdruck).
Hub um 23:55 per Wachhund neu gestartet (runtime == checkout == pwa ==
ea0dc30d); die Leer-Messung zählt Terminal-Sitzungen (`script`) seitdem nicht
mehr als Zug. Offen: Menschen-Abnahme am Handy in herdr (P000 T000.47).

## 01.12.2026 — Terminal-Fixes gemergt, Hub auf da551606 (Sitzung ee88001e)

Lage: Nutzerreport „falsch dargestellt, überlappen, nichts kopieren" —
drei Defekte gefixt und mit PR #653 gemergt (da551606): BUG-0331 UTF-8 über
PTY-Chunk-Grenzen (Hub, `StringDecoder`), BUG-0329 Touch-Auswahl per
Langdruck (xterm.js hört nur auf Maus), BUG-0330 Maus-Auswahl unter
UI-Zoom (visuelle vs. Layout-Pixel). Nicht unserer: Readline mit
mehrzeiligem Starship-Prompt bei schmalem Terminal (ADR-0087 Nachtrag
01.12.). Hub um 23:14 per Wachhund neu gestartet — der Prozess stand seit
16:55 auf d4c07b7b und hing damit auch hinter ADR-0140 (Loop-Start wählt
Agent und Modell); jetzt runtime == checkout == pwa == da551606.
Offen: Menschen-Abnahme der Geste am echten Handy (P000 T000.47).

## 30.11.2026 — Vier PRs gemergt, Hub auf neuen Stand (Sitzung 4c66915b)

Lage: Auf Nutzerauftrag die vier offenen PRs gemergt — #527 Dark Factory
autonom (e15e1184), #529 Lauf-Leiste am Handy in einer Zeile (ca7c0d65),
#530 Vorgabemodelle glm-5.4 (1f1ac28a), #526 Bug-Doku (8572743a). Der
Escape-Bug führt die Nummer **0303**: 0301 war parallel durch PR #528 belegt
und 0302 durch PR #532 — umnummeriert wie früher 0210 und 0282 (Issue #525
und PR-Titel nachgezogen). main = 8572743a, kein offener PR.
`hub.config.json` trägt seit 01:30 die Defaults glm-5.4 (opencode
und sein zweiter Fabrik-Adapter, maki, dsh, omp, aider) sowie
gpt-6.2-sol (codex); Sicherung
`~/.config/ancientvoid/config-backups/hub.config.json.before-model-defaults-glm-5-4-2026-11-30`.
Der laufende Hub (37c3526c, Start 01:47) meldet sie bereits über
`/api/adapters/:id/models` — live je Pfad „OK“ geprüft (maki, dsh, omp, aider,
codex, Factory-Anthropic-Pfad; ein glm-5.4-flash gibt es nicht).
Rückfall-Stand für den Hub-Neustart: 37c3526c (ausgeliefert, deployment
konsistent). Wiederaufnahme bei Abbruch: (1) Haupt-Checkout `git pull
--ff-only`, `npm -w @ancientvoid/pwa run build`, Bundle-Kenner notieren;
(2) DB-Kopie nach `data/backups/hub-vor-auslieferung-*.db`; (3) Wachhund
starten — Leerlauf über `/api/health` → `sessions.byStatus` (workerRunner
ist tmux, der Kindprozess-Test des Skills reicht hier nicht), Protokoll in
`/tmp/hub-neustart-watch.log`; (4) Nachweis: drei Shas gleich main,
`runtimeDirty` false, Feature-Route 401 statt 404, Defaults über die Hub-API.

## 27.11.2026 — EPIC-P90 angelegt; Hub-Neustart auf Auftrag des Nutzers

Lage: `epics/EPIC-P90-namen-scroll-prompt-enhancer.md` neu (Namen mit
Ursprung/Fokus/Übergabe-Badge, Chat-Scroll-Repro, Prompt-Verbesserer mit
Settings-Pin, deterministischem Scan und Go-Regel-Messlauf) — Doku-Commit auf
Branch `ancientvoid/6eeeb972-…`, PR nach `main`, Auto-Merge gestellt.
Umsetzung T90.1–T90.8 hat noch nicht begonnen; ADR-0127 offen.
Wiederaufnahme: bei Abbruch hier weiter — epics/EPIC-P90 …, Reihenfolge
T90.1 → T90.2/T90.3 und T90.4 → T90.5 → T90.6 → T90.7 → T90.8.
Hub-Neustart (Nutzerauftrag, ohne neuen Code: main unverändert
`ae50cbd9`, version.json dirty:false); Rückfall-Stand = `ae50cbd9`.

## 26.11.2026 — Prompt-History im Composer ( ↑/↓ + Handy-Chip)

Neu: der eigene Prompt-Verlauf pro Sitzung liegt **am Gerät** (`localStorage`,
Schlüssel `ancientvoid.promptHistory.<sessionId>`, max. 50, Duplikate zusammengezogen) —
bewusst **nicht** der Hub-Ring, weil der Modell-Kontext meint, nicht die Eingabegeschichte.
Tastatur: ↑ (nur bei leerem Feld oder Cursor am Anfang — sonst blockiert) und ↓; eigener
Entwurf bleibt beim Blättern erhalten und kommt per ↑/↓ oder Esc zurück. Handy: Chip
`↑ History · n` unter dem Feld öffnet eine Liste im Lesefluss, ein Tipp lädt ins Feld.
Der Ring wird beim Senden **und** beim ersten Öffnen aus den Prompt-Events der Sitzung
aufgefüllt, sonst ist er auf einem frischen Handy leer. Senden bleibt Enter/„Queue up"
vorbehalten (testiert).

Nachweis: `test/features/composer/prompt-history.test.ts` 21 Fälle grün (Ring, Duplikate,
Cursor-Regel, kein Fehlversand, Speicherbegrenzung). Live im ausgelieferten Bundle
(`index-BVmAuDgo.js`): ↑ → „aelterer Prompt …", ↑ → „der neueste Prompt …", ↓↓ → zurück
auf den leeren Start; Cursor-Regel gemessen (Cursor 12 bleibt 12, `Home` + ↑ lädt den
Eintrag, Esc gibt den Tipp zurück); Handy-Liste 104 px, drei Einträge untereinander
(x 538, y 395/427/459, je 700 × 30), Tipp auf Eintrag 2 lädt ihn und schließt die Liste.
Dateien: `features/composer/prompt-history.ts` (Regel), `prompt-history-store.ts`
(localStorage), `Composer.tsx`, `SessionTail.tsx`, `styles/05-composer.css`;
Entwurf/Entscheidung in `docs/2026-11-26_prompt-history-im-composer.md`.


Stand: ausgeliefert und **live nachgemessen** — main `9078ccd5` (nach PR #540: der
Verlaufs-Knopf sitzt auf dem Handy **über** der Antwortzeile, die Liste öffnet nach oben;
dabei gefunden und behoben: die Liste war 983 px breit und schob den Knopf aus dem Bild),
Hub-Neustart mit
`runtimeSha == checkoutSha == pwaSha == 898dcb16`, `runtimeDirty false`, Bundle
`index-BCHozrNU.js` (HTML verweist darauf, 200). Verlaufs-PRs #531, #533, #534, #535.

Zwei Live-Funde nach dem ersten Merge, beide gemessen statt vermutet:
1. Ring blieb leer. Nicht die Seitenzahl, sondern der Abbruch: der Effekt setzte
   `alive = false`, sobald er erneut durchlief — und er läuft bei jedem neuen Ereignis neu,
   der Nachzug war also praktisch immer weg, bevor die Antwort kam (Netzwerk zeigte 200 auf
   `afterSeq=11626`, aber keinen Schreib). Wirksam erst ohne Abbruch (idempotent) und
   rückwärts über max. drei Seiten à 2 000 Ereignisse: Chip `↑ History · 7`, sieben echte
   Prompte dieser Sitzung (13 899 Ereignisse, 36 Prompte, letzter bei seq 13 138).
2. Bildmangel: der globale Tooltip legte einen Kasten über die Nachbarzeilen, die
   ↑/↓-Auswahl war unsichtbar. Einträge sind jetzt eigene `div[role="option"]`-Zeilen mit
   Hover (`--bg-chip`), Fokus-Ring, `is-selected` (`--bg-elev`), Enter/Leertaste und `↑`-Haken;
   Liste max. `min(38vh, 300px)` mit eigenem Scroll. Gemessen: 7 Zeilen je 31 px, Liste
   241 px (unten 494 von 633), 0 Überlappungen, kein Tooltip-Element über der Liste,
   ↑ markiert Zeile 0 (`aria-selected=true`, Hintergrund `rgb(18,19,22)`).

Beweise und Entscheidungen: `docs/2026-11-26_prompt-history-im-composer.md`.
Offen bleibt BUG-0289 (Lesefläche der fokussierten Kachel: 48 px in `layout-2v`,
`bugs/bug-0289-leseflaeche-in-kacheln-auf-48-pixelt.md`).

## 26.11.2026 — Der Denk-Strom gehört zum Schwanz (BUG-0288, PR #446, main 5aab9b8a)

Lage: main = `5aab9b8a`, Hub ausgeliefert (`health=200`,
`runtimeSha == checkoutSha == pwaSha == 5aab9b8a`, `runtimeDirty false`, Bundle
`index-CeBE9rCF.js`). Neustart über den Wächter aus dem Skill
`ancientvoid-hub-ausliefern` (30 s ohne Kindprozess, Protokoll
`/tmp/hub-neustart-watch.log`).

Ursache war nicht die Leitung: die Denk-Fetzen kamen im Browser an (259
`onFrames`-Aufrufe, Chat-Reiter 245/300 Proben mit Denk-Block, bis 3 048 Zeichen) — der
Strom hing aber an `ChatTurns` und wurde **nur im Chat-Reiter** gerendert. Wer im Verlauf
liest, sah nichts. Fix: `LiveStream.tsx` als einziger Darstellungsbaustein, im
Schwanzcontainer für Chat **und** Verlauf; `liveZuwachs()` in `live-frames.ts` als reine
Regel (5 neue Tests); `shared/ws.ts` benutzt den Rahmen-Typ aus `contracts` statt einer
Kopie; `ChatTurns` verliert das `live`-Prop.

Nachweis: `npx vitest run test/features/session test/app` 24 Dateien / 201 Fälle grün,
CI `verify` grün, Live-Messung im deployed Bundle auf dem **Verlauf**-Reiter 87/110 Proben
mit Denk-Block (2 → 88 → max 328 Zeichen), Abstand zur Unterseite in **jeder** Probe 0
(läuft mit).

Offen, als **BUG-0289** acptiert (`bugs/bug-0289-leseflaeche-in-kacheln-auf-48-pixelt.md`):
im Raster-Layout `layout-2v` (1280 × 633) bleiben dem Schwanz in der fokussierten Kachel nur
**48 px** Höhe (topbar 163 + new-jump 29 + run-strip 101 + dock-stack 230 von 532 px,
`scrollHeight` 64 432 px) — der Strom wächst im DOM, ist aber nicht sichtbar. Ursache ist die
Höhen-Messung `SessionTail.tsx:979` mit ihrer `Math.max(48, …)`-Klammer: die Chrome gibt in
niedrigen Fenstern nicht nach. Als Nächstes: Chrome in Kacheln verkleinern **und** die Messung
absichern. Nicht angefasst:
Rahmen-Verwurf während Replay (`apps/hub/src/modules/sessions/ws.ts:105`) ist ADR-0083 so
beschlossen und in der Messung folgenlos.

## 25.11.2026 — PR-Lage klären, Flake-Fix, Hub auf neuen Stand (Sitzung f2f88190)

Lage: EPIC-P82 ist über PR #423 in main gemerged (16791e7b). #420 (EPIC-P83-Doku,
Auto-Merge aktiviert) ist BLOCKED — verify scheiterte am device-setup-Test mit
ENOTEMPTY; #424 (p80, andere Sitzung) ist offen, CLEAN und grün. Fix läuft auf
fix/device-setup-test-race: Tests warten auf den terminalen Zustand, bevor
afterEach löscht. Rückfall-Stand für den Hub-Neustart: f291ce81 (ausgeliefert).
Wiederaufnahme bei Abbruch: (1) Fix-PR mergen, (2) gh pr sync 420 (Auto-Merge
löst aus), (3) main pullen, PWA bauen, Wachhund-Neustart nach Skill
hub-neustart-live, (4) Nightly auf dem neuen Stand anstoßen.

Schritte 1–4 erledigt (PR #425, #420 gemergt, Hub läuft auf 4e9675f6, Health 200,
deployment consistent). Nightly 45559850100 auf dem Stand: vitest-full und k8 grün,
E2E rot in Shard 1+2 — device-setup (Runner-SDK ohne emulator-Binary, kein /dev/kvm),
main-sync (Git-Identität im Konflikt-Klon), progress/querformat (Flakes). Fix läuft
auf fix/nightly-e2e-runner; danach Nightly neu anstoßen — grün schließt #402–#404.

## 24.11.2026 Vormittag — Zurück-Knopf im Browser und hängende Sitzungsliste

**Nachtrag — Eigenkritik an #443, korrigiert in PR #444 (`d15059fb`, live).** Die Regel in
#443 lautete „Inhalt der fokussierten Kachel geändert → Vorwärtsschritt". Das war zu weit:
ein reiner Fokus-Wechsel (Alt+1/2/3, Klick auf eine andere offene Karte) ändert genau diesen
Inhalt — jede Fokus-Bewegung hätte einen Historie-Eintrag hinterlassen. Jetzt entscheidet die
reine Funktion `warVorwaertsSchritt()` in
`apps/pwa/src/features/workspace/content.ts`: nur was in **keiner** offenen Kachel steckt, ist
ein Schritt; Fokus-Sprung und Kachel-Schließen bleiben `replaceState`.
*Tests:* `test/features/workspace/content.test.ts` fünf Fälle (neue Sitzung = Schritt; Fokus
auf offene Kachel = kein Schritt; Verlauf teilt die Sitzungs-Adresse = kein Schritt, Graph mit
eigener Adresse = Schritt; Kachel schließen = kein Schritt; Alt+1/2/3-Serie = kein Schritt),
`test/features/workspace` + `test/app` 11 Dateien grün, Typecheck leer.
*Browser, ausgelieferter Stand `d15059fb`:* Desktop 1280 px — Sitzung öffnen 2→3, dieselbe
Sitzung erneut 3, **Alt+2 (Fokus) bleibt 3**, andere Sitzung öffnen 3→4. Handy 430×900 —
Übersicht (7 Zeilen, kein Ladeköder) → Sitzung A (+1) → zurück (`#/`, 7 Zeilen) → Sitzung B
(kein zusätzlicher Eintrag) → zurück (`#/`, 7 Zeilen).

**Fund (Nutzer, Handy):** „Die Zurück-Taste funktioniert hier gar nicht, ich muss die App
schließen und komplett neu öffnen.“

1. **Leere Historie.** `changeWorkspace()` schrieb jede neue Ansicht mit `replaceState` über
   die aktuelle Adresse, und viele Ansichten (Bild-/Dateivorschau, Plananzeige) änderten die
   Adresse überhaupt nicht. Vor dem Zurückknopf der Welt standen damit nur Seiten, die die
   Adresszeile zufällig hinterlassen hatte — Zurück warf in uralte Ansichten oder aus der App.
   Jetzt: echter Vorwärtsschritt (neue Seite, neue Sitzung, neue Vorschau, neuer Plan) →
   `pushState`; Fokus zwischen offenen Kacheln, Kachel schließen und Seitentausch bleiben
   `replaceState` (`apps/pwa/src/app/main.tsx`).
   *Nachweis (ViewPort 430×900, echter Klick auf eine Sitzungszeile):* Adresse wechselt auf
   die Sitzung, `history.length` wächst um eins, `history.back()` → `#/` mit Liste und
   geschlossener Sitzung, weiter zurück `#/notizen`, weiter zurück die zuvor besuchte Sitzung.
2. **Hängende Liste nach dem Zurück.** Die Seitenliste hängt an `/api/fleet` — gemessen
   **3,0 s** pro Abruf (jeder Partner wird befragt), bei abwesendem Rechner deutlich länger:
   nach dem Zurück stand **über 10 s** nur „loading…“ da, ohne Konsolenfehler. Die eigene
   Liste kommt in **6 ms** (`/api/sessions`). Jetzt wird sie zuerst gesetzt, die Flotten-Sicht
   ergänzt sie danach (`apps/pwa/src/app/App.tsx`). *Nachweis:* Liste beim Öffnen sofort
   (3 Zeilen), nach dem Zurück die Gruppen „Arbeitet 1“ / „Ruhig 4“ statt Ladeköder.

**Neu aufgeschrieben (offen, mit Messung in der Datei):**
* `bugs/bug-0287-…` — eine späte Kachel-Aktualisierung schreibt die Adresse der verlassenen
  Sitzung zurück in die Historie (direkt nach `history.back()` steht `#/`, 1,5 s später
  wieder die Sitzungs-Adresse). Richtung: Navigations-Marke beim popstate.
* `bugs/bug-0288-…` — der Denk-Block wächst im Browser nicht mit, in der Native-App schon.
  Messung in der **eigenen laufenden** Sitzung (15 s, alle 1,9 s): Ansicht baut und klebt am
  unteren Rand (`abstandUnten` 0), aber `.chat-live-thinking` bleibt leer (Länge 0).
  Adapter und Pumpe liefern Fetzen (`normalize.ts:90-91`, `stream-pump.ts:86-95`), die PWA kann
  wachsen (`ChatTurns.tsx:122-131`, Mitlauf-Effekt `SessionTail.tsx:1189-1190`). **Nächster
  Schritt: zählen, welche WebSocket-Rahmen während eines laufenden Zugs im Browser ankommen.**
  Achtung bei weiteren Messungen: eine Sitzung, die nicht in der Liste steht, bringt die App
  stumm zurück auf die Übersicht — zwei Messläufe waren deshalb wertlos.


## 24.11.2026 — Nachschau über die eigenen Änderungen (PR #…)

Vier echte Mängel in dem, was ich am Vorabend gebaut habe — alle behoben, nicht nur
gefunden:

1. **Chips nach Pfad, nicht nach Ziel geschaltet.** Der offene Zustand hing an
   `path`, die Chips aber an `target/path`: `bild.png` im Projekt und `bild.png` im
   Sitzungsordner öffneten sich immer zusammen. Jetzt ein Schlüssel (`bildpfad()`).
2. **Einhängen zu früh gerechnet.** `zeigeBlockVollstaendig()` lief im Klick-Handler,
   also vor dem Rendern — die Höhe des gerade erschienenen Bilds fehlte, die
   Bildunterschrift rutschte erneut unters Eingabefeld. Jetzt nach dem Rendern
   (`useEffect` auf dem offenen Zustand, beim Laden der Seite aus) **und** nach dem
   Bild (`nachLaden`). Der erste Screenshot sah nur gut aus, weil schon ein anderes
   Bild offen war.
3. **Stillschweigend gekürzt.** Eine `ls` mit 40 Namen zeigte 6 Chips und schwieg zu
   den anderen 34. Jetzt `nichtGezeigt` + „… {count} weitere Dateien nicht
   aufgelistet".
4. **Echo-Erkennung nach Präfix** (`id.startsWith("av")`) hätte auch ein echtes
   Ereignis treffen können. Jetzt: nur Ids, die dieser Adapter wirklich vergeben hat.
   Zusätzlich: `cd`-Erkennung verlangt eine Befehlsposition (`sed 's/cd alt/cd neu/'`
   verschob die Wurzel sonst), Klammer/Komma am `cd`-Ziel werden abgeschnitten.

Tests: `apps/pwa/test/features/tool-image.test.ts` 18/18 (neu: Argumente mit `cd`,
Kürzungszahl, zwei gleich benannte Ziele), `packages/adapters/pi/test` 67/67 (neu:
fremde `av`-Id bleibt ein Ereignis), `npm run typecheck` und `check:i18n` leer.

**Zwei weitere Funde im Browser-Check (Kratz-Hub :7399, neue Fixture mit 9 Namen und
zwei gleich benannten Dateien):**
* Kaputte Bilddatei: Route liefert 200, Bytes kommen an (1270 B, `image/png`), aber der
  Browser kann nicht dekodieren → bisher ein gebrochenes Bildkästchen ohne jeden Hinweis.
  Jetzt `onError` am `<img>`: kein Kasten, dafür „Bild kam an, ließ sich aber nicht
  anzeigen (beschädigte Datei?)". (Die Fixture selbst war porös — IHDR-Länge 17 statt 13,
  erzeugt aus einem Shell-Herodoc; das ist ein Lehrstück: erst die Bytes prüfen, dann der
  UI einen Fehler unterschieben.)
* Nach dem ersten Öffnen blieb der Block 6 px zu tief (Bildhöhe wächst nach dem
  Einhängen). Jetzt additionally `onLoad` → Block wird nach dem Dekodieren neu
  eingehängt. Gemessen nachher: Block 189–368 bei Rahmen 155–436 (68 px Abstand),
  beide Bildunterschriften per `elementFromPoint` erreichbar.

**Bewusst offen gelassen (Limitation, nicht Fehler):** die Wurzel einer
Schalen-Ausgabe wird als **eine** Kette berechnet — `cd A && (cd B && ls); ls` nennt
Namen aus zwei Wurzeln, die sich nicht sauber trennen lassen. Ebenso `pushd`/`popd`.
Beide Fälle laufen ins Weglassen (keine Vorschau), nicht in eine falsche Vorschau.

## ## 23.11.2026 Nacht — cd-Fallstrick der Bildchips (PR #367)

**Nachweis aus eigener Live-Sitzung.** 7d3df295 hat als Arbeitsverzeichnis
`/home/kaib/repos/ancientvoid-suche`; der Befehl
`cd /home/kaib/repos/AncientVoid && ls -1 apps/pwa/public/icons/*.png` nennt Pfade,
die es unter der Sitzungs­wurzel **nicht** gibt. Die Chips der PR #355 laufen aber
über `…/api/code/raw?session=<id>` — Wurzel = Arbeitsverzeichnis —, hätten also ein
Bild versprochen, das mit 404 antwortet.

**Regel.** Die `cd`-Kette der Zeile wird lexikalisch nachgerechnet (letztes `cd`,
`.`/`..` bereinigt). Ziel im Projekt → Projektroute mit korrektem Präfix; Wurzel nicht
bestimmbar (relatives `cd` ohne bekannte Ausgangswurzel, `~`, `$VAR`, Ziel außerhalb
des Projekts) → **keine** Vorschläge. Grundsatz: lieber keine als eine ins Leere.
Tests 15/15, Typecheck `apps/pwa` leer.

**Bewusst nicht geändert.** Chips können weiterhin Namen nennen, die nur im Text
stehen (zwei echte Fälle in der eigenen Sitzung: `pgrep`-Ausgabe → `image.png`,
`grep` auf einen HTTP-Header-Dump → `nachweis-bild.png`). Ein Befehls-Allowlist
(`ls`, `find`, …) hätte den Originalfall von #355 killt — dort kam der Name aus einer
`for`-Schleife mit `printf`. Der Fehlversuch ist stattdessen ehrlich beschriftet:
„Bild hier nicht abrufbar — es liegt außerhalb des Projekts."
(`session.tool_image_missing`).

## 23.11.2026 Nacht — Störsignal im RPC-Strom beseitigt (PR #360, main 3da56ab8)

Nach dem Hub-Neustart um 21:16 erschien in einer laufenden Sitzung
`pi: unbekannter Stream-Typ "get_state"` (seq 9998). Grund: übernimmt der Hub einen
**laufenden** tmux-Worker, spielt der Pane-Puffer die eigene Anfragezeile
(`{"id":"av1","type":"get_state"}`) zurück, und die Protokollschicht reichte sie an den
Event-Parser weiter. Regel jetzt: Frames mit einer Id, die der Adapter selbst vergibt
(`av`-Präfix), sind keine Ereignisse — pi nutzt UUIDs und `call_…`; echte Antworten
(`type:"response"`) bleiben unberührt. Rot bewiesen ohne Absicherung
(`expected [ get_state, agent_start ] to deeply equal [ agent_start ]`), Paket 67/67.

**Live-Stand nach diesem Block (gemessen, nicht vermutet).** Hub auf `26fe3fde`,
`runtimeSha == checkoutSha == pwaSha == 26fe3fde`, `runtimeDirty: false`, ausgeliefertes
Bundle `assets/index-DY-WYBVb.js`, pi-Capability `midTurnInput: true`. Der tmux-Worker
der laufenden Sitzung (Pane seit 21:15:25) hat **drei** Hub-Neustarts überstanden — die
Übernahme aus #357 trägt den Zug durch den Neustart, genau wie im Test. Merksatz für
künftige Deployments: `apps/pwa/dist` liegt auf der Platte, ein neues Bundle wirkt schon
vor dem Neustart; der Neustart ist nötig, damit die drei Shas wieder zueinander passen.

**Nebenbefund, nützlich für künftige RPC-Arbeit:** echtes `pi --mode rpc` antwortet auf
`get_state` exakt mit `{"id":"…","type":"response","command":"get_state","success":true,…}` —
die Id-Zuordnung in `rpc.ts` passt. Beim Start sendet pi zusätzlich
`extension_ui_request`-Frames (eigene UUID-Ids); die bleiben bewusst ungelesen.

## 23.11.2026 Nacht — Bildvorschau auch für Dateinamen aus Shell-Ausgaben (PR #359)

**Fund.** Kai zeigte auf ein `tool_result` mit `neonsunset_shot1.png 200 65140 …`:
die Bilder lagen im Arbeitsverzeichnis, aber im Chat führte **kein** Link hin — die
Vorschau (PR #350/#354/#355) hing allein am `read`-Werkzeug, Pfad in der Eingabe.

**Umsetzung.** `apps/pwa/src/features/session/tool-image.ts`: `toolImageHits()` trennt
`direkt` (gelesenes Bild) von `vorschlaege` (Bildnamen im Ausgabe-Text von Schalen-
Werkzeugen). Relative Pfade gehen über die Sitzungsroute (Wurzel = Arbeitsverzeichnis —
genau da liegen sie), absolute über die Projektroute; URLs, `.git`-Ordner, `..` und der
siebte Vorschlag fallen weg. `EventRow` und `ChatTurns` zeigen eine Chip-Kette, Bilder
werden erst auf Zuruf geladen. Tests 12/12.

**Layout-Fallstricke, gemessen statt geraten.** (1) Der Chat-Ausschnitt ist niedrig
(246 px) und hat oben einen **klebenden Tagesabschnitt**: Chips landeten darunter und
waren nicht anklickbar (`elementFromPoint` traf die Leiste). (2) `scrollIntoView` mit
`scroll-margin` konnte beide Ränder nicht halten — die Bildunterschrift hing bei
y 457 während das Ausschnittende bei 436 lag, also unter dem Eingabefeld. Deshalb
hängt `zeigeBlockVollstaendig()` den Block selbst ein (Zentrieren, wenn es passt, sonst
am unteren Rand) und die Vorschaubilder sind auf 240×128 px begrenzt. Nachher: Block
y 220–428 im Ausschnitt 190–436, alle Chips/Bilder/Links erreichbar.

## ## 23.11.2026 Nacht — Lenken mitten im Zug: pi läuft jetzt als RPC-Prozess (PR #357)

**Warum das vorher zu war (BUG-0261).** pi wurde pro Nachricht als eigener Prozess
gebracht; Lenken mitten im Zug hätte einen *zweiten* pi-Prozess auf derselben Sitzung
gestartet, und zwei Prozesse überschreiben das Arbeitsverzeichnis. Deshalb war
`midTurnInput` für pi auf `false`, und die PC-Oberfläche bot „Jetzt senden“ nicht an.

**Die Änderung (PR #357, Branch `feat/pi-rpc-steering`).** `pi --mode rpc` ist genau
dassebe Protokoll, nur langlebig: ein Prozess pro Sitzung, JSONL-Eingaben auf stdin.
Der Adapter hat dafür `adapters.pi.config.mode` (`oneshot` = altes Verhalten,
Standard; `rpc` = ein Prozess pro Sitzung). Neu: `packages/adapters/pi/src/rpc.ts`
(Zeilenrahmung nur LF, Anfragematch, Fristen, Aufräumhaken), `steer`/`follow_up` über
den laufenden Prozess, `/compact` als RPC-Befehl, Abbruch erst `abort` dann nach 5 s
Keule, `queue_update` → Systemereignis **`pi.queue`** („vorgemerkt — N Lenkung“),
`extension_ui_request` wird verworfen. Zugrahmen meldet jetzt der Adapter selbst
(`ctx.turn("working"/"idle")` auf `agent_start`/`agent_settled`) — persistente
Prozesse enden nicht pro Zug.

**Nachweis (Kratz-Hub :7399, echtes Modell Strata, `workerRunner: process`).**
(a) `sleep 18`-Werkzeuglauf, nach 6 s gelenkt → Antwort `GESTEUERT`. (b) Meldung
vorgemerkt (`queued`), dann `POST /queue/<id>/send` mitten im Lauf → 200, Ereignis
`pi.queue` („vorgemerkt — 1 Lenkung“), Antwort `JETZTGESENDT`. (c) zweiter Zug erinnert
sich an den ersten („Die letzte Anweisung lautete … GESTEUERT“) — derselbe Prozess,
kein `worker_end`. (d) lenken ohne offenen Zug → 422 „es läuft kein Zug“.
Tests: `rpc.test.ts` 6/6, `rpc-adapter.test.ts` 8/8, Paket 63/63, Typecheck sauber.

**Hub-Neustart mitgezogen (Fund beim Debuggen).** `recover()` hing den übernommenen
Prozess an den One-Shot-Parser — in der RPC-Betriebsart wäre Lenken nach jedem Deploy
tot gewesen. Behoben: `steuereProzess()` (frisch oder übernommen), Test
„übernimmt nach einem Hub-Neustart denselben Steuerprozess" (ohne Fix rot, mit Fix
grün). Live: tmux-Worker eines laufenden pi-Zugs überlebt den Hub-Kill, danach neues
Prompt + Lenken → Antwort `NACHNEUSTART`. Paket: 66/66 grün.

**Live umgestellt (23.11., 20:05 UTC).** PR #357 ist gemerged (main `b0103583`),
`hub.config.json` (unversioniert) hat für pi `"config": { "mode": "rpc" }`; der
Hub-Neustart läuft per Wächter, sobald kein Zug mehr offen ist. Danach muss
`GET /api/health` bei adapter `pi` `midTurnInput: true` und
`promptDelivery: "live"` zeigen. **Rollback:** `"mode"` aus dem pi-Eintrag nehmen und
den Hub neu starten — damit ist wieder die alte One-Shot-Schiene aktiv.

**Noch nicht erledigt.** (1) **BUG-0272 Pforte**: `durchlassen()` in
`packages/core/src/modules/inference/pforte.ts` hat weiter **keine Aufrufstelle** —
Admission-Kontrolle existiert nur als Route (`/api/inference/gate`) und Lease, nicht
als Riegel vor den Modellaufrufen.

**Fallstricke für die nächste Sitzung.** `hubctl token issue` schreibt in die **Standard-DB
`data/hub.db`**, nicht in die des Kratz-Hubs — fürs Kratz-Setup immer
`--db /tmp/<…>/data/hub.db` mitgeben (sonst hängt ein Scratch-Token am Live-Hub; die
drei von heute sind widerrufen: `scratch-rpc`, `scratch-live`, `scratch-ui`).
Kratz-Hub-Rezept: `ANCIENTVOID_CONFIG=/tmp/av-rpc/config.json node apps/hub/src/main.ts`
mit `workerRunner: "process"` (Wert `"child"` ist ungültig → Hub startet nicht) und
`adapters: { pi: { config: { mode: "rpc" } } }`. pi putzt seine Prozesszeile —
`pgrep -f 'pi --mode rpc'` findet nichts, Nachweis über Verhalten (kein `worker_end`,
Gedächtnis über Züge hinweg) statt über `ps`.


## 23.11.2026 Abend — Compaction-Schleife, Bilder, Warteschlange (verifiziert)

**Compaction-Loop (Punkt 5).** Ursache gemessen: `Auto-compaction failed:
Summarization failed: generation hit the token cap and the summary is incomplete` —
11 Fehlversuche in 3,5 h (events.jsonl von 7d3df295), Kontext fiel nie, also Versuch
für Versuch jeden Zug. Zusammenfassungen wuchsen 11 494 → 93 231 Zeichen. Behoben:
`maxTokens` 32 768 (normal Antwort darf 30k+ sein), Extension
`~/.pi/agent/extensions/compaction-budget.ts` (eigenes Budget 10 000 Token, max 180
Zeilen, Schleifenschutz <8 % Fortschritt / 3 min). Nachweis: `/compact` auf Kratz-
Sitzung → `FERTIG grund=manual tokensBefore=42259 zusammenfassung=3442 Zeichen
stopReason=stop`; Prompt dieser Sitzung 238 205 → ~112 000 Token, seither kein
weiterer Versuch. Chat-Zeile jetzt lesbar (PR #349, `compactionSummary()` in
`packages/adapters/pi/src/normalize.ts`, 12 Tests grün).

**Bild-Vorschau: gebaut, aber wirkungslos — second View übersehen (PR #354).** Nach
dem Merge von #350 live nachgesehen: die Vorschau erschien **nirgends**. Zwei eigene
Gründe: (a) `SessionTail` entschied `session.hostId ? undefined : …`, und **jeder**
Sitzungsdatensatz trägt die hostId des eigenen Hubs (live: `hostId: "cachyos-ai"` auf
der eigenen Sitzung) — die Weiche schloss also alle eigenen Sitzungen aus; jetzt
vergleicht `sessionRefFor()` mit der eigenen Kennung (`remoteHost`). (b) Die Vorschau
hing nur an der flachen Ereignisliste, nicht an der **Zug-Ansicht**, die im Chat
standardmäßig gezeigt wird; `StepRow` rendert sie jetzt über denselben Detektor, und
das Bild selbst ist der Link. Nachweis im Browser, Sitzung 7d3df295, Lese-Schritt
#8474: `.turn-step .tool-image a img` gemessen **96x64, komplett geladen**, Meta-Zeile
4 px unter dem Bild mit Dateiname und „Bild öffnen"; Screenshot zeigt den Farbverlauf
mitten im Zug. Diagnose-Falle: mein erstes Test-PNG (239 Bytes) war kaputt — Chromium
dekodierte nicht, `naturalWidth` blieb 0; das war kein App-Fehler.

**Bild-Vorschau + Einfügen unter Linux (Punkte 1 und 2, PR #350).** `toolImageRef()`
zeigt gelesene Bilder als Vorschau inkl. „Bild öffnen" über `GET /api/code/raw`
(keine neuen Rechte). Linux/Wayland: Chromium liefert keine Bild-Bytes, Datei-Manager
legen Pfade ab → neue Route `POST /api/local-files/bytes` (nur absolute Pfade, nur
innerhalb `projectRoots`, Endung **und** Magic Bytes, `MAX_ATTACHMENT_BYTES`), eigene
Policy-Operation `files.readLocal` (nur Mensch, fleet/agent/bridge/companion/display
deny), **nicht** flotten-routbar. Tests: 6 Route + 2 Policy + 5 PWA-Pfade.

**Warteschlange am PC (Punkt 3, PR #352).** Gemessen: pi `midTurnInput: false`
(BUG-0261, zwei pi-Prozesse auf derselben Sitzung überschreiben das Arbeitsverzeichnis)
→ alles im laufenden Zug wird vorgemerkt; PWA bezieht die Fähigkeit live aus
`/api/adapters`; Hub-Journal seit 17:00: **kein** Request ≥ 400. Der einzige echte
Ärgernis-Knopf „Jetzt senden" kann in diesem Modus nie funktionieren →
`sendNowPossible(working, steerable)` zeigt stattdessen Grund + „geht automatisch
raus, wenn der Zug fertig ist"; Core-Meldung erklärt jetzt das Warum.

**Parallelverarbeitung (Punkt 4).** Der Mechanismus existiert schon: **Pforte pro
Modell-Endpoint** (ADR-0116, PR #343, `GET /api/inference/gate`,
`inference.slot_wait` statt Provider-Fehler). ABER: auf diesem Rechner lief der
Hub-Prozess von `83d57105` — **älter** als `5e71d1e0` — die Pforte war also nicht
wirksam (404 auf `/api/inference/gate`). Wackeltum: deployment-Identität
(`runtimeSha` vs `checkoutSha`) nach jedem Merge prüfen und neu starten, sonst
Rollt der laufende Prozess hinter main zurück. Offener Rest aus BUG-0272:
hub-interne Kurz-Anfragen (Gatekeeper, Titel, Übersetzen, Enhance, Analyse) laufen
noch ohne `durchlassen()`.

**Auslieferung.** main = cf96201f (#349, #350, #352 gemerged), PWA gebaut
(`index-Dqzv9lG_.js`), Auslieferung läuft automatisch weiter: der Wächter `/tmp/hub-neustart-wait.sh`
startet 60 s, nachdem der Hub keine Kindprozesse mehr hat (kein Zug läuft), und
schreibt health, die drei Shas und den Bundle-Merker nach
`/tmp/hub-neustart-watch.log`. Stand beim Schreiben: laufender Hub `cf96201f`,
main `3b012409`, ausgeliefertes PWA-Bundle bereits `index-CepfQPIH.js` (statisch
vom Datenträger, ohne Neustart wirksam). Nachweis der Pforte nach diesem Neustart:
`GET /api/inference/gate` antwortet 200 (vorher 404, weil der Prozess älter war als
der Pforte-Merge).

Hub-Neustart durch Wächter `/tmp/hub-neustart-wait.sh`
(startet 30 s nach dem letzten laufenden Zug, Protokoll
`/tmp/hub-neustart-watch.log`: health, runtime/checkout/pwa, Gate-Status).

## Ziel
Die Suche des Hubs war zu billig (nur Markdown, nur ein Projekt). Sie sucht
jetzt den ganzen Fundus: **Sessiontexte — Fragen und Antworten** — plus Doku,
in einem Feld. Implementierung, Tests und E2E sind fertig und am laufenden
Interface verifiziert (Branch `feat/suche-sessiontexte`, 5 Commits). Fertig und **live**: PR
**#276** ist gemergt (Merge-Commit `00dc288c`, Quellzweig gelöscht), Gate
`verify` **pass 3m19s**. Hub neu gestartet (Wachhund `systemctl --user restart`):
health 200 nach 3 s, `version.json` sha `00dc288c`, `dirty:false`, Hub-Log
`search: Sessiontext-Index 17247 Zeilen (fts5)`. Nachweis am laufenden Hub:
`GET /api/search/all?q=flowkey&scope=all` → `mode and`, `sessionStatus ready`,
`sessionTotal 2`, Fundstellen seq 19 (Frage) und 474 (Antwort) mit markiertem
Fundwort; Indexzeile in der PWA „17283 Texte aus 5 Sitzungen". Für den Nachweis
gelegtes Gerätetoken ist widerrufen (`token revoke`, Route antwortet danach 401).
Der Deploy bringt auch **P75 Sprachausgabe** auf den Hub (main enthielt es seit
11:46; der Live-Hub stand vorher auf `5701180b`).

**Nachzug 23.11. — „warum finde ich Tokdeck nicht?“** Die Suche fand Tokdeck
(20 Fundstellen in Frage/Antwort, 1 062 mit Denken/Werkzeug), aber drei Lücken
waren echt: (1) Begriffe mit Trennern (`tokdeck.env.key`, Pfade) suchte man als
ein Wort und fanden sie nicht — FTS5 zerlegt sie in Tokens; jetzt Phrase-Suche.
(2) Die Doku-Seite war an das Projekt der laufenden Sitzung gebunden, das Repo
`tokdeck` war nie im Suchraum — jetzt `allProjects=1` mit Projekt an der
Fundstelle und gemeldetem Umfang (12 Projekte / 2,5 s). (3) Eine leere Liste nannte
keine Facetten, las sich also wie „nichts im Hub“, obwohl 162 Fundstellen in
Denken/Werkzeug lagen — jetzt Zahl plus Einschalt-Knopf. Nebenbei: der
Nyx-Schwebeknopf lag auf dem Handy auf dem „Sitzung öffnen“-Knopf der Fundkarte.

Nachweis danach am **laufenden** Hub (sha `d72024c5`, health 200 nach 2 s):
„Tokdeck“ → Sitzungen 20 Fundstellen; mit „Doku in allen Projekten“ → 7
Fundstellen aus 7 Projekten, oben als Fundorte (`tokdeck/README.md`,
`tokdeck/PROGRESS.md`); „tokdeck.env.key“ → Hinweisle „208 Fundstellen liegen in
Denken, Werkzeug“, nach einem Klick 208 Fundstellen. Gate: #302 `pass 3m0s`,
#303 `pass 3m23s` (erster Versuch von `activity-register.test.ts` verlaufen,
lokal 13/13 — einmal neu angestoßen). Diagnose-Rezept liegt als Skill
`.agents/skills/ancientvoid-hub-suche`.

**Vierte Suchstufe `typo`**: „tokdek“ ist weder Wortanfang noch Teilwort von
„tokdeck“, blieb also ein stiller Null-Treffer. Die Wortliste des Index
(`fts5vocab`) hält Kandidaten gegen die vorhandenen Wörter — Edit-Distanz 1
(ab acht Zeichen 2) oder Teilfolge — und die Antwort nennt `corrected`. Kurze
Begriffe (< 5 Zeichen) werden nicht geraten, und was keinen Kandidaten hat,
bleibt leer.

Der häufigere Fall ist der Widerhall: der vertippte Begriff steckt im Bestand —
in der Frage selbst — und die Liste ist richtig und nutzlos zugleich. Darum läuft
parallel die **Vorschlagsstufe**: sie zählt Fundstellen ähnlicher Wörter und zeigt
einen Chip („meintest du tokdeck? 3 Fundstellen“), der neu sucht. Die Reihenfolge
der eigenen Treffer wird nie heimlich verändert.

**Cross-Hub-Suche** (dieser Zweig/PR): `hubs=1` fragt die gekoppelten Hub-Rechner über
die bestehende Fleet-Tür (`/api/search` ist fleet-routable, kein neues Recht),
funde tragen `hub`/`hubUrl`, und pro Rechner steht in `hubs`, wie er mitgemacht
hat (ok / offline / abgelehnt / zu alter Hub / übersprungen). Die PWA zeigt den
Kreuz „andere Rechner einbeziehen“ (nur wenn Peers bekannt sind), eine Zeile pro
Rechner, und eine Fremdsitzung öffnet auf deren Hub statt ins Leere zu springen.

**Sitzungsfilter findet Inhalt, Sprung zur Fundstelle** (dieser PR): das
Suchfeld der Übersicht war ein Titel-Filter — Kai sucht aber nach dem, was in
einer Sitzung gesagt wurde. Ab zwei Zeichen sucht das Übersichtsfeld jetzt im
Sessiontext-Index (`/api/search/all`, scope=sessions): Karten tragen eine
Fundstellen-Marke, eine Zeile sagt, was gefunden wurde, und ein Tipp öffnet die
Sitzung **an der Fundstelle** — Adressform `#/sessions/<id>/seq/<n>` (auch
host-qualifiziert). Fundstelle ist die früheste Trefferstelle der Sitzung; liegt
sie mitten in einem Zug, wird der Zug angesprungen (nur er liegt im DOM) und
leuchtet 2,2 s nach. Im Probelauf auf dem echten Hub: Filter „Kurbelwelle“ →
Treffer in der 4 800-Ereignisse-Sitzung, angesprungen bei seq 1639, dort
sichtbar (`inView: true`, `hit-target` nachgewiesen).

**Nachzug 23.11., zwei Nutzerfund-Stellen:** (1) In einer **laufenden** Sitzung
fiel der Chat nach dem Sprung zur Fundstelle ans Ende zurück — der Sprung hält
jetzt 8 s gegen das Mitlauf-Nachziehen (#329). (2) Der Tages-Anker saß nur an der
Tagsgrenze: im Probelauf hing „Heute" 3 037 px über der Lesestelle, unten war nur
Uhrzeit zu sehen. Die Tageslinie haftet jetzt an der Lesespitze (`sticky`,
`--z-sticky`), und Stempel ab gestern tragen den Tag („Gestern · 09:16:59") —
heute bleibt die nackte Uhrzeit (#331). Nachweis: 430 px am echten Hub, Stempel
`#1 · system Gestern · 09:16:59`, haftende Linie exakt an der Behälterkante,
keine Überlappung zweier Linien; chat- specs + Suche 9/9.

**Bild in fremder Sitzung einfügen** (Nutzerfund 23.11.): der Chip zeigte
„Unsupported Media Type“. Der Fleet-Catch-all `app.route("/api/hosts/:hostId/*")`
kann nur JSON (`forward()` serialisiert, Parser ist JSON) — ein Rohbild hat dort
keinen Parser, Fastify antwortet 415 **vor** der Weiterleitung. Neue Route
`/api/hosts/<id>/attachments` mit Roh-Parser + `forwardRaw()` (Bytes,
`content-type`, `x-filename`, 60 s, gleiches Kopplungs-Token, keine neuen Rechte).
Nachweis: 4 neue Fleet-Tests (zwei echte Hubs, echtes PNG, Peer hat die Bytes
byte-identisch), live `POST /api/hosts/kaisgamingdesk/attachments` → 201 und
`GET …/attachments/<id>` → 200 beim Peer; im Browser zeigt die fremde Sitzung
dasselbe Chip-Bild wie die eigene (vorher 415).

**Warteschlange einer fremden Sitzung bedienen** (Nutzerfund 23.11., PC):
„Editieren und Löschen von Vorgemerkt funktioniert nicht“. Zwei Defekte:
`operationOf()` hatte für `/api/sessions/<id>/queue…` kein Mapping →
Fail-closed-Fallback → Peer-Hub antwortete 403 „Nicht erlaubt für
fleet:cachyos-ai: …“, und der Fleet-Proxy ließ **PATCH** gar nicht durch.
Neue Policy-Operation `sessions.queue` (Mensch + Flotte allow, Agent/Display
deny), Mapping für `PATCH`/`DELETE`/`…/send` (Liste bleibt `read`), PATCH in der
Proxy-Methodenliste, und der Proxy reicht den Grund des Peers durch statt der
„Kopplung widerrufen“-Vermutung. Nachweis: neue Fleet-Integration mit zwei
echten Hubs (4/4: Liste mit `position`, Text ändern, umhängen, streichen,
sofort senden — jeweils beim Peer nachgelesen), neue Policy-Tests (4/4), neue
PC-E2E (8/8 desktop/tablet/mobile), 79/79 in fleet+policy+queue+css. Live auf
`83d57105`: eigener Rechner `PATCH …/queue/<unbekannt>` → 422
„nicht mehr in der Warteschlange“ (kam also durch die Policy), Bundle
`index-3beX1QxM.js` enthält die neue Zeile. **Offen:** kaisgamingdesk läuft
noch auf älterem Stand und lehnt dort weiterhin ab — Flotten-Änderungen wirken
erst, wenn **beide** Hubs denselben main haben.

## In Arbeit
- **`teil`-Stufe am echten Bestand zeigen**: ein zusammengesetzter Begriff, der
  im Bestand nur in Zusammensetzungen steckt (z. B. „Angebot" dort, wo nur
  „Sonderangebot" steht) — im Fixture und am Kopie-Bestand belegt, am Live-Bestand
  bisher nur `and` beobachtet.
- **Token-Hygiene auf dem Hub**: `p79-vergleich2`, `p79-vergleich3`, `p79-v4`
  liegen seit 21.11. in `data/hub.db`, zwei davon nie benutzt — widerrufen, wenn
  sie nicht mehr gebraucht werden. Und: der GitHub-Zugang auf diesem Rechner ist
  ein klassischer Token mit allen Scopes; ein feingranularer mit Resource owner
  `securesight-ai` (Contents + Pull requests + Issues) wäre angemessener.
- **Lehre fürs Gate** (gemessen, 22.11.): ein PR mit **Merge-Konflikt** zum
  Base-Zweig bekommt **keinen** Workflow-Lauf — GitHub kann den Merge-Commit
  nicht bilden. Da main inzwischen P75 (Sprachausgabe) enthält, stritten sich
  beide Zweige in `apps/pwa/src/shared/api.ts` (Importzeile). Deshalb: nie
  zuerst Actions verdächtigen, erst `pulls/<nr>.mergeable` und Rebase prüfen.
  Nach Rebase + Force-Push lief das Gate sofort.
- **Zugang**: `gh`-Login im GNOME-Keyring (Konto KaiFelixBennett). Fein-granulare
  Token mit Resource owner = persönliches Konto können Org-Repos **nie**
  schreiben (`securesight-ai/AncientVoid` gehört der Organisation) — das war der
  erste Fehlversuch. funktionierend: klassischer Token. Achtung: der aktuelle hat
  alle Scopes; nach Erledigten auf einen feingranularen mit owner
  `securesight-ai` (Contents + Pull requests + Issues) umstellen und rotieren.

## Bekannte Probleme / Risiken
- **Zwei parallele Agenten-Turns derselben Session** haben zeitgleich am Repo
  gearbeitet (der ältere `pi`-Prozess 219360 lief 35 min weiter, während der
  neue 237769 begann). Folge: doppelte i18n-Keys und doppelte api-Methoden,
  jetzt bereinigt. Der Alt-Prozess ist beendet. Meldung des Hub dazu:
  Session-Status wechselte kurz, Hub bleibt gesund (`/api/health` 200).
- Hub-Prozess (PID 59548) ist **Elter des Agentenprozesses**: ein Neustart kann
  diese Agentensitzung beenden. Deshalb: Statusdatei zuerst, Neustart nur
  abgesetzt (`setsid`/`systemd-run --user`) mit Health-Check und Rückrollpfad.
- tokdeck liegt weiter lokal (Port 7474, nur Loopback + Tailscale), kein Remote.

## Betriebswissen auf dem Hub-Rechner (betrifft nicht das Repo, aber den Zugang)
- **Fernzugriff war 21.11. ab 14:20 UTC tot, obwohl alles lief.** GNOME-Leerlauf
  (`idle-delay` 300 s) aktivierte den Screensaver; mutter/xdg-desktop-portal-gnome
  verweigern dann das Erzeugen von Remote-Desktop-Sessions
  (`Session creation inhibited`) — deshalb fielen **Deskflow (InputCapture-Portal)
  und gnome-remote-desktop (RDP) gleichzeitig** aus, während SSH und Hub gesund
  waren. Behoben: `idle-delay 0`, `idle-activation-enabled false`,
  `idle-dim false`, `sleep-inactive-ac-type 'nothing'`, Super+L entbunden, plus
  Keep-Awake-Watchdog (`~/.config/systemd/user/gnome-keep-awake.{service,timer}`,
  30 s, ruft `~/.local/bin/gnome-keep-awake`). Rot-dann-grün bewiesen: Blank
  erzwungen → 7 Portal-Fehler in 10 s → Watchdog deaktiviert → 0 Fehler in 12 s.
- RDP-Port: **3389 = System-Instanz (Greeter), 3390 = echte Wayland-Sitzung.**
  Monitor an `card1-DP-2` angeschlossen lassen — ohne Output kein RDP.
- RAM/VRAM der Modellseite: `strata-host` hält ~92 GiB von 125,7 GiB
  (Expert-Arena, pinned KV, conversation cache), VRAM ~30,2/31,9 GiB, PSI 0.
  Anzeigewahrheit: `MemTotal − MemAvailable` (≈98 GiB) und die klassische
  Formel (≈59 GiB) sind verschiedene Rechnungen — `Mlocked` ≈ 26,6 GiB und
  Shmem werden doppelt gezählt. Werkzeug: Skill `linux-ram-attribution`.

## Live genommen + Skill für den Neustart (22.11., verifiziert)
- PR #270 gemerged (`5701180b`), Hub live auf genau diesem Stand: `version.json` == HEAD,
  `dirty:false`, Health 200 nach 2 s, Inference-Route antwortet (401 ohne Token).
- Live im Browser belegt: Pane-Titel **„Inferenz“** (kein roher Schlüssel mehr), Prompt-Cache
  zeigt nur noch gemeldete Zeilen (6 statt 12), **0** „—“-Werte in den Kacheln, kein
  Overflow; „Im Moment“ zeigt während eines laufenden Requests gehaltene Token 97.316.
- Review-Token widerrufen, Datei geshreddert, ohne Token wieder 401; Browser geschlossen.
- Neuer Skill `hub-neustart-live` (Wachhund, version.json gegen HEAD, K7-Rekonstruktion,
  PWA-Cache beim Blick, Token-Widerruf) + README-Zeile; `check:skills`-Budget 4316 → 4560
  (243 Zeichen neue Beschreibung). `check:skills` OK (19 Skills).

## Titel als roher Schlüssel — Gate-Lücke geschlossen (22.11., verifiziert)
- Live zeigte der Pane-Titel `COMMON.INFERENCE`: P61-Commit `338a82e9` hat
  `common.inference`/`common.inference_title` aus den Katalogen gelöscht. de/en-Parität
  (`check:i18n`) konnte das nicht sehen — beide Kataloge verloren den Schlüssel zugleich.
- Neu im Gate: jeder literal benutzte `t("…")`-Schlüssel muss im de-Katalog stehen
  (Prüfung über `.ts` **und** `.tsx`; die Strings-Ratchet bleibt bei `.tsx`, damit ihre
  Baseline gültig bleibt). Rot-dann-grün belegt: ohne Schlüssel meldet der Gate
  „4 fehlende Schlüssel — ROT“ und die E2E fällt; mit Schlüssel beides grün.
- Außerdem: Prompt-Cache/Gerät/Summen-Kacheln zeigen nicht gemeldete Zeilen nicht mehr
  (kein `—`-Stapel), und eine Karte ganz ohne Messwert wird gar nicht gerendert.
- Belege: `check:i18n` OK, Playwright `inference-tempo` 5/5 (neu: kein roher Schlüssel,
  keine Halogen-Cache-Zeilen bei Strata), Vitest 60/60, Typecheck/Lint/arch/context grün.

## Nachzug P79 — zweite Runde (22.11., verifiziert)
Vier Defekte, die erst der Blick auf die **live gerenderte Seite** gezeigt hat:
- **Auslastung 10.000 %** und **CPU 860 %**: die Engines sind uneinheitlich — Strata
  meldete `gpu_util` schon als 0,87 und als 100, `cpu` als 56 und als 860 (Summe über
  alle Kerne). Neu: `anteilNormalisieren()` im Kern (0..1, 0..100, Kern-Summe),
  unplausibel bleibt null. Live jetzt 6 % / 1,8 %.
- **Verlaufs-Linien liefen aus ihrer Box**: `verlauf()` zeichnet in 32 Höhe, der
  `viewBox` der neuen Karte hatte 26 → LinienMal überlappen die Beschriftung. Gemessen:
  SVG-Höhe jetzt 32, Reihen ohne Überlappung.
- **`pcie_frac` kam als String** (`"0.15"`) → Feld verschwand still. `num()` nimmt jetzt
  zahlenreiner Text, sonst null.
- **„Letzte Anfragen" ohne Zeit**: die Requests standen anonym da, obwohl `at` im Vertrag
  liegt und der i18n-Schlüssel existierte. Jetzt erste Spalte `Zeit` (HH:MM:SS, hour12:false).
- Layout: Container-Breakpoints auf 560/700/1024 (Seitenpane ist schmaler als der Viewport —
  bei Viewport 710 misst das Pane nur 362 px, dort ist einspaltig richtig), drei Werte-Spalten
  erst ab 1024 px, Live-Kachel hält zwei breite Spalten für Textwerte (Phase).
Belege: Kern 17/17, PWA-Format 10/10, Playwright `inference-tempo` 5/5 (Desktop + Mobile,
inkl. Zeitspalte), Typecheck/Lint/i18n/arch/context grün, Screenshots 1280/710/390 ohne
Überlauf und ohne geklemmte Zellen.

## Nachzug P79 (22.11., verifiziert)
- Inferenz-Seite war gegen tokdeck unvollständig. Nachgezogen und im Live-JSON des
  echten Strata geprüft: Engine-Bauart (Kontext, KV `int8`, Experten 10 116/24 576,
  Arena 47 962 MiB, Batch-Slots, Drafting `mtp`, Spec 6, Vorbehandlungskappe,
  Pool-Worker, PCIe-Anteil), Slot-Halt (größter Slot), CPU 56 % + Disk, RAM live statt
  Verlaufsrest, Sekunden-Reihen als eigene Karte, PCIe getrennt nach **Slot-Max Gen 4
  × 16 bei Karte Gen 5** — der Engpass sitzt im Mainboard, nicht in der GPU.
- Messlatte: Kern 15/15, PWA-Format 9/9, E2E `inference-tempo` 5/5 (neue Assertions),
  Typecheck/Lint/i18n/arch/context grün.

## Einsatzstand (21.11., verifiziert)
- PR #264 ist gemerged (`11aeb4fe`), Quellzweig gelöscht. Der Hub läuft auf `main`
  (`4fa1f921`), ausgelieferte `version.json` == HEAD, `dirty:false`, health 200 nach 2 s.
- Nach dem Neustart rekonstruiert der Tracker die Request-Historie aus dem JSONL
  (`inference: 179 Requests rekonstruiert`) und schreibt weiter — K7 im Live-Betrieb.
- Wachhund: `/tmp/hub-neustart.sh` (Rückfall auf den zuletzt gesunden Stand, danach
  `git checkout main`).

## Terminal-Tab live genommen (23.11., verifiziert)
- PR #348 gemerged (`5dcd2525`; danach #349–#355 bis `a25ff1bf`), Hub live auf
  genau diesem Stand: `version.json` == HEAD, `dirty:false`, health 200 nach 2 s
  (Wachhund `/tmp/hub-sicher-neustart.sh`, Rückfall-Stand `9cde7892` nicht gebraucht).
- K7 nach dem Neustart: `recovery finished, recovered:6, failed:0`; laufende
  Session schreibt weiter (events.jsonl 1663 → 1665 Zeilen in 6 s).
- Live-PWA (Chromium, Service-Worker + Caches vorher entfernt, Gerätetoken
  danach widerrufen, Route ohne Token wieder 401): Terminal-Tab listet die
  Allowlist (evox2, Hub-Host) **plus** automatisch erkannte Shells des Hub-Hosts
  (sh, git-shell, rbash, systemd-home-fallback-shell — zsh/fish nicht installiert,
  bash vom Config-Ziel belegt); „Einfügen“/„Kopieren“-Knöpfe vorhanden, Verbindung
  auf lokalem bash steht, Puffer ohne ^V-Artefakte. Tastatur-Paste ist per
  Playwright-E2E belegt („Ctrl+V fügt ein und Enter führt aus“, rot ohne Fix);
  Headless-Chromium verweigert ohne Clipboard-Rechte den Systemclipboard-Weg —
  dort läuft der Knopf-Pfad auf den ehrlichen Fehlerhinweis.
- BUG-0273 (Strg+V wirkungslos) damit erledigt; Issue #347 vom Merge geschlossen.

## Wiederaufnahme nach Hub-Neustart (falls diese Antwort abbricht)
- Der Hub ist ein systemd-User-Service (`ancientvoid-hub.service`, `Restart=always`,
  `KillMode=process`) — Session-Worker überleben, der Hub kommt von allein hoch.
- Nach dem Neustart prüfen: `systemctl --user is-active ancientvoid-hub`,
  `curl -s 127.0.0.1:7373/api/health`, `curl -s 127.0.0.1:7373/version.json`
  (sha muss auf `feat/p79-inferenz-token-tempo` zeigen), `/tmp/hub-neustart.log`.
- Falls der Wachhund zurückgerollt hat (`HEAD` = Rückfall-Stand): `git checkout main`,
  Ursache im Log suchen, dann neu starten. Der Zweige-Zweig `feat/p79-…` existiert
  nicht mehr — P79 liegt in `main` (PR #264).
- Konfigurations-Backup: `/tmp/hub.config.vor-p79.json`.

## Nächste Schritte
1. `git fetch origin` → `origin/main` in `feat/p79-inferenz-token-tempo` mergen,
   Gates erneut (lint/typecheck/gezielte Tests).
2. `npm run -w @ancientvoid/pwa build`.
3. `hub.config.json`: Abschnitt `inference` ergänzen.
4. Neustart-Skript `/tmp/hub-sicher-neustart.sh` (detached): stoppen, starten,
   Health-Check; bei Ausfall Rückkehr auf den vorherigen Stand und erneuter
   Start. Log: `/tmp/hub-neustart.log`.
5. Live-Review der Seite im Browser (1280 / 710 / 365 px) mit echten
   Strata-Zahlen; Mängel beheben.
6. Push/PR, sobald GitHub-Zugang vorhanden.

## Entscheidungen
- **Eigene Spur neben `aimetrics` (P59), nicht dort andocken**: P59 liefert
  skalarisierte Felder im 10-s-Takt; Verteilungen brauchen eine engmaschige
  Request-Historie. Preis: ein zusätzlicher `/metrics`-Abruf je Engine und Takt.
  Begründung im Epic `epics/EPIC-P79-inferenz-token-tempo.md`.
- **Historie pro Quelle getrennt** (Feld `source` in jedem Request-Datensatz):
  gemischte Perzentile über zwei Engines wären eine falsche Aussage — durch den
  Test gefunden und korrigiert.
- **Keine erfundenen Verteilungen**: Engines ohne Einzel-Requests (llama.cpp,
  Halogen) liefern `features.perRequest=false`, die Seite zeigt den Grund.
- **PWA im Hautton der App**, nicht als schwarzes Terminal: übernommen ist die
  Disziplin (Herkunft an jeder Zahl, fehlende Blöcke verschwinden), nicht die
  Green-on-Black-Optik von tokdeck.

## Ausgeliefert 2026-12-02 — Hauptzweig 658d9c36 (Hub läuft darauf)
- **#679 Kachelkopf, hell:** Rand-Token statt Text-Token, weiche Gefahrenfläche für „Stop“,
  Platte unter dem aktiven Reiter, Kopfzeile mittig ausgerichtet (Punkt/Knöpfe Mitte y=128).
- **#680 Umriss im Kachelkopf:** jede Taste mit `--border-strong`, Trennhaar zwischen
  Ansichts-Reitern und Sitzungs-Tasten, Akzentstrich innen statt eckig über die Rundung,
  aktiver Reiter mit Wort („⋯ Verlauf“) im Einzelkachel-Raster, Sitzungs-Menü `⋮` statt `⋯`
  (zwei gleiche ⋯-Knöpfe waren ununterscheidbar), `diff`-Symbol als lesbares `+ −`.
- **#684 Tagesmarke:** `day-sep` klebt oben und blockierte Klicks auf Chat-Knöpfe
  (`intercepts pointer events`) — `pointer-events: none` plus `scroll-padding-top: 34px` an
  `.tail-scroll`. Ausgelöst durch #680 (Kopf 4 px höher), belegt durch Vergleich mit einem
  Worktree auf 0df7ef1c.
- **Kein breiter lokaler Lauf mehr:** Extension `~/.pi/agent/extensions/no-long-tests.ts` sperrt
  Playwright/e2e, ganze npm-/vitest-Suiten, Gate-Skripte und Tests mit hohem timeout;
  Rezept und CI-Log-Technik im Skill `fast-local-verification`.


## Stand 2026-07-09 spaeter Abend (P106-Lauf, dritte Schicht)

- **gemergt:** `issues` #908 → main `8d8e7021` (legacy.ts 811 → **784 Z**,
  `RouteContext.deps` **56 → 55**; `coreIssueTrackLink` elf Zeilen kopiert, keine
  Ports, keine ADR). `statistics` #911 → in `feat/p106-t106-47-runs` gemerged
  (`80f928db`): `composition/statistics.ts` mit `wireStatistics`, `deriveTurnMetrics`
  wird `statistics` als Parameter gereicht (D1), legacy.ts haelt dort **811 Z**.
  `approvals` #890 (eigener Lauf) liegt in main (`f3940538`).
- **in Begutachtung:** #907 `runs` (T106.47) — `features/runs` application/ (derive
  239, evaluation 142, estimate 86, evaluation-summary 47, turn-metric-store 20,
  api 28, ports 37) + `composition/runs.ts`; Kern **21 → 20** Module,
  `packages/core/src` netto **−462 Z**; Haelter `EvaluationStore`,
  `SessionFactTurns`. lokal gruen: 21+16+1 (runs), 9 (statistics-rollup), 7
  (session-facts), 10 (statistics), 6 (statistics-Routen), 50/51 (server.test),
  2 (composition-session-collaborators), 22 (scripts/eval/evaluation).
- **Doppelarbeit zweimal selbst korrigiert:** `issues` (#908 von SiLenTTz) und
  `swarm` (#918 von SiLenTTz) hatte je eine andre Session schon gebaut; meine
  Zweige bleiben lokal und werden **nicht** gemergt
  (`spare/p106-t106-21-zweitversion`, `spare/p106-t106-28-swarm-zweitversion`).
  Merksatz: **vor** dem ersten Commit `git ls-remote --heads origin | grep p106`
  und `gh pr list --search <task>` — die Akte hinkt, der Remote ist die Wahrheit.
  Beim swarm-Zweig fiel zusaetzlich auf: die P106-Akte war zwischenzeitlich von
  einem andren Zweig ueberschrieben (statistics-Eintrag fehlte) — vor jedem
  Docs-Commit die Akte erneut lesen.
- **harness #927 (T106.44, verifiziert gruen):** Flaeche in apps/hub/src/features/harness
  (application/inventory 184, infrastructure/probe-runner 40, api, composition/harness.ts
  `createHarnessFeature`), Kern 18 → 17 Module, modules −350 Z. Zwei Ausnahmen im Code
  begruendet: `AdapterRegistry` → `packages/core/src/platform/adapter-registry.ts` (26
  Kern-Testdateien und der Kern selbst bauen ihn — core → hub waere abwaerts), und
  `refuseSpec`/`refuseSteer` → `packages/contracts/src/harness/gates.ts`. RouteDeps bleibt
  55: Sonde nutzt das vorhandene Feld `probeRunner`, app.ts fuellt es ueber composition.
  **Lehre: Beleg-Kreuze setzt `scripts/finish-gate.mjs tick` erst NACH dem Merge** (offener
  PR ⇒ „Beleg erst nach Merge"); von Hand gesetzte Kreuze meldet check:epics K3 als
  „abgehakt ohne Beleg" — Kreuz also NIE im Code-PR.
- **BUG-0365 (neu, offen):** Der connections-Wächter (Regel 5, Bar 19) war durch
  `custom-models.test.ts` gedeckt, die T106.72 aus dem harness-Modul in den
  connections-Ordner gelegt hatte; mit eigenen Dateien zaehlt connections nur 16.
  PR #927 setzt den harness-Bar auf die Wahrheit (6 Dateien / 21 Tests / 71 Pruefungen)
  und laesst connections bei 19. Entscheidung (drei Faelle zurueck ODER Bar korrigieren)
  ist offen. Naechste freie Bug-Nummer: **0366**.
- **Auslieferung nachgewiesen (08.12.2026 00:56 UTC):** main gezogen (7b23a810), PWA gebaut
  (`assets/index-trxYGScB.js`), Hub neu gestartet nach 30 s ohne Kindprozess —
  runtimeSha = checkoutSha = pwaSha = **7b23a810**, dirty false, health 200;
  `/api/loops`, `/api/runs`, `/api/inventory`, `/api/statistics/session`,
  `/api/connections/models` antworten 401 (registriert, nicht 404).
- **Runner-Lage:** `verify` und `e2e-pr-shards` haengen 20-30 min in der
  Warteschlange (Kontingent); Auto-Merge steht scharf auf #907, #915, #918.
  #918 `verify` einmal rot, Autor hat nachgeschoben — die swarm-Flaeche hoert auf
  diesen PR.
- **Sperrklinke main:** deps **55**, legacy.ts **784 Z**, Kernmodule **18**
  (nach #918: 17, nach #907: 16).
