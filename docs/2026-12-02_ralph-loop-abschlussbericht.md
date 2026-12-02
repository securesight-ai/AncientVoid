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
