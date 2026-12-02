# Ralph-Loop auf EPIC-P96 — Abschlussbericht und Verbesserungen (Stand 02.12.2026)

**Art:** bericht (datierter Snapshot; Belege aus CI-Läufen, PRs und Repros am Test-Hub)

Nutzerauftrag 02.12.2026: zwei offene PRs fixen und mergen; prüfen, ob der
Ralph-Loop auf EPIC-P96 wie erwartet gearbeitet hat; und ein deterministisches
Mittel, damit ein Agent die Pipeline prüft, bevor er etwas abschließt — „manchmal
klappt es, manchmal nicht, ich muss immer manuell nacharbeiten".

## 1. Was der Lauf gebracht hat

| Fakten | Wert |
|---|---|
| Lauf | `ralph-hub` dark auf EPIC-P96, 01:04–05:40 UTC, Review-Session pro Task |
| Ergebnis | 76 Commits, 148 Dateien, +19.925 Zeilen; 17 Aufgaben T96.0–T96.13b abgehakt |
| CI nach dem ersten Push | **nie grün** — `275d7e90` (REPAIR-3) und `f9bb6639` (REPAIR-4) rot |
| Reparaturrunden | REPAIR-3 (965 Zeilen Harness), REPAIR-4 (Guide-Inventar, CSS-Tokens) — am eigentlichen Fehler (`check:knip`) vorbei |
| Formales | Commit-Notation, Handover §16.1, ein Task je Runde, PR durch den Hub: korrekt |

Der Loop lief *formal* wie entworfen. Seine **Ende-Bedingung war aber das
Selbsturteil des Agenten**, nicht die CI: alle 17 Aufgaben inkl. „T96.12 Reale E2E"
waren abgehakt, ohne einen grünen Lauf.

## 2. Befunde, Belege, Fixes

| # | Befund | Beleg | Stand |
|---|---|---|---|
| B1 | Ende = Selbsturteil; `[x]` vor CI | Epic am Branch: 17 × `[x]`, 0 grüne Läufe | **gefixt** [#683](https://github.com/securesight-ai/AncientVoid/pull/683): Regel K3 + `finish-gate` |
| B2 | Reparatur-Agent bekam die letzten 1 MB eines Compound-Steps (grüner Test-Output); Fehler in Zeile 299 von 9.284 | Lauf 46818798539, [BUG-0341](../bugs/bug-0341-dark-lauf-reparatur-sieht-den-fehler-nicht.md) | **gefixt** [#682](https://github.com/securesight-ai/AncientVoid/pull/682): Check-Run-Annotationen |
| B3 | `verify` hatte genau eine Annotation: „Process completed with exit code 1" — kein Guard-Name | `gh api …/check-runs/143247032106/annotations` | **gefixt** #682: `::error::` je Guard |
| B4 | Notifications: 11 Meldungen für einen Lauf mit einer Reparatur (7 × „Zug fertig", gemergt als „eskaliert", Halt doppelt) | [BUG-0339](../bugs/bug-0339-loop-session-zug-fertig-je-zug.md), [BUG-0340](../bugs/bug-0340-loop-notify-immer-eskalation.md) | **gefixt** [#677](https://github.com/securesight-ai/AncientVoid/pull/677): Ergebnis nach Status, Meldung je Aufgabe |
| B5 | Gestapelter PR (#672) bekam nie CI: `ci.yml` triggert nur auf `branches: [main]`, Retarget feuert kein Event | `gh pr checks 672` → „no checks reported" | behoben durch Close/Reopen; **offen** V1 |
| B6 | `e2e-pr` informativ: #669 ging mit rotem Shard durch, `main` 8 h rot | `gh pr view 669` → e2e-pr FAILURE | Spec gefixt (#672); `finish-gate` zählt informative Checks; ab 14.12. Required (ADR-0134) |
| B7 | Review des PR #674: Rechteausweitung im Child-Broker (PM96-1), Absturz ab 65 Blockern, erschöpfte Reserve, Release-Gate „best-of", K7 nur im Arbeitsspeicher, wirkungslose Config, AC-P96-13 ohne Test — und **kein Produktivpfad** ruft die Fabric auf | [Review-Kommentar](https://github.com/securesight-ai/AncientVoid/pull/674#issuecomment-7340004866) | T96.15/18/19 **gefixt** im PR; T96.14 (Laufzeit), T96.16 (K7), T96.17 (Metriken) **offen** |
| B8 | `npm run i18n:catalog` ist auf `main` driftend: würde `features.ts` um 479 Zeilen und fünf `access_*`-Notification-Keys verkleinern | Repro im #677-Zweig | **offen** V2 |

## 3. Zustand des Loops nach den Fixes

Die Kette ist jetzt deterministisch und ohne LLM:

```
Aufgabe erledigt?  →  Agent schreibt nur die State-Datei (Regel 8); [x] setzt der Hub nach Merge (K3)
Roter Guard        →  ::error::<guard> rot  →  Annotation am Check-Run  →  Grund im Reparatur-Block
Merge              →  nur über finish-gate (Required UND informative Checks grün, MERGEABLE)
Beleg              →  finish-gate tick: Docs-PR „Beleg: <PR-URL> @<Merge-SHA>", Auto-Merge
Meldungen          →  loop.task_done je Aufgabe, ein Halt mit Gate, ein Ergebnis
```

Belegt: 503 Tests (#683), 110 (#682), 458 (#677), E2E `ralph-hub.spec.ts` 7/7
jeweils; am echten GitHub meldet `finish-gate check` für #674 präzise
„Mergebarkeit UNKNOWN, vier Shards ausstehend".

**Noch nicht geschlossen:** PR #674 selbst. Das Epic ist ehrlich (Spur R mit
T96.14–T96.19), aber T96.14 — der Produktivpfad, der ein Projekt anlegt,
dispatcht und integriert — ist die eigentliche AC-P96-1 und eine Designaufgabe.

## 4. Verbesserungsvorschläge (nach Hebel)

1. **V1 — `edited` im Trigger von `ci.yml`.** Gestapelte PRs bekommen nach dem
   Retarget keine CI (B5). `pull_request: types: [opened, synchronize,
   reopened, edited]` schließt die Lücke; bis dahin: Close/Reopen.
2. **V2 — i18n-Generator-Drift beheben (B8).** Entweder Katalog und Stand
   angleichen oder die Generierung aus `features.ts` herausnehmen. Beides ist
   ein eigener kleiner PR; solange er offen ist, sind Katalog-Keys von Hand zu
   pflegen (wie in #677 geschehen).
3. **V3 — Gate-Menge aus dem Diff, nicht aus der Wahl des Agenten.** Handover
   §16.1 sagt „gates: nur was dieser Task berührt" — bei 148 Dateien berührt
   jeder Task alles, und `check:knip` wurde übersprungen. Vorschlag: die
   Tabelle aus dem `gates`-Skill als Skript (`npm run gates:for -- <diff>`),
   das die zu fahrenden Guards aus den geänderten Pfaden ableitet.
4. **V4 — Review mit Substanz.** 17 Aufgaben in 4,5 Stunden heißt ~15 Minuten
   je Aufgabe inklusive „Review-Session"; T96.4 (persistenter DAG, Leases,
   Fencing) ist in der Zeit nicht zu reviewen. Vorschlag: der Review-Agent
   arbeitet mit dem `pr-review`-Skill gegen eine AC-Matrix und
   `entire graph impact`, und sein Block ist Teil des Handovers — dann wiegt
   „Verifiziert" etwas.
5. **V5 — Entire als Evidenz-, nicht als Gate-Lieferant.** `checkpointId` je
   Task ist im Handover-Schema vorgesehen, aber nicht geprüft. Vorschlag:
   `finish-gate tick` verlangt einen Checkpoint zum Merge-SHA
   (`entire`-Hooks schreiben ihn bereits), und die Reparatur-Runde startet mit
   `session-resume` auf der Ausgangs-Session statt kalt.
6. **V6 — Next im Epic:** T96.14, T96.16, T96.17 — mit dem Wächter als Ende.
   Danach `finish-gate tick` für alle Aufgaben aus #674; erst dann ist das
   Epic ehrlich „abgeschlossen".

## 5. Belege

- PRs: [#672](https://github.com/securesight-ai/AncientVoid/pull/672) (gemergt `243e9726`), [#677](https://github.com/securesight-ai/AncientVoid/pull/677) (`9eaaf181`), [#682](https://github.com/securesight-ai/AncientVoid/pull/682) (`cf0f7827`), [#683](https://github.com/securesight-ai/AncientVoid/pull/683), [#674](https://github.com/securesight-ai/AncientVoid/pull/674) (offen)
- CI-Läufe: 46818798539 (knip/Specs), 46809690656, 46862164579, 46860476933
- Akten: BUG-0339, BUG-0340, BUG-0341; Doku: [finish-gate.md](finish-gate.md), [ci-runbook.md](ci-runbook.md)

## 6. Nachtrag Abend (02.12.2026, 17:40–20:45 UTC)

**GitHub-Ausfall.** Von ~17:40 bis ~19:25 UTC meldete GitHub
„Incident with Webhooks and Actions" (Actions `major_outage`): PR-Opens,
Pushes und Label-Events kamen nicht an oder mit Minuten Verzug. Zwei
Wiederanläufe (18:29, 19:29) haben nur geprüft; Close/Reopen war danach der
zuverlässige Auslöser.

**Dritter und vierter Regress auf `main` — beide aus PRs mit grünem `verify`:**

| Ursache | Symptom | Fix |
|---|---|---|
| #687 (nur Doku): S82-Nachweis mit zwei Specs; `e2e-scope` startet bei Doku-Änderungen keine Shards, obwohl die Spec die Doku liest | `funktionsinventar.spec.ts` rot | [BUG-0343](../bugs/bug-0343-funktionsinventar-nachweis-liste-doku-pr-ohne-shards.md), [#692](https://github.com/securesight-ai/AncientVoid/pull/692): Liste erlaubt, `docs/funktionsinventar.md` löst Shards aus |
| #684 (Tagesmarke): `scroll-padding-top: 34px`, die BUG-0208-Spec misst gegen die rohe Kante | `live-streaming.spec.ts` rot | [BUG-0344](../bugs/bug-0344-live-streaming-misst-gegen-rohe-kante.md), [#694](https://github.com/securesight-ai/AncientVoid/pull/694): sichtbarer Rand |

Dazu ein Timing-Flake in `inferenz-pforte.test.ts` als fünfter Befund
([BUG-0342](../bugs/bug-0342-inferenz-pforte-test-flake-warteschlange.md),
[#689](https://github.com/securesight-ai/AncientVoid/pull/689): `waitFor`).
Am aktuellen `main` sind alle vier Specs lokal grün.

**Natives „Enable auto-merge" umgeht den Wächter.** Um 19:27 wurde auf
#692, #694 und #674 GitHub-Auto-Merge eingeschaltet. Der merged nach dem
*Required* Check allein: #692 (19:29) und #674 (19:32, `51c20618`) landeten
auf `main`, **bevor ihre E2E-Shards fertig waren** — bei #674 mit drei roten
Shards des vor-Merge-Stands (S82, BUG-0208, ein Flake; am aktuellen `main`
grün). [#686](https://github.com/securesight-ai/AncientVoid/pull/686) hatte
genau das schließen sollen; der Label-Workflow war zu dem Zeitpunkt noch nicht
live-fähig (siehe unten). Konsequenz: für den strengen Weg **nur das Label
`automerge`**, nicht „Enable auto-merge" — oder `e2e-pr` jetzt Required machen
(ADR-0134 sieht den 14.12. vor; der Vierzeiler in `ci.yml` macht `e2e-pr`
bei nicht betroffenen PRs grün statt übersprungen).

**Der Label-Workflow wurde echt geprüft — drei Fehler gefunden und behoben:**

| Befund im Live-Lauf | Fix |
|---|---|
| `gh pr view` meldet laufende Checks mit `conclusion: ""`; die Härtung aus #686 las das als „übersprungen" — der Wächter scheiterte an jedem laufenden `verify` | [#705](https://github.com/securesight-ai/AncientVoid/pull/705): `""` ist ausstehend |
| Der eigene Check `gate` ist während der Prüfung ausstehend — ohne Ausnahme käme der Wächter nie zu „alles grün" | #705: `--ignore gate` |
| `check_suite.completed` löste nach dem Ende der `ci`-Suite nichts aus | #705: `workflow_run` auf `ci` (wie `nightly-bugs`) |
| `tick` mit 18 Aufgaben: Subject über 100 Zeichen, `commit-msg` lehnte ab | [#704](https://github.com/securesight-ai/AncientVoid/pull/704): Anzahl im Titel, Liste im Body |
| `tick` scheiterte am `pre-push`-Hook (kein `node_modules` im Wegwerf-Worktree) | [#708](https://github.com/securesight-ai/AncientVoid/pull/708): Abhängigkeiten leihen, kein `--no-verify` |

**Erster vollständiger Durchlauf:** [#708](https://github.com/securesight-ai/AncientVoid/pull/708)
mit Label, ohne nativen Auto-Merge — `labeled`-Lauf: Wächter wartet grün
(`gate` pass); nach `ci`-Ende (`workflow_run`): Wächter sieht alles grün,
stellt Auto-Merge; **Merge 20:33:53 durch `app/github-actions`**.

**EPIC-P96.** #674 ist seit 19:32 auf `main` (Merge durch native Auto-Merge,
nicht durch den Dark-Lauf — der Hub-Pfad `loop.evidence` griff deshalb nicht).
Der Beleg ist mit `finish-gate tick` nachgeholt ([#709](https://github.com/securesight-ai/AncientVoid/pull/709)):
19 Aufgaben mit `Beleg: …/pull/674 @51c20618…`, offen und ehrlich:
T96.12, T96.14 (Laufzeit-Anbindung), T96.16 (K7), T96.17 (Metriken).

**V1 ist umgesetzt** (`ci-retarget.yml`, #686; erster Ansatz `edited` direkt in
`ci.yml` überschattete im Live-Test die Checks und ist ersetzt). **V2** (i18n-
Generator-Drift) und **V3–V6** bleiben offen; **V7 neu:** native Auto-Merge-
Knöpfe für das Repo abschalten oder `e2e-pr` Required ziehen.
