---
id: BUG-0387
slug: hubctl-workers-uebersieht-waisen-ohne-tmux-session
status: done
severity: S3
area: workers
instance: dev
commit: "81b1246f2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1285"
epic: "EPIC-P17"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0387 — hubctl workers übersieht Waisen ohne tmux-Session

## Gesehen

16.12.2026, live Hub. `hubctl workers list` meldete „keine verwaisten
ancientvoid-Worker", während 596 Prozesse in 23 Scopes `tmux-spawn-*.scope`
zu gelöschten Sessions gehörten: env `ANCIENTVOID_SESSION_ID` auf eine nicht
mehr existierende Session, cwd in einem gelöschten Verzeichnis.

## Erwartet

`hubctl workers list` meldet diese Prozesse, `hubctl workers prune` beendet
genau sie. Alles ohne Marker, mit lebender Session oder mit cwd außerhalb des
Session-Worktrees (gemeinsame Daemons) bleibt.

## Repro

**Gesehen** über hubctl am live Hub. Deterministischer Weg:

1. Session mit Worker in tmux starten, Worktree der Session notieren.
2. Session löschen, ohne dass der Worker-Prozess endet (vgl. BUG-0385).
3. `hubctl workers list`
4. Prozesse mit `ANCIENTVOID_SESSION_ID=<id>` und cwd im gelöschten Worktree suchen (`/proc/<pid>/environ`, `readlink /proc/<pid>/cwd`).

**Ergebnis nach Schritt 3:** „keine verwaisten ancientvoid-Worker". Schritt 4 findet sie.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | claude, opencode |
| Repro-Weg | hubctl |

## Logs

```text
$ hubctl workers list
keine verwaisten ancientvoid-Worker
$ systemctl --user list-units 'tmux-spawn-*.scope' --no-legend | wc -l
23      (596 Prozesse, ANCIENTVOID_SESSION_ID → Session existiert nicht, cwd gelöscht)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run packages/workers/test/orphans.test.ts` | `findOrphanedWorkers` nur mit `list-sessions` belegt; kein Fall „Prozess mit Marker, keine tmux-Session" |
| Unit | `packages/workers/test/orphans.test.ts` — `session-processes (BUG-0387)`, `terminateProcesses` | nach dem Fix: Waise aus gelöschter Session mit gelöschtem cwd; bleibt bei Session noch da, ohne Marker, lebender tmux-Session, cwd außerhalb, ohne Hub; SIGTERM → Karenz → SIGKILL nur für Überlebende |

## Eingrenzung

`packages/workers/src/orphans.ts:138` — `findOrphanedWorkers` wertet nur
`list-sessions` der tmux-Server aus (Zeile 83); Prozesse, deren tmux-Server
weg ist, kennt es nicht.

## Fix

`packages/workers/src/session-processes.ts` nimmt `/proc` auf (injizierbare
Leser: PID, comm, cwd per readlink inkl. Suffix ` (deleted)`, cgroup-Unit,
env-Marker) und entscheidet rein in `decideSessionOrphans`: Waise genau dann,
wenn der Marker `ANCIENTVOID_SESSION_ID=<id>` gesetzt ist, auf keinem
bekannten tmux-Server `@ancientvoid_session=<id>` lebt und der cwd (ohne
`(deleted)`) unter `<root>/worktrees/<id>` eines lebenden Hubs liegt, in dem
`<root>/sessions/<id>` fehlt. Kein Hub bekannt oder cwd außerhalb (gemeinsame
Daemons) → bleibt. `findOrphanedWorkers`/`pruneOrphanedWorkers` liefern die
Treffer als `killProcesses` und beenden sie per PID (SIGTERM, Karenz,
SIGKILL); `hubctl workers list|prune` geben sie aus.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — behoben
