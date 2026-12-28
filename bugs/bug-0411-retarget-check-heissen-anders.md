---
id: BUG-0411
slug: retarget-check-heissen-anders
status: in-progress
severity: S3
area: ci
instance: ci
commit: "d6fc50911"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1370"
epic: ""
created: 2026-12-17
reporter: "PR-Pflege P105-Stapel (Agent)"
---

# BUG-0411 — Retarget-Lauf meldet `retarget / verify`; Ruleset und Wächter erwarten `verify`

## Gesehen

Ein gestapelter PR, dessen Basis nach dem Merge auf `main` umgehängt wurde, bekommt vom
`ci-retarget`-Lauf Checks namens `retarget / verify`, `retarget / e2e-scope`, `retarget / e2e-pr-shards`,
`retarget / e2e-pr`. Das Ruleset `main-gate` verlangt die Kontexte `verify` und `e2e-pr`, der
Wächter (`finish-gate`) den Check `verify` — keinen von beiden gibt es in diesem Rollup. Der PR bleibt
damit `BLOCKED`, egal wie der Retarget-Lauf ausgeht, und `automerge` meldet „verify fehlt im Check-Rollup".

## Erwartet

Nach dem Umhängen auf `main` trägt der PR die gleichen Check-Namen wie jeder andere PR (`verify`,
`e2e-pr`); Wächter und Ruleset sehen sie. So steht es auch in `docs/ci-gate-inventar.md` (Zeile „Retarget
gestapelter PRs“: „dieselben Jobs, Check-Namen und Concurrency-Gruppe“) und im Kopf von
`.github/workflows/ci-retarget.yml`.

## Repro

Gestapelter PR B mit Basis A; A wird nach `main` gemerged, B wird auf `main` umgehängt (`gh pr edit B --base main`).

1. `gh pr view B --json statusCheckRollup` nach Ende des `ci-retarget`-Laufs.
2. `gh pr view B --json mergeStateStatus`.
3. Label `automerge` setzen → Lauf von `automerge.yml` ansehen.

**Ergebnis nach Schritt 1:** Rollup enthält `retarget / verify` (SUCCESS), `retarget / e2e-scope`,
`retarget / e2e-pr` — kein `verify`. **Nach Schritt 2:** `BLOCKED`. **Nach Schritt 3:**
`finish-gate: … NICHT fertig … - verify: verify fehlt im Check-Rollup`.

**Häufigkeit:** am Mechanismus gelegen (Jobname vor jedem Check), einmal gemessen — an PR #1360 am
17.12.2026, Wächter-Lauf von 02:11:58Z.

Ursache (gemessen, nicht vermutet): `ci-retarget.yml` ruft `ci.yml` als reusable Workflow auf
(`jobs.retarget.uses: ./.github/workflows/ci.yml`). Die Check-Namen dieses Laufs tragen durchgehend den
Vorsatz `retarget / ` — der Kommentar „dieselben Check-Namen" stimmt für diese Form nicht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub Actions, gehosteter Runner |
| Commit | `d6fc50911` (main), PR-Kopf `9207592c2` |
| Node-Version | 24 (CI) |
| Adapter | — |
| Repro-Weg | CI-Lauf |

## Logs

```text
finish-gate: PR #1360 ist NICHT fertig (Head 9207592c):
  - verify: verify fehlt im Check-Rollup
  - retarget / verify: läuft noch (pending)
##[error]Process completed with exit code 1.
```

```text
gh api repos/securesight-ai/AncientVoid/rules/branches/main
{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"verify","integration_id":15368},{"context":"e2e-pr","integration_id":15368}], …},"ruleset_id":27388918}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Workflow | kein Test; `scripts/finish-gate.test.mjs` kennt den Fall „Check heißt `<job> / verify`" nicht | nicht vorhanden |

## Eingrenzung

`.github/workflows/ci-retarget.yml:16–17` (reusable Call) und `docs/ci-gate-inventar.md:52` (falsche
Aussage). `scripts/finish-gate.mjs:28` (`REQUIRED_CHECK = "verify"`) ist nur die zweite Hälfte des
Befunds: selbst ein nachgebender Wächter öffnet das Ruleset nicht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen — Fix liegt in `.github/**` und damit im Kreuzfreigabe-Bereich

## Workaround (bis zum Fix)

`main` in den umgehängten Zweig mergen und pushen: der reguläre `synchronize`-Lauf von `ci.yml` meldet
`verify` und `e2e-pr` unter den erwarteten Namen. So wurde #1360 gemerged.

## Lösungskandidaten (zur Auswahl der Kreuzfreigabe)

1. **Spiegeln:** ein Abschluss-Job in `ci-retarget.yml`, der nach dem reusable Call Check-Runs mit den
   Namen `verify` und `e2e-pr` und dem Ergebnis von `retarget / verify` bzw. `retarget / e2e-pr` anlegt.
2. **Regulären Lauf auslösen:** der Retarget-Workflow zieht die neue Basis in den PR-Zweig
   (`gh pr update-branch`), wodurch `synchronize` feuert und `ci.yml` unter eigenen Namen läuft —
   entspricht dem heutigen manuellen Weg, kostet je Stapelglied einen Merge-Commit.
3. `docs/ci-gate-inventar.md` und den Workflow-Kommentar auf den gemessenen Stand bringen, solange
   keiner der Wege umgesetzt ist.

## Stand 28.12.2026

[#1940](https://github.com/securesight-ai/AncientVoid/pull/1940) spiegelt `verify` und `e2e-pr` nach einem Retarget
unter den Namen, die Ruleset und Wächter erwarten. Probe am offenen PR: vorher `BLOCKED`, mit gespiegeltem `verify`
`CLEAN`. Der PR ändert `.github/**` und wartet auf die Kreuzfreigabe; er trägt absichtlich kein `automerge`.
