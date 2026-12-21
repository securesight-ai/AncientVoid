# CI-Runbook: GitHub Actions, rote Läufe, lokale-vs-CI-Regel

**Art:** how-to

Stand: 30.11.2026 · Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ·
Inventar: [CI-Gate-Inventar](ci-gate-inventar.md) · Historie: [EPIC-P28](../epics/EPIC-P28-reproduzierbare-ci.md),
[ADR-0049](adr/0049-selbstverwalteter-ci-runner.md)

## 0. Geltung seit 16.11.2026

Das Projekt liegt öffentlich auf GitHub (`securesight-ai/AncientVoid`). Die gehostete
CI ist **GitHub Actions** auf GitHub-gehosteten `ubuntu`-Runnern.

| Nachweis | Pflicht für PRs nach `main` |
|---|---|
| Lokale Gates (`AGENTS.md`, Abschnitt Kommandos) | ja, vor jedem PR |
| GitHub Actions PR-Gate (`ci.yml`, Job `verify`: schnelle Kern-Tests, Lint, Typecheck, Build) | ja, Required Check per Branch-Protection |
| GitHub Actions volle Messlatte (`nightly.yml`: volle Vitest-Suite inkl. Slow-Tests, `k8`, `e2e` als Shard-Matrix) | nein — sie läuft auf `ci/full-suite` zweimal täglich im Zeitlauf (laufzeit-Beschluss 16.11.2026) |
| GitHub Actions `e2e-pr` (`ci.yml`, 4 Shards auf dem Merge-Ref, nur bei Treffer in `apps/pwa/src/**`, `apps/hub/src/**`, `e2e/**`, `packages/contracts/src/**`, `docs/funktionsinventar.md`) | ja — Required seit 14.12.2026 auf PRs mit Treffer im Filter; ohne Treffer meldet der Job SKIPPED und gilt als erfüllt (Messlauf `docs/messlauf/2026-12-14-e2e-pr-gate.md`, [ADR-0134](adr/0134-e2e-im-pr-gate-fuer-oberflaechen-prs.md)) |

- Beide Nachweise gelten **zusätzlich**, keiner ersetzt den anderen.
- Ein roter Lauf blockiert den Merge. Liegt die Ursache nachweislich nur in
  der Umgebung (Runner-Flake, Dienst-Ausfall, Netz beim `npm ci`), wird das im
  PR benannt und der Lauf **einmal** neu gestartet (§3) — nie als Pass gemeldet.
- `cancelled`/fehlende Jobs sind kein Pass. Abgebrochene oder veraltete
  Läufe (älterer SHA) zählen nicht. Auf PRs läuft bewusst nur der schnelle
  Gate (`verify`); die vollen Läufe (Zeitplan, manueller Start) müssen voll
  durchlaufen — dort ist jeder Skip und jeder fehlende Job kein Pass.
- **Keine self-hosted Runner** für dieses öffentliche Repo (§4).
- Produktfunktionen für GitLab (Forge-Modul, EPIC-P37) sind davon unberührt;
  diese Regel betrifft nur die CI dieses Repos.

**Historie:** Bis 16.11.2026 lag das Projekt privat auf `gitlab.com`; die
Pipeline (`.gitlab-ci.yml`) lief auf dem selbstverwalteten Projekt-Runner
`av-docker` ([ADR-0049](adr/0049-selbstverwalteter-ci-runner.md),
EPIC-P28). Ab 15.11.2026 galt sie dort nicht mehr als Merge-Gate. Alte
Links auf `gitlab.com/SiLenT_Tz/…` zeigen auf das private Archiv.

## 1. Jobs

| Job | Inhalt | Lokales Gegenstück |
|---|---|---|
| `verify` (`ci.yml`, PR-Gate) | `npm ci` (aus `node_modules`-Cache nur bei exaktem Lockfile-Treffer), Typecheck, Lint, Checks (`check:*`), schnelle Kern-Tests (ohne Slow-Liste), PWA-Build — die Kern-Tests laufen im Hintergrund parallel zu Guards und Build | `npm run test:fast && npm run lint && npm run typecheck` |
| `cache-warm` (`cache-warm.yml`, Push auf main bei Lockfile-Wechsel) | frische Installation aus dem Lockfile auf main und Speichern des `node_modules`-Caches — PR-Zweige sehen nur Caches vom eigenen Zweig und von main; der Kaltlauf-Beweis bleibt hier | `npm ci` |
| `vitest-full` (`nightly.yml`) | die komplette Vitest-Suite inkl. Slow-Tests (Liste `scripts/slow-tests.json`, Generator `scripts/gen-slow-tests.mjs`, Drift-Vorschlag im Log); Checkout mit voller Historie (`fetch-depth: 0`), weil der P84-Korpustest Commits aus der Repo-Geschichte liest ([BUG-0296](../bugs/bug-0296-nightly-ohne-historie-korpustest-rot.md)) | `npm test` |
| `k8` (`nightly.yml`) | Lasttest 20 Sessions × 30 ev/s | `npm run loadtest` |
| `e2e-shards` + `e2e` (`nightly.yml`) | Playwright Chromium gegen einen echten Hub, danach Skip-Bericht (4 Shards parallel, Browser-Cache); der Aggregations-Job `e2e` fasst die Shard-Berichte nach denselben Regeln zusammen (fehlender Bericht, null Tests, Failures — `scripts/ci-e2e-aggregate.mjs`) | `npm run test:e2e` |
| `e2e-scope` + `e2e-pr-shards` + `e2e-pr` (`ci.yml`, seit 30.11.2026) | Required seit 14.12.2026 auf PRs mit Treffer im Filter ([ADR-0134](adr/0134-e2e-im-pr-gate-fuer-oberflaechen-prs.md), Messlauf `docs/messlauf/2026-12-14-e2e-pr-gate.md`): `e2e-scope` prüft den Merge-Ref per `git diff` auf `apps/pwa/src/**`, `apps/hub/src/**`, `e2e/**`, `packages/contracts/src/**`, `docs/funktionsinventar.md`; bei Treffer fahren 4 Shards dieselben Schritte wie im Nightly, `e2e-pr` aggregiert und meldet Rot selbst (ohne `continue-on-error`; die Shards behalten es, jeder liefert seinen Bericht); ohne Treffer SKIPPED = erfüllt; ein neuer Push bricht den Lauf ab | `npm run test:e2e` |

Der PR-Gate läuft auf jedem PR (auch reine Doku- und Dependabot-PRs);
`dependabot-automerge.yml` stellt auf jedem Dependabot-PR mit **Patch-/Minor**-Bump
Auto-Merge ein (Merge-Commit, Branch weg) — der Merge feuert erst, wenn der
Ruleset `main-gate` den grünen `verify` sieht; rote PRs bleiben offen und
sichtbar. **Major-Bumps** mergt bewusst niemand automatisch: API-Brüche deckt
nur die volle Messlatte im Nightly auf. Security-Advisories übersteuern nicht —
auch sie laufen durch den PR-Gate (2026-11-24).

Freigabe durch die andere Seite ist Konvention (seit dem Beschluss 08.12.2026
erzwingt sie kein Ruleset mehr) für jeden Dependabot-PR, der `/package.json` oder
`/.github/workflows/` berührt; `CODEOWNERS` bleibt als Routing erhalten.
`.github/dependabot.yml` hält diese Fälle klein (seit 08.12.2026):

- **npm:** `versioning-strategy: increase-if-necessary` — ein Patch oder Minor
  innerhalb der Range ändert nur das Lockfile. Ein Major oder eine Version
  außerhalb der Anforderung hebt die Zeile in `package.json` an und bleibt ein
  Freigabefall; so stehen Exaktpins (`typescript` 6.0.3, `js-yaml` 5.5.0) erst
  nach einer Review auf einer neuen Version.
- **Actions:** Bumps unterhalb Major kommen gebündelt in einem PR pro Woche
  (`groups.actions`) — eine Freigabe statt eine je Action. Major-Bumps bleiben
  einzelne PRs.

Die vollen Läufe (`nightly.yml`) laufen um 04:37/16:37 UTC (seit 30.11.2026,
Cron abseits der vollen Stunde — Messreihe unten) und per
`workflow_dispatch`; alle Jobs prüfen denselben beim Start festgehaltenen SHA.
Dafür wartet `prepare` bis zu 90 s, bis `ci/full-suite` dem main-HEAD entspricht
— ein manueller Start direkt nach einem Merge kann sonst den Vorgänger-Stand
testen, während `pipeline-sync` noch läuft (gesehen 16.11.2026). Nach Ablauf
scheitert der Resolve laut statt still einen veralteten Stand zu prüfen.
Ein Push startet nur die Branch-Synchronisierung, keine Vollsuite.
Der Sync-Workflow hat eine eigene Concurrency-Gruppe und wartet nicht auf
einen laufenden Volltest. Nightly liest den Testbranch mit Leserechten.
Zusätzlich zieht ein Takt alle zehn Minuten nach (`schedule` in
`pipeline-sync.yml`): Merges der Auto-Merge-Workflows lösen keinen `push` aus
(BUG-0372), der Testbranch kann nach ihnen bis zu zehn Minuten hinter `main`
liegen.
Laufende Vollsuiten werden durch neue Pushes nicht abgebrochen. Die genaue Schrittfolge
steht ausschließlich in `ci.yml` und `nightly.yml`. **K8 bleibt
20 Sessions × 30 Events/s**, lokal wie in CI; keine Job-Konfiguration darf
diese Messlatte entschärfen. Fehlt in CI der Browser, muss `e2e` rot enden,
nicht still skippen.

### Zeitplan: Startverspätung der Planläufe (EPIC-P94 T94.9)

Bis 30.11.2026 stand der Cron auf `0 3,15 * * *`. Gemessene Starts der
Planläufe (`createdAt`, `gh run list --workflow nightly.yml --event schedule`;
Soll war 03:00/15:00 UTC):

| Run | Soll-Slot | Ist-Start (UTC) | Verspätung | Ergebnis |
|---|---|---|---|---|
| 45309380216 | 23.11. 15:00 | 24.11. 02:02 | +11 h 02 | failure |
| 45402898672 | 24.11. 03:00 | 24.11. 13:23 | +10 h 23 | failure |
| 45512916766 | 24.11. 15:00 | 24.11. 23:47 | +8 h 47 | failure |
| 45612029753 | 25.11. 03:00 | 25.11. 12:15 | +9 h 15 | success |
| 45721686012 | 25.11. 15:00 | 25.11. 23:28 | +8 h 28 | success |
| 45815476829 | 26.11. 03:00 | 26.11. 11:59 | +8 h 59 | failure |
| 45911512885 | 26.11. 15:00 | 26.11. 23:32 | +8 h 32 | failure |
| 45993867799 | 27.11. 03:00 | 27.11. 11:51 | +8 h 51 | failure |
| 46081518349 | 27.11. 15:00 | 27.11. 23:16 | +8 h 16 | failure |
| 46139916945 | 28.11. 03:00 | 28.11. 11:26 | +8 h 26 | failure |
| 46194660968 | 28.11. 15:00 | 28.11. 22:03 | +7 h 03 | failure |
| 46258229559 | 29.11. 03:00 | 29.11. 11:38 | +8 h 38 | failure |
| 46315569141 | 29.11. 15:00 | 29.11. 22:03 | +7 h 03 | failure |
| 46424777759 | 30.11. 03:00 | 30.11. 13:04 | +10 h 04 | failure |

Vierzehn Läufe in Folge starteten 7–11 h nach ihrem Slot: GitHub führt
`schedule`-Events nur best effort aus, und die vollen Stunden sind dort die
Zeiten höchster Last. Deshalb steht der Cron seit 30.11.2026 auf
`37 4,16 * * *` (04:37/16:37 UTC). Die Ist-Starts nach der Umstellung werden
hier fortgeschrieben, sobald Läufe gelaufen sind (EPIC-P94 T94.9: sechs
Läufe); Maßstab ist der Cron-Eintrag.

Messreihe seit der Umstellung (Stand 07.12.2026, alle Planläufe seither —
neun Läufe, Soll 04:37/16:37 UTC; Verspätung gegen den zuletzt vor dem Lauf
liegenden Slot):

| Run | Soll-Slot | Ist-Start (UTC) | Verspätung | Ergebnis |
|---|---|---|---|---|
| 46766714057 | 01.12. 16:37 | 01.12. 23:07 | +6 h 30 | success |
| 47034048718 | 02.12. 16:37 | 03.12. 04:16 | +11 h 39 | failure |
| 47274704004 | 04.12. 04:37 | 04.12. 05:33 | +0 h 56 | success |
| 47447266558 | 04.12. 16:37 | 04.12. 23:30 | +6 h 53 | failure |
| 47526570672 | 05.12. 04:37 | 05.12. 13:43 | +9 h 06 | failure |
| 47579076339 | 05.12. 16:37 | 05.12. 22:49 | +6 h 12 | success |
| 47657745519 | 06.12. 04:37 | 06.12. 13:55 | +9 h 18 | success |
| 47713034455 | 06.12. 16:37 | 06.12. 22:55 | +6 h 18 | failure |
| 47863550465 | 07.12. 04:37 | 07.12. 16:12 | +11 h 35 | failure |

Die Verspätungen bleiben bei 1–12 h; die Minuten-Verschiebung hat sie nicht
beseitigt — GitHub-Planläufe bleiben best effort. Die Messreihe ist erfüllt
(sechs Läufe, Schwelle erreicht am 05.12.2026); die Tabelle steht bis zum
Messstichtag 07.12.2026.

### Parallelitaet der Test-Tiers

Tier A (`test:fast`, PR-Gate) laeuft parallel mit **max. 16 Forks, hoechstens Kerne minus
zwei**; Tier B (`test:slow`) bleibt
seriell (`maxWorkers: 1`), weil dort die zeit- und portbasierten Dateien stehen
(`scripts/slow-tests.json`). Stufe ohne Code-Aenderung verstellbar: `VITEST_WORKERS=4`.

Gemessen auf einem Windows-Desk mit 20 Kernen (2026-11-17): Tier A **23 s** (16 Forks, automatisch skaliert)
gegen 36 s (8 Forks), 246 s (seriell) und 451 s (Ausgangslage mit kaputtem Attrappen-Spawn).
Ein Hosted-Runner mit 4 Kernen faehrt dabei 2 Forks, nicht 16 — der Lauf laeuft nicht gegen
den Runner-Arbeitsspeicher. Drei zeitkritische Dateien (`handover`, `steer-wait-timeout`,
`turn-state`) wechseln ihre Rot/Gruen-Zugehoerigkeit zwischen Laeufen: gemeldet als Issue #85.

## 2. Einen Lauf lesen

```bash
gh pr checks <nr>                         # Status aller Checks eines PRs
gh pr checks <nr> --watch                 # bis zum Ende verfolgen
gh run list --branch <branch> --limit 5   # Läufe eines Branches
gh run view <run-id>                      # Jobs und Schritte
gh run view <run-id> --log-failed         # nur die Logs der fehlgeschlagenen Schritte
gh run download <run-id> -n e2e-report-shard-1 -D e2e-report-shard-1   # Artefakt laden
```

Artefakte (14 Tage): `vitest-junit` aus `verify`/`vitest-full` (JUnit-XML) und
`e2e-report-shard-<n>` aus den Shard-Jobs (`playwright-report/` mit Traces/Screenshots,
`test-results/` mit JUnit-XML, `ci-artifacts/e2e-report.md` mit benannten
Skips). `gh run view <run-id>` listet sie. Artefakte sind im öffentlichen Repo für
alle sichtbar — daher keine Secrets, Hostnamen oder Home-Pfade in Test-Output.

Lokaler Nachbau eines Linux-Laufs im Container (Default-Image `node:26`, per
`CI_REPRO_IMAGE` änderbar — CI nutzt Node 24; kalt ohne Cache):

```sh
scripts/ci-repro.sh            # verify inkl. K8
scripts/ci-repro.sh --e2e      # zusätzlich Playwright/Chromium
scripts/ci-repro.sh --warm     # mit npm-Cache-Volume (Schnelltest, kein Kaltbeweis)
```

## 3. Fehlerklasse und Re-run

Vor jedem Re-run die Klasse aus `--log-failed` bestimmen:

| Befund | Klasse | Maßnahme |
|---|---|---|
| Test-, Lint-, Typ- oder Check-Fehler | Produkt/Test | **kein Re-run** — Ursache lesen, Fix pushen; lokal mit demselben Kommando reproduzieren |
| Nur in CI rot, lokal grün | Umgebung **oder** latenter Bug | erst `scripts/ci-repro.sh` (Linux, kalt); reproduziert → Bug (`bug-report`) |
| Runner-Abbruch, Timeout ohne Testbezug, Netzfehler bei `npm ci`/Browser-Download | Infrastruktur | **einmal** neu starten, beide Läufe im PR benennen |

```bash
gh run rerun <run-id> --failed     # nur fehlgeschlagene Jobs wiederholen
gh run rerun <run-id>              # kompletter Lauf
```

**Automatisch (19.12.2026):** `ci-infra-retry.yml` startet die roten Jobs eines PR-Laufs
**einmal** neu, wenn das Log nur Infrastruktur zeigt (HTTP 5xx beim Checkout, Runner-Shutdown,
Verbindungsabbruch, Netzfehler bei `npm`) und keinen Test-, Lint- oder Check-Fehler
(`scripts/ci-infra-retry.mjs`, Test daneben). Alles andere bleibt rot und braucht den Fix.

Produktfehler werden nie durch Wiederholen grün. Zeitkritische Tests, die
nur auf langsameren Runnern rot werden, sind Bugs (Vorbild BUG-0092), keine
Flakes zum Wegklicken.

## 4. Sicherheit für das öffentliche Repo

**Keine self-hosted Runner.** Ein öffentliches Repo führt Workflows für
Pull Requests aus Forks aus; ein eigener Runner würde fremdem Code
Zugriff auf einen persönlichen Rechner und dessen Netz geben (persistente
Prozesse, Cache-Vergiftung, Netzzugriff). GitHub-gehostete Runner sind pro
Job frisch und isoliert.

Einstellungen (*Settings → Actions → General*) und Workflow-Regeln:

- **Fork-PR-Workflows brauchen Freigabe** („Require approval for all
  external contributors“). Vor der Freigabe den Diff lesen — besonders
  Änderungen an `.github/`, `package.json`-Skripten, Lockfile und `scripts/`.
- **`GITHUB_TOKEN` standardmäßig read-only** („Read repository contents
  permission“); Workflows setzen `permissions:` explizit und minimal.
- Trigger ist **`pull_request`, nie `pull_request_target`** — sonst liefe
  Fork-Code mit Schreib-Token und Secrets des Basis-Repos.
- **Actions per Commit-SHA gepinnt** (`uses: owner/action@<sha> # vX.Y`),
  nicht per Tag.
- **Dependabot** hält die gepinnten Actions aktuell (`.github/dependabot.yml`,
  Ökosystem `github-actions`); Updates laufen als normale PRs durch dieselbe CI.
- **Keine Secrets** in Workflows. Braucht ein Job je eines, nur über
  Environments mit Freigabe und nie in Jobs, die Fork-Code ausführen.
- Branch-Protection auf `main` (Ruleset `main-gate`, aktiv seit 16.11.2026):
  Required Check ist `verify` (der schnelle PR-Gate aus `ci.yml`, ohne
  Auto-Update-Regel — der Gate prüft ohnehin den Merge-Ref); kein
  Force-Push (non-fast-forward), kein Löschen von `main`. Direkter Push auf
  `main` aktualisiert ebenfalls den Testbranch; normale Arbeit geht per
  PR. Die vollen Läufe (`nightly.yml`) sind kein PR-Gate.
- **Pull-Request-Regel von `main-gate`, gelockert am 08.12.2026** (besprochen von
  beiden Maintainer:innen, Ruleset-Patch liegt bei `SiLenTTz` als Admin — bis der
  Patch liegt, erzwingt der Ruleset noch `require_code_owner_review`):
  `required_approving_review_count` 0, `require_code_owner_review` aus,
  `require_last_push_approval` aus, `dismiss_stale_reviews_on_push` an, als
  Merge-Typ nur Merge-Commit. Grund, in einer Zeile: GitHub erlaubt keine Freigabe
  des eigenen PRs, und die Freigaben der anderen Seite wurden von der Autorseite
  entwertet — damit hing jeder PR beider Seiten an der Freigabe, die niemand mehr
  geben konnte. `verify` bleibt Required; ein roter PR merge-t nicht, egal wer
  drückt. Der Testzweig `integration/p101-sauber` (Ruleset `p106-integration`) bleibt
  bewusst strenger: eine Freigabe, Code-Owned-Pflicht, Last-Push-Approval.

## 5. Lokale-vs-CI-Regel

- Lokal vor jedem Commit-Vorschlag: `npm test`, `npm run lint`,
  `npm run typecheck`; bei PWA/Server-Routen/SessionManager/Adaptern
  zusätzlich `npm run test:e2e`; vor Bugfix-/Epic-PRs `npm run gate`.
- Keine schweren lokalen Läufe (Loadtest, Voll-E2E) parallel zueinander auf
  einem ausgelasteten Arbeitsrechner — der timing-sensible K7-Recovery-Test
  scheitert sonst
  ([BUG-0092](../bugs/bug-0092-k7-recovery-test-flaky-parallel-last.md)).
- Lokal betroffene Packages testen; vollständiges E2E nur bei UI-/Routen-/
  SessionManager-/Adapter-Änderungen (AGENTS.md). Die Vollsuite fährt `k8`/`e2e` auf dem synchronisierten Testbranch.

## 6. Negativproben (jährlich oder nach Workflow-Umbau)

1. **Absichtlich fehlerhafter Test:** Wegwerf-Branch mit rotem Test als PR
   → `verify` muss rot sein, Merge-Button gesperrt; PR schließen, Branch löschen.
2. **Fehlender Chromium:** Wegwerf-Branch, der den Browser-Install aus `e2e`
   entfernt → Job muss rot enden (kein stiller Skip).
3. Danach denselben sauberen Commit erneut laufen lassen und grün sehen.

Belege (Run-IDs) im jeweiligen PR bzw. Epic unter Abschlussnachweisen.

## 7. Automatische CI-Bugs (EPIC-P28, K1–K10)

`nightly-bugs.yml` reagiert auf fehlgeschlagene `nightly`- und
`pipeline-sync`-Läufe, auch wenn das Setup oder die Branch-Synchronisierung
scheitert.

**Lauf-Ticket (EPIC-P94 T94.3, seit 30.11.2026):** Für `nightly` bleibt ein
Ticket namens `CI-Bug: nightly` mit Marker `ancientvoid-nightly:nightly`
über aufeinanderfolgende rote Läufe offen. Der
verwaltete Block im Body führt Lauf-Link, SHA, Laufzeit, „N. roter Lauf in
Folge“ (abgebrochene Läufe zählen nicht) und je Job das Ergebnis. Für
E2E-Shards und `vitest-full` steht dort die Liste der fehlgeschlagenen Tests je
Spec-Datei mit Zählern (fehlgeschlagen, flaky, übersprungen), gelesen aus den
JUnit-Artefakten des Laufs (`e2e-junit.xml` je Shard, `vitest-junit.xml`) mit
`parseJUnit` aus `scripts/ci-e2e-report.mjs`. Fehlt ein Artefakt, sagt das
Ticket das ausdrücklich („Berichtsartefakt `e2e-report-shard-2` fehlt — keine
Testliste für diesen Lauf“); es gibt kein stilles Zurückfallen auf die
Job-Ebene; ist die Datei nicht lesbar oder kein JUnit, nennt es den Grund
(`nicht lesbar (<Fehler>)`). Unter jedem fehlgeschlagenen Test steht seit
16.12.2026 seine Fehlermeldung als Fortsetzungszeile (Attribut `message`,
Entities decodiert, Whitespace zusammengezogen, auf 300 Zeichen gekürzt,
tokenförmige Fragmente maskiert) — das Ticket ist ohne Job-Log lesbar; Stack
und Kontext bleiben im Artefakt. Ändert sich die Liste der roten Spec-Dateien
gegenüber dem letzten roten Lauf, kommentiert der Reporter die Änderung (+/−
Dateien); sonst wächst nur der Zähler im Body. Text außerhalb des verwalteten
Blocks bleibt — dort
trägt die Triage den Akte-Bezug je Spec-Datei. `pipeline-sync` bleibt beim
Ticket je Job. Job-Tickets des Nightly aus der Zeit vor dieser Regel (#450,
#451, #460, #466) schließen sich, sobald ihr Job grün läuft.

Beim ersten Live-Lauf entstand [#586](https://github.com/securesight-ai/AncientVoid/issues/586)
26 Sekunden nach Ende von [46504630718](https://github.com/securesight-ai/AncientVoid/actions/runs/46504630718).
Vier E2E-Shards lieferten ihre Spec-Listen. GitHub entpackte das einzelne
Vitest-Artefakt direkt in das Download-Ziel, daher benennt der Workflow den
Unterordner ausdrücklich. Ein erneuter Reporter-Lauf kann fehlende Berichte
ergänzen und bewahrt zuvor belegte Ergebnisse.

**Aggregat-Job (Ergänzung 30.11.2026):** Der Aggregations-Job `e2e` steht
solange nicht in der Job-Tabelle, wie ein Shard rot ist — er fällt dann per
Konstruktion und beschreibt keinen eigenen Befund. Ist er bei grünen Shards
rot (fehlender Bericht, null Tests, benannte Skips), steht er in der Tabelle.

**Auto-Close (EPIC-P71, 18.11.2026 — löst die frühere Regel „Grüne Läufe
schließen Bugs nicht automatisch" ab):** Jeder abgeschlossene `nightly`-Lauf
(auch teilweise grün; Abbrüche ausgenommen) schließt offene CI-Bug-Issues
der Jobs, die in diesem Lauf grün waren, mit Evidenz-Kommentar (Run-ID,
SHA, Job-Link) — das Muster des manuellen Schließens von #54–#57, jetzt
automatisch (`closeResolved` in `scripts/ci-pipeline.mjs`, Close-Job in
`nightly-bugs.yml`, dieselbe Concurrency-Gruppe, Code nur von `main`).
Das Lauf-Ticket `CI-Bug: nightly` schließt nur ein komplett grüner Lauf.
Bewusster Trade-off: Flaked ein Job zufällig grün, erzeugt ein erneutes
Auftreten wie bisher eine neue Issue; Re-Open per `gh issue reopen <nr>`
(Lebenszyklus: `docs/issues.md`). „workflow startup"-Bugs schließt nur ein
insgesamt grüner Lauf. CI-Bugs von `pipeline-sync`-Jobs bleiben vom
Auto-Close unberührt (Sync-Ausfall, kein Testversagen) und werden manuell
geschlossen. Abgebrochene Läufe erzeugen keinen Produktbug, schließen
nichts und bleiben als Abbruch sichtbar.

**Verwaiste Tickets (Ergänzung 30.11.2026):** Tickets von Jobs, die ein
abgeschlossener Lauf nicht mehr kennt (umbenannt oder entfernt), schließt der
Close-Job mit Evidenz — ein Lauf, der älter ist als das Ticket (Re-Run eines alten
Laufs), beweist das nicht und schließt nichts.

Der Reporter führt ausschließlich Code von `main` aus, liest Job-Metadaten
über die API und führt weder Logs noch Artefakte aus. Die Berichtsartefakte des
roten Laufs lädt der `report`-Job herunter (`actions: read`) und liest sie
ausschließlich als Daten (`parseJUnit`); ein misslungener Download lässt das
Ticket trotzdem entstehen. Nur dieser Workflow hat `issues: write`; nur
`pipeline-sync.yml` hat `contents: write`. Tests selbst haben Leserechte. Die
Implementierung und Negativfälle stehen in `scripts/ci-pipeline.mjs` und
`scripts/ci-pipeline.test.mjs`.

Historische Fehler lassen sich per `gh workflow run nightly-bugs.yml -f run_id=<ID>`
nacherfassen (z. B. nach einem Reporter-Ausfall). Es werden nur fehlgeschlagene
`nightly`-/`pipeline-sync`-Läufe ausgewertet, keine PR-Workflows.

## Abgespeckte PR-CI (seit 21.12.2026)
PRs nach `main` fahren im Check `verify` alle Guards, Typecheck, Lint und den Build, aber nur die Tests, die von geänderten Dateien erreichbar sind (`vitest --changed origin/main`; geänderte `package.json`, Lockfile oder Vitest-Config lösen die ganze Suite aus). Die volle schnelle Suite läuft auf `release/**` und im `nightly`. Braucht ein PR sie trotzdem (Querschnitts-Umbau): Label `ci-voll` setzen und den Lauf neu starten.
