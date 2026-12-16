---
id: BUG-0382
slug: haswork-gemergter-worktree-als-arbeit
status: done
severity: S2
area: workspace
instance: dev
commit: "ad4464798"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1280"
epic: "EPIC-P14"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0382 — hasWork führt einen gemergten Worktree als „Arbeit"

## Gesehen

16.12.2026, live Hub. `hubctl worktrees list --db <dataDir>/hub.db` meldete
„8 worktrees, 4150.6 MiB; removable: 0". Zwei Session-Worktrees ohne
uncommittete Änderungen standen als `work — kept`, obwohl ihr HEAD in
`origin/main` enthalten war; einer stand exakt auf `origin/main`
(`git rev-list --count origin/main..HEAD` ergab 0). Nach
`git merge --ff-only origin/main` im Projekt-Checkout (der 312 Commits hinter
`origin/main` lag) zeigte derselbe Befehl beide als `clean`.

## Erwartet

Ein Worktree, dessen HEAD im Hauptbranch des Remotes enthalten ist und der
keine eigenen Änderungen hat, ist sauber (`hasWork` → `false`) — unabhängig
davon, wie weit der lokale Projekt-Checkout hinterliegt.

## Repro

**Gesehen** über hubctl am live Hub (Ausgabe oben). Deterministischer Weg
ohne Hub:

Voraussetzung: Repository mit Bare-`origin`, lokaler `main` hinter
`origin/main`, ein Worktree, dessen HEAD ein Vorfahre von `origin/main` ist.

1. `WorktreeManager.hasWork(<id>, <baseSha>, <projectRoot>)` für diesen
   Worktree aufrufen, `<projectRoot>` = zurückliegender Projekt-Checkout.
2. `git rev-list --count origin/main..<worktree HEAD>` im Worktree ausführen.

**Ergebnis nach Schritt 1:** `true`, erwartet `false`. Schritt 2 belegt, dass
der Worktree keine eigenen Commits hat.

**Häufigkeit:** immer, solange der Projekt-Checkout hinter dem Remote-Stand liegt

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | beliebig |
| Repro-Weg | hubctl |

## Logs

```text
$ hubctl worktrees list --db <dataDir>/hub.db
8 worktrees, 4150.6 MiB; removable: 0
  <id>  work — kept
  <id>  work — kept
$ git -C <worktree> rev-list --count origin/main..HEAD
0
# nach: git -C <projectRoot> merge --ff-only origin/main  (war 312 Commits hinter origin/main)
$ hubctl worktrees list --db <dataDir>/hub.db
  <id>  clean
  <id>  clean
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/workspace/worktree.test.ts` | `hasWork` mit remote-contained HEAD und zurückliegendem `projectPath` nicht abgedeckt |
| Unit | `npx vitest run apps/hub/test/features/workspace/worktree-hygiene.test.ts` | `scanWorktrees` für diesen Fall nicht abgedeckt |

| Unit | dieselben beiden Dateien | nach dem Fix grün (13 + 4 Fälle); ohne Fix rot: „sauberer Worktree … ist keine Arbeit“ und „bei altem Projekt-Checkout entfernbar“ |

## Eingrenzung

`apps/hub/src/features/workspace/infrastructure/worktree.ts:79–86` —
`hasWork` fragt `git -C <projectPath> merge-base --is-ancestor <HEAD> HEAD`
gegen den lokalen Projekt-Checkout. Seit EPIC-P67 (`chooseBase`, Zeile 173)
basieren Session-Worktrees aber auf `origin/<Hauptbranch>`; die beiden Seiten
divergieren, sobald der Checkout nicht mehr zieht. Betroffene Aufrufer:
`session-halt.ts:98`, `session-workplace.ts:95` (beide räumen nur ohne
`hasWork` auf) und `worktree-hygiene.ts:25,66`.

## Fix

`hasWork` fragt nach dem lokalen `merge-base` zusätzlich
`merge-base --is-ancestor <HEAD> refs/remotes/origin/<Hauptbranch>`. Der Branchname kommt aus
`mainBranchName` (aus `resolveMainBranch` herausgezogen, gleiche Definition wie `chooseBase`).
Kein Fetch; fehlendes Remote oder fehlende Ref bleibt beim bisherigen Verhalten. Die drei
Aufrufer und ihre Signaturen sind unverändert. Grenze: ein Einstellungs-Override
`defaultBranch` geht in `hasWork` nicht ein, da die Aufrufer keine Main-Sync-Einstellungen
halten; geprüft wird gegen `origin/HEAD`, sonst `main`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
