---
id: BUG-0412
slug: stapel-pr-geschlossen-beim-loeschen-der-basis
status: done
severity: S3
area: ci
instance: ci
commit: "d6fc50911"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1371"
epic: ""
created: 2026-12-17
reporter: "PR-Pflege P105-Stapel (Agent)"
---

# BUG-0412 — Wächter-Merge schließt gestapelte PRs, statt sie umzuhängen

## Gesehen

Der Wächter merged den untersten PR eines Stapels mit `--delete-branch`. Der darüber liegende PR wird
dabei **geschlossen** — nicht auf `main` umgehängt. Seine Basis zeigt weiter auf den gelöschten Zweig.
`gh pr reopen` scheitert („Could not open the pull request"), solange die Basis nicht existiert;
`gh pr edit --base` scheitert an geschlossenem PR.

## Erwartet

Der gestapelte PR bleibt offen und zielt nach dem Merge seiner Basis auf `main` — so sieht es der
Kopf von `.github/workflows/ci-retarget.yml` vor („ein PR, dessen Basis … gemerged wurde, zeigt danach
auf main"), und so verlangt es der Skill `git-workflow` für die kurze Epic-Kette.

## Repro

Stapel `main` ← A ← B. Label `automerge` auf A.

1. A wird grün; der Wächter (`automerge.yml` → `finish-gate merge`) merged A und löscht den Zweig.
2. `gh pr view B --json state,baseRefName,labels`.

**Ergebnis nach Schritt 2:** `state=CLOSED`, `baseRefName=<Zweig von A>`.

**Häufigkeit:** zweimal gemessen, am Mechanismus gelegen (Löschen der Basis über die API des Wächters):
PR #1360 nach dem Merge von #1359 (17.12.2026, gegen 02:06Z) und PR #1361 nach dem Merge von #1360
(17.12.2026, 02:23:53Z). Ob der Knopf „Delete branch“ der Merge-Seite abhängige PRs umhängt, wurde hier
nicht gemessen.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub (Wächter-Merge über `GITHUB_TOKEN` des Laufs) |
| Commit | `d6fc50911` (main, Merge von #1359) |
| Node-Version | — |
| Adapter | — |
| Repro-Weg | GitHub-Oberfläche/CLI |

## Logs

```text
gh pr view 1360 …  →  state=CLOSED base=feat/p105-slices-aufgaben mergeable=CONFLICTING status=DIRTY labels=gh pr edit 1360 --base main   →  GraphQL: Cannot change the base branch of a closed pull request. (updatePullRequest)
gh pr reopen 1360             →  GraphQL: Could not open the pull request. (reopenPullRequest)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Workflow | kein Test; `scripts/finish-gate.mjs merge` kennt abhängige PRs nicht | nicht vorhanden |

## Eingrenzung

`scripts/finish-gate.mjs` (`merge`: `gh pr merge --auto --merge --delete-branch`) und
`.github/workflows/automerge.yml`: vor dem Löschen des Zweigs werden offene PRs mit dieser Basis nicht
umgehängt. `docs/finish-gate.md` beschreibt den Fall nicht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen — Fix liegt in `scripts/`/`.github/**` und damit im Kreuzfreigabe-Bereich

## Workaround (bis zum Fix), so wurde #1360 gerettet

1. Basis-Zweig auf dem gemergten Stand kurz wieder anlegen (`git push origin <Merge-SHA>:refs/heads/<Basis>`).
2. `gh pr reopen <PR>`, dann `gh pr edit <PR> --base main`.
3. Basis-Zweig wieder löschen, Label `automerge` neu setzen.
4. `main` in den Zweig mergen und pushen — sonst bleibt der PR an BUG-0411 hängen.

## Behoben

`finish-gate merge` löscht den Zweig nur noch (`--delete-branch`), wenn kein offener PR auf ihn zielt; sonst — und wenn das nicht feststellbar ist — bleibt er stehen (`mergeArgs`). Der gestapelte PR bleibt so offen und lässt sich auf `main` umhängen. Test: `finish-gate.test.mjs`. Offen bleibt BUG-0411: nach dem Umhängen tragen die Checks des Retarget-Laufs den Vorsatz `retarget / `.
