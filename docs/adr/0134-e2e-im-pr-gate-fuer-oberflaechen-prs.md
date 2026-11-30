# ADR-0134 — E2E im PR-Gate für Oberflächen-PRs

**Status:** angenommen (Nutzervotum 30.11.2026, EPIC-P94 T94.8: Variante A) · **Betrifft:**
`.github/workflows/ci.yml` (Jobs `e2e-scope`, `e2e-pr-shards`, `e2e-pr`),
`scripts/messlauf-e2e-pr-gate.mjs`, Ruleset `main-gate`, Required-Check-Config des
Ralph-Connectors · **Bezug:** [ADR-0129](0129-dark-factory-ralph-connector-merge.md)
(„Erst grün, dann Merge-Befehl“), [ADR-0133](0133-dark-factory-autonom.md),
[CI-Runbook](../ci-runbook.md), Laufzeit-Beschluss 16.11.2026 (PR-Gate = schneller Kern),
Baseline [2026-11-30-e2e-pr-gate-baseline](../messlauf/2026-11-30-e2e-pr-gate-baseline.md),
AC-P94-6 · Issue [#545](https://github.com/securesight-ai/AncientVoid/issues/545)

## Kontext

Seit dem 16.11.2026 gate nur der schnelle Kern (`ci.yml`, Job `verify`) die PRs; die E2E-Shards
laufen erst im Nightly auf `ci/full-suite`. Das hält den PR-Gate kurz, hat aber einen Preis:
Spezifikationsfehler fallen erst einen halben Tag später auf, und dann auf einem Stand, der
bereits gemergt ist.

**Messwerte vom 30.11.2026** (Prüfstand der Baseline im Messlauf-Dokument):

| Größe | Wert | Herkunft |
|---|---|---|
| PR-Gate `verify` | 3–5 min | letzte 12 grüne `ci.yml`-Läufe |
| E2E im Nightly | 33–36 min Wanduhr, längster Shard immer `e2e-shards (2)` | Läufe 46139916945, 46194660968, 46258229559, 46296527437, 46315569141, 46424777759 |
| Gemergte PRs in 7 Tagen (23.–30.11.) | 152, davon 82 mit Treffer in den drei Pfaden, 54 in `e2e/` | Abfrage zum Votum, 30.11. |
| Baseline des Messskripts (23.11.–30.11. einschließlich) | 206 gemergt, 114 mit Treffer (55,3 %): `apps/pwa/src` 90, `e2e` 73, `packages/contracts/src` 40 | `node scripts/messlauf-e2e-pr-gate.mjs --since 2026-11-23 --until 2026-11-30`, 30.11. 20:19 UTC |
| Öffnung → Merge (Pfad-PRs) | Median 0,2 h, p90 4,2 h, Maximum 24,6 h (PR #474) | dieselbe Abfrage |
| letzter Commit → Merge (Pfad-PRs) | Median 0,1 h, p90 3,5 h, Maximum 19,5 h (PR #439) | dieselbe Abfrage |
| Nightly | seit 26.11. rot: 14 Planläufe 23.11.–30.11., letzter grüner 25.11. (45721686012) | `gh run list --workflow nightly.yml` |
| Lauf 46424777759 | 45 fehlgeschlagene Tests in 18 Spec-Dateien | Nightly 30.11. |
| PRs seit dem letzten grünen Nightly | 81 gemergt, keiner mit Spec-Lauf im PR | 25.11.–30.11. |

Die zwei Zählungen (152/82/54 und 206/114/73) weichen ab, weil Fenster und Zeitpunkt der
Abfrage nicht gleich sind: Das Skript zählt bis einschließlich 30.11. und zum späteren Zeitpunkt. Die
Richtung stimmt in beiden — mehr als die Hälfte der Merges berührt die drei Pfade.

Befund: Der Nightly ist seit fünf Tagen rot, und 81 PRs sind seit dem letzten grünen Lauf
ohne jeden Spec-Lauf auf `main` gelandet. Die Idee „E2E läuft ja im Nightly“ trägt aktuell
nicht, weil der Nightly nichts mehr grün bescheinigt.

## Entscheidung

### 1. Job `e2e-pr` in `ci.yml` — Variante A

- **Kein `paths:`-Filter auf Workflow-Ebene.** Er würde auch `verify` ausfiltern und damit
  PRs ohne Required Check machen. `verify` fährt weiter auf jedem PR.
- **`e2e-scope`** (kleiner Job): Checkout mit voller Historie, `git diff --name-only` vom
  Merge-Basis-Commit bis `HEAD`. Auf `pull_request` ist `HEAD` der Merge-Ref
  (`refs/pull/<n>/merge`) — genau der Stand, der geprüft wird. Output `changed=true`, wenn
  mindestens ein Pfad auf `^(apps/pwa/src/|e2e/|packages/contracts/src/)` passt.
- **`e2e-pr-shards`** (`needs: e2e-scope`, nur bei `changed == 'true'`): vier Shards parallel
  (`fail-fast: false`, 60 min), dieselben Schritte wie `e2e-shards` in `nightly.yml` — Node 24,
  `npm ci`, `npm rebuild esbuild`, Playwright-Cache, `npx playwright install --with-deps
  chromium`, `npm run test:e2e -- --shard=<n>/4`, Skip-Bericht, Artefakt 14 Tage.
- **`e2e-pr`** (`needs: [e2e-scope, e2e-pr-shards]`, `if: always()`): Aggregation über
  `EXPECTED_SHARDS=4 node scripts/ci-e2e-aggregate.mjs shards` wie der Nightly-Job `e2e`.
  Dieser eine Check-Name ist der spätere Required Check — rot bei rotem **und** fehlendem Shard.
- **Concurrency:** Die Gruppe `ci-<workflow>-<pr>` mit `cancel-in-progress: true` gilt für
  alle drei Jobs. Ein neuer Push bricht einen laufenden `e2e-pr` ab — gewollt: es zählt nur
  der Stand des letzten Push, und ein veralteter grüner Check wäre ein falscher.

### 2. 14 Tage informativ, dann Required

- Shards und Aggregator laufen mit `continue-on-error: true`. Der Check ist im PR sichtbar
  (rot im Job-Log, im Schritt-Ergebnis der Aggregation, im Artefakt), blockiert aber nichts.
  Ohne das Flag würde ein roter `e2e-pr` die Dark Factory anhalten (ADR-0129: kein anderer
  Check rot oder offen) — und das schon vor der ersten Messung.
- **Nach 14 Tagen** (Bericht 14.12.2026): Flag entfernen, `e2e-pr` im Ruleset `main-gate` und in
  der Required-Check-Config des Ralph-Connectors nachtragen (ADR-0129, Vorgabe `verify`).
- **Ersatzabsicherung**, falls ein Shard auf dem PR-Runner nicht belastbar ist: Hosted-Runner-
  Skips bleiben sichtbar und sind nie grün (Skip-Bericht je Shard, Aggregation macht bei null
  Tests rot). Der Live-Beweis, dass die Shards auf dem PR-Runner tragen, folgt nach dem Merge
  mit einem Oberflächen-PR; bis dahin ist das eine Annahme.

## Konsequenzen

- **Dark Factory, Messphase:** kein Required Check dazu; die Auto-Merge-Regel aus
  ADR-0129/0133 bleibt unverändert (warten auf `verify`, kein anderer Check rot — ein roter
  `e2e-pr` mit `continue-on-error` zählt nicht als rot).
- **Dark Factory, ab Required:** der Connector wartet auch auf `e2e-pr`; je Oberflächen-PR
  kommen rund 35 min dazu (Wanduhr des längsten Shards, gemessen im Nightly).
- **Runner-Minuten:** 114 Pfad-PRs in 8 Tagen × 4 Shards × ~35 min ≈ 265 Runner-Stunden in
  dieser Periode — rund ein Drittel dessen, was der Nightly in derselben Zeit braucht.
  [INFERENCE] Die Abschätzung nimmt die Nightly-Wanduhr je Shard; die PR-Shards sind nicht
  gemessen.
- **Jeder Push startet die Shards neu.** Bei 90 von 114 Pfad-PRs unter 15 min vom letzten Push
  bis Merge heißt das: der Merge wartet nicht auf `e2e-pr`, und ein großer Teil der Läufe wird
  durch den nächsten Push abgebrochen. Das ist in der Messphase korrekt (es zählt der letzte
  Stand) und ab Required der Grund, warum der Push → Merge dann ~35 min länger wird.
- **Die Messphase verlängert die Merge-Zeit nicht**, weil der Check nicht Required ist. Der
  Bericht 14.12. belegt deshalb nur Abdeckung und Treffer des Jobs; was er ab Required kostet,
  zeigt sich erst danach.
- **Der Pfad-Filter ist bewusst eng.** `apps/pwa/test/**`, `docs/**` und
  `packages/contracts/test/**` lösen ihn nicht aus. Das Messskript zeigt über die
  Pfad-Zählung, ob der Filter etwas Wichtiges verpasst.
- **Rot ist nur über die Schritte des Jobs erkennbar.** Weil `e2e-pr` mit
  `continue-on-error` läuft, meldet der Check-Run Erfolg auch bei rotem Schritt; das
  Messskript liest deshalb `actions/jobs/<id>`. Ein Blick auf den Haken im PR reicht in der
  Messphase nicht.

## Messplan (bis 14.12.2026)

Zielgrößen, erhoben mit `node scripts/messlauf-e2e-pr-gate.mjs --since <tag> --until <tag>`:

| Zielgröße | Was sie zeigt |
|---|---|
| Median und p90 von Öffnung → Merge | Durchlaufzeit des Prozesses inkl. Arbeit und Review |
| Median und p90 von letztem Push → Merge | Wartezeit auf CI, Review und Merge-Reihenfolge |
| Anzahl PRs mit Check `e2e-pr` | Abdeckung des Pfad-Filters |
| `e2e-pr` rot bei `verify` grün | Zahl der Regressionen, die der Job abfängt |
| Zahl der durch `e2e-pr` abgefangenen Regressionen | Specs, die ohne den Job erst im Nightly aufgefallen wären |

- **Bericht** 14.12.2026 nach Skill `messlauf` als
  `docs/messlauf/2026-12-14-e2e-pr-gate.md`; danach Entscheidung „Required“ mit Ruleset- und
  Connector-Änderung in je einem eigenen PR.
- **Vergleich mit der Baseline** vom 30.11.: Die Merge-Zeiten sollten in der Messphase
  unverändert bleiben (kein Required Check). Ist `e2e-pr` in der Messphase oft rot bei
  grünem `verify`, hat der Job seinen Zweck erfüllt — die Regressionen waren sonst im Nightly
  gelandet.

## Abgelehnte Alternativen

- **Variante B — Status quo (E2E erst im Nightly):** Null Extra-Minuten im PR, aber der
  Nightly ist seit 26.11. rot und 81 PRs sind ohne Spec-Lauf gemergt. Verworfen.
- **Workflow-`paths:`-Filter:** würde auch `verify` ausfiltern; PRs ohne Required Check
  wären die Folge. Verworfen.
- **`e2e-pr` sofort Required:** die Runner-Belastbarkeit auf PR-Ständen ist unbelegt, und
  jeder Oberflächen-PR würde sofort ~35 min länger brauchen. Die 14 Tage Messung sollen
  zuerst Werte liefern, bevor die Regel greift.
