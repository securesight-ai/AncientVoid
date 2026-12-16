---
id: BUG-0386
slug: hubctl-worktrees-uebersieht-benannte-worktrees
status: open
severity: S3
area: hubctl
instance: dev
commit: "81b1246f2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1284"
epic: "EPIC-P14"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0386 — hubctl worktrees übersieht benannte Worktrees

## Gesehen

16.12.2026, live Hub. `hubctl worktrees list` meldete „8 worktrees …
removable: 0", während im selben Basisverzeichnis `<dataDir>/worktrees` 57
benannte Worktrees (keine Session-ID) lagen — alle gemergt und sauber
(18,8 GB).

## Erwartet

`hubctl worktrees list` zeigt auch benannte Worktrees (Branch, Zustand,
Größe, in Benutzung). `hubctl worktrees prune --apply` entfernt von ihnen nur
die sauberen ohne eigene Commits und ohne Prozess darin.

## Repro

**Gesehen** über hubctl am live Hub. Deterministischer Weg:

Voraussetzung: `<dataDir>/worktrees` enthält mindestens einen Ordner, der kein
Session-Worktree ist (`git worktree add <dataDir>/worktrees/<name> <branch>`).

1. `hubctl worktrees list --db <dataDir>/hub.db`
2. `ls <dataDir>/worktrees | wc -l`

**Ergebnis:** Schritt 1 zählt nur Session-Worktrees (8), Schritt 2 zeigt alle (65).

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | hubctl |

## Logs

```text
$ hubctl worktrees list --db <dataDir>/hub.db
8 worktrees, 4150.6 MiB; removable: 0
$ ls <dataDir>/worktrees | wc -l
65      (57 benannte Worktrees ohne Session-ID, 18,8 GB, gemergt und sauber)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/workspace/worktree-hygiene.test.ts` | `scanWorktrees` nur mit Session-Zeilen belegt |

## Eingrenzung

`apps/hub/src/features/workspace/infrastructure/worktree-hygiene.ts:14` —
`scanWorktrees` iteriert nur Session-Zeilen (`pathFor(row.id)`), Ordner ohne
Session-Zeile sieht es nicht. `WorktreeManager.reapOrphans`
(`worktree.ts:286`) hat in `apps/hub` keinen Aufrufer und entfernt ohne
`hasWork`-Prüfung.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
