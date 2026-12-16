---
id: BUG-0385
slug: loeschen-laesst-worker-prozesse-am-leben
status: done
severity: S2
area: sessions
instance: dev
commit: "81b1246f2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1283"
epic: "EPIC-P29"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0385 — Session löschen lässt Worker-Prozesse am Leben

## Gesehen

16.12.2026, live Hub, zwei Befunde:

**(a)** Nach `DELETE /api/sessions/<id>` zweier archivierter Sessions liefen
deren Worker weiter (`claude`, `node`, `sh`; `opencode` ×3): cwd im bereits
gelöschten Worktree (`readlink /proc/<pid>/cwd` endet auf ` (deleted)`), env
`ANCIENTVOID_SESSION_ID=<id>`. Die tmux-Panes lagen auf einem nicht mehr
erreichbaren tmux-Server; `stop()` meldete `ok`.

**(b)** 610 Prozesse (RSS ≈ 3 GB) in 25 systemd-Scopes `tmux-spawn-<uuid>.scope`
gehörten zu seit Wochen gelöschten Sessions: Terminal-Sitzungen
(`script` ×255), `herdr` ×152, Shells ×103, Preview-Server. tmux 3.8 legt
jedes Pane in einen eigenen Scope; `kill-session` trifft nur den
Pane-Prozess.

## Erwartet

Nach dem Löschen läuft kein Prozess mit `ANCIENTVOID_SESSION_ID=<id>` mehr,
dessen cwd im Worktree der Session lag. Gemeinsam genutzte Daemons bleiben
(beobachtet: ein `omp daemon` wurde aus einer Session gestartet, cwd
`~/.omp/run/daemon`, bedient andere Sessions) — Kriterium ist „Marker + cwd im
Worktree", nicht „ganzer Scope". Nur Linux (`/proc`), sonst No-op.

## Repro

**Gesehen** über API am live Hub. Deterministischer Weg:

1. Session mit Worker starten (tmux), Worktree der Session notieren.
2. tmux-Server der Session unerreichbar machen (Pane antwortet nicht mehr).
3. `DELETE /api/sessions/<id>`.
4. Für alle Prozesse prüfen: `tr '\0' '\n' < /proc/<pid>/environ | grep ANCIENTVOID_SESSION_ID` und `readlink /proc/<pid>/cwd`.

**Ergebnis nach Schritt 4:** Prozesse mit der `id` und cwd `<worktree> (deleted)` laufen noch.

**Häufigkeit:** immer, wenn der Pane-Prozess beim Löschen nicht über die Bridge erreicht wird

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | claude, opencode |
| Repro-Weg | API |

## Logs

```text
DELETE /api/sessions/<id>   → 200 (stop() ok)
$ ps -eo pid,rss,args | grep -E 'claude|opencode' | wc -l   (nur diese Session)
6
$ readlink /proc/<pid>/cwd
<dataDir>/worktrees/<id> (deleted)
$ tr '\0' '\n' < /proc/<pid>/environ | grep ANCIENTVOID_SESSION_ID
ANCIENTVOID_SESSION_ID=<id>
$ systemctl --user list-units 'tmux-spawn-*.scope' --no-legend | wc -l
25   (610 Prozesse, RSS ≈ 3 GB, Sessions gelöscht)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/sessions/` (Löschen mit nicht erreichbarer Bridge) | kein Fall, der nach `DELETE` Prozesse mit Marker und cwd im Worktree zählt |
| Integration | `apps/hub/test/features/sessions/delete-session-processes.integration.test.ts` (Skip ohne `/proc`) | nach dem Fix: echte `sleep`-Kinder mit Marker und cwd im Worktree (Wurzel und Unterordner) sind nach `delete` beendet; Marker mit cwd außerhalb und ohne Marker im selben Ordner laufen weiter; ein Fehler beim Beenden scheitert das Löschen nicht und wird als `warn` sichtbar |

## Eingrenzung

`apps/hub/src/features/sessions/application/archive-session.ts:141` —
`deleteNow` beendet nur registrierte Workspace-Services (`stopAll`) und
entfernt den Worktree; Prozesse, die nicht als Service registriert sind und
deren Pane nicht mehr erreichbar ist, bleiben.

## Fix

`deleteNow` beendet nach dem Entfernen des Worktrees alle Prozesse mit
`ANCIENTVOID_SESSION_ID=<id>`, deren cwd (ohne ` (deleted)`) unter
`worktrees.pathFor(<id>)` liegt — exaktes Präfix, strikt nach PID (SIGTERM,
Karenz, SIGKILL). Die Aufnahme kommt aus `packages/workers`
(`terminateSessionWorktreeProcesses`, dieselben `/proc`-Leser wie die
Waisen-Entscheidung aus BUG-0387) und wird über den Port
`terminateSessionProcesses` gebunden (`sessionIoPorts`, Composition). Fehler
werden als `logger.warn` sichtbar und scheitern das Löschen nicht; ohne
Worktree oder ohne `/proc` passiert nichts. Stop/Archivieren bekommen
bewusst keinen Scope-Kill.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — behoben
