---
id: BUG-0388
slug: projektauswahl-worktrees-ohne-kennzeichnung
status: done
severity: S3
area: workspace
instance: dev
commit: "81b1246f2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1286"
epic: "EPIC-P1.5"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0388 — Projektauswahl zeigt Worktrees ohne Kennzeichnung

## Gesehen

16.12.2026, PWA „Neue Session": 73 Einträge aus einem `projectRoots`-Ordner,
davon 36 Varianten aus vier Familien (Echoes 14: Haupt-Checkout plus 13
Worktrees; AncientVoid 6; blinker 8; Moorhuhn-Harness 8). Worktrees erscheinen
wie eigenständige Projekte, die Branch-Angabe fehlt.

## Erwartet

Worktrees tragen Branch und `isWorktree` sowie den Bezug zum Hauptprojekt;
die Projektauswahl zeigt sie als Varianten unter ihrem Hauptprojekt.
Ausschlussmuster `projectIgnore` in der Konfiguration blenden Einträge aus.

## Repro

**Gesehen** in der PWA. Deterministischer Weg:

Voraussetzung: Ordner mit einem Repository, als `projectRoots`-Eintrag.

1. `git -C <ordner>/repo worktree add <ordner>/variante`
2. `GET /api/projects`

**Ergebnis nach Schritt 2:** zwei gleichrangige Einträge, `variante` ohne
`branch`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | PWA |

## Logs

```text
$ curl -s $ANCIENTVOID_HUB/api/projects | jq '.projects[] | {name, branch, isGit}'
{"name":"repo","branch":"main","isGit":true}
{"name":"variante","branch":null,"isGit":true}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/workspace/projects.test.ts` | vor dem Fix: kein Fall für einen Ordner, der Worktree ist; der neue Fall rot (`isWorktree` fehlt, Branch `null`) |
| Route | `npx vitest run apps/hub/test/server-discovery.test.ts` | vor dem Fix: `GET /api/projects` kennt kein `projectIgnore` |
| PWA | `npx vitest run apps/pwa/test/features/new-session/project-groups.test.ts` | vor dem Fix: Modul fehlt |
| E2E | `npx playwright test e2e/specs/projektauswahl-worktrees.spec.ts --project=mobile --repeat-each=3` | vor dem Fix: keine Gruppe unter dem Hauptprojekt |
Nach dem Fix: alle vier grün. |

## Eingrenzung

`apps/hub/src/features/workspace/infrastructure/projects.ts:43` —
`readBranch` liest `<pfad>/.git/HEAD`; bei Worktrees ist `.git` eine Datei
mit `gitdir:`-Zeiger, daher `null`. `discoverProjects` (Zeile 53–73) hat kein
Merkmal „Worktree", keinen Bezug zum Haupt-Checkout und keinen Ausschluss per
Konfiguration (`projectIgnore` existiert nicht).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im Branch `fix/bug-0388-projektauswahl-worktree-varianten`

## Nachweis

16.12.2026. Hub: `discoverProjects` folgt der `gitdir:`-Zeile der `.git`-Datei
ohne Prozessstart, liest dort `HEAD` und liefert `isWorktree` sowie
`worktreeOf` (Pfad des Haupt-Checkouts, nur wenn der ebenfalls entdeckt ist).
Config: additives `projectIgnore` (Ordnernamen, exakt oder `präfix*`; Pfade
scheitern im Schema), durchgereicht bis `GET /api/projects`. PWA: Worktrees
mit Hauptprojekt stehen nativ per `optgroup` unter ihrem Haupt-Checkout
(Optionstexte `name (branch)` bzw. `haupt · variante (branch) — Worktree`, selbsterklärend
auch dort, wo ein Handy das optgroup-Label nicht zeigt), Worktrees ohne
Hauptprojekt in der Liste bleiben oben als eigene Option `name (branch) — Worktree`. Doku:
`docs/configuration.md`, `docs/funktionsinventar.md` G45, `docs/testing-e2e.md`.
