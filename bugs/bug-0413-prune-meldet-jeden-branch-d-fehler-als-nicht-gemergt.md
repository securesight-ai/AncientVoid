---
id: BUG-0413
slug: prune-meldet-jeden-branch-d-fehler-als-nicht-gemergt
status: done
severity: S4
area: server
instance: dev
commit: "31172f3ab"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1373"
epic: ""
created: 2026-12-17
reporter: "PR-Pflege #1372 (Agent)"
---

# BUG-0413 — `prune --apply` meldet jeden Fehler von `git branch -d` als „nicht in HEAD gemergt"

## Gesehen

`hubctl worktrees prune --apply` löscht einen benannten Worktree und danach seinen Zweig mit
`git branch -d`. Scheitert der Befehl — aus welchem Grund auch immer —, gilt der Zweig als
„nicht in HEAD gemergt" und bleibt: `removeNamed` gibt bei jedem Fehler `false` zurück, die
Fehlerzeile von git geht verloren. Ein Flake am Runner ist danach nicht mehr zuzuordnen.

## Erwartet

Nur die Ablehnung „nicht gemergt" heißt „Branch bleibt". Jeder andere Fehler (gesperrte Referenz,
abgebrochener Prozess, unbekannter Zweig) steht mit seiner Meldung unter den Fehlern (`wt_error`).

## Repro

Code-Befund, deterministisch:

1. Repository mit Zweig `feat/y` (kein Worktree), Sperre anlegen: `touch .git/refs/heads/feat/y.lock`.
2. `git branch -d feat/y`.

**Ergebnis nach Schritt 2:** `error: could not delete reference refs/heads/feat/y: cannot lock ref …
Another git process seems to be running in this repository, or the lock file may be stale`, Exit 1.
`removeNamed` (`apps/hub/src/features/workspace/infrastructure/worktree.ts:277`) macht daraus `false`;
`worktree-hygiene.ts:142` schiebt den Pfad in `branchKept`; `apps/hubctl/src/worktrees.ts:150` druckt
„Worktree weg, Branch bleibt (nicht in HEAD gemergt)".

**Beobachtet ohne Beleg der Ursache:** CI-Lauf 49964815736 (PR #1372, 17.12.2026 03:06Z),
`apps/hubctl/test/worktrees.test.ts` „BUG-0386: … prune --apply entfernt nur saubere, gemergte,
ungenutzte": nach `prune --apply` bestand `feat/rebased` weiter (Worktree entfernt, `feat/merged`
gelöscht). Lokal 3 × grün. Ob am Runner eine Sperre, ein anderer git-Prozess oder etwas Drittes
dazwischenkam, ist **nicht ermittelbar** — die Meldung wurde verschluckt. **Häufigkeit:** einmalig
beobachtet.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Repository) für den Repro; GitHub-gehosteter Runner für die Beobachtung |
| Commit | `31172f3ab` |
| Node-Version | 26 |
| Adapter | — |
| Repro-Weg | `git` / Code-Lesung |

## Logs

```text
error: could not delete reference refs/heads/feat/y: cannot lock ref 'refs/heads/feat/y': Unable to create '…/.git/refs/heads/feat/y.lock': File exists.
Another git process seems to be running in this repository, or the lock file may be stale
```

```text
apps/hubctl/test/worktrees.test.ts > … > BUG-0386: …
AssertionError: expected '+ feat/busy\n+ feat/dirty\n+ feat/loc…' not to match /feat\/(merged|rebased)$/m
  163 |       const branches = (await git("git", ["-C", repo, "branch", "--list", "feat/*"])).stdout;
  164 |       expect(branches).not.toMatch(/feat\/(merged|rebased)$/m);
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | kein Test für „`git branch -d` scheitert aus anderem Grund": vorschlagen `apps/hub/test/features/workspace/` neben dem Test von `pruneWorktrees` | nicht vorhanden |
| CLI | `apps/hubctl/test/worktrees.test.ts` „BUG-0386" | am Runner einmal rot, Ursache wegen des Befunds nicht lesbar |

## Eingrenzung

`apps/hub/src/features/workspace/infrastructure/worktree.ts:277` —
`execFileAsync("git", […, "branch", "-d", branch]).then(() => true).catch(() => false)`;
Aufrufer `worktree-hygiene.ts:142`; Ausgabe `apps/hubctl/src/worktrees.ts:150`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Lösungsskizze

Das Ergebnis von `git branch -d` dreiteilen: gelöscht; abgelehnt, weil nicht gemergt (Meldung enthält
„not fully merged" / „not merged") → `branchKept`; alles andere mit `stderr`/`exitCode` nach
`failed`. Der bestehende Fall „BUG-0386" gewinnt dadurch im Fehlerfall die git-Meldung.

## Behoben

`WorktreeManager.removeNamed` gibt nur bei „not fully merged“ `false` zurück; jeder andere Fehler wirft `BranchDeleteError` mit der ersten git-Fehlzeile. `pruneWorktrees` führt den Worktree dann als entfernt und den Fehler unter `failed` (`wt_error`). Test: `worktree-hygiene.test.ts` (gesperrte Referenz).
