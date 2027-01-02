---
id: BUG-0530
slug: eval-uebernimmt-globalen-git-hook
status: done
severity: S2
area: scripts
instance: dev
commit: "1c79a3c83"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2150"
epic: "EPIC-P84"
created: 2027-01-02
reporter: "Agent (GLM-5.4, OpenCode), Verdrahtungs-Durchstich vor dem Nachtlauf"
---

# BUG-0530 — Der Eval-Runner übernimmt globale Git-Hooks in seine Wegwerf-Repos

## Gesehen

Jeder Messlauf scheitert am ersten Commit der Arbeitskopie: `git … commit -q --allow-empty -m start`
endet mit Exit 1, ohne Ausgabe. Die Serie erfasst keinen einzigen Lauf.

## Erwartet

Die Arbeitskopie ist ein eigenes, sauberes Repo, unabhängig von der Git-Konfiguration des Benutzers — so will es
`scripts/eval/workspace.mjs` selbst („Sonst gilt dem Hub ein umgebendes Repo als Projekt").

## Repro

1. Globaler Pre-Commit-Hook in `~/.config/git/config` (hier: `hook.geheimnisse.command = gitleaks git --staged …`, seit 27.12.2026).
2. `node scripts/messlauf-eval.mjs run --protocol … --scratch … --series …` mit einem beliebigen Protokoll.

**Ergebnis nach Schritt 2:** `Error: … Command failed: git -c user.name=bench … commit -q --allow-empty -m start`,
`stderr: ''`. Im leeren Repo gibt `gitleaks git --staged --redact --no-banner --log-level error` selbst Exit 1.
Mit `GIT_CONFIG_GLOBAL=/dev/null` geht derselbe Commit durch. `core.hooksPath=/dev/null` hilft nicht: Hooks aus
der Konfiguration (`hook.<name>.command`) bleiben aktiv.

**Häufigkeit:** immer, seit der Hook existiert. Der Verdrahtungs-Durchstich vom 2.1.2027 (1 Aufgabe × 2, zwei
Harnesses) erfasste 0 von 4 Läufen.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Prüfstand-Hub `127.0.0.1:17384`) |
| Commit | `1c79a3c83` |
| Node-Version | 26.15.1 |
| Adapter | pi, opencode (betrifft jeden: der Fehler kommt vor dem Start der Session) |
| Repro-Weg | Runner (`scripts/eval/workspace.mjs`) |

## Logs

```text
Error: P84 probe-kette-2027-01-02/opencode-halogen-plain/notizen-route/1 at …/notizen-route-IoSo4T:
  Command failed: git -c user.name=bench -c user.email=bench@invalid -c commit.gpgsign=false commit -q --allow-empty -m start
  code: 1, stdout: '', stderr: ''
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/eval/workspace.test.mjs` „ein Pre-Commit-Hook aus der globalen Git-Konfiguration hält den Startcommit nicht auf" | rot (setzt `GIT_CONFIG_GLOBAL` auf eine Konfiguration mit `hook.blocker.command = /bin/false`) |
| Scripte | `npx vitest run scripts/eval` | 72 bestanden mit Fix |

## Eingrenzung

`scripts/eval/workspace.mjs:37` (jetzt `snapshotWorkspace`): Die Git-Aufrufe der Arbeitskopie erben die Umgebung
des Runners samt globaler Konfiguration. Fix: `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1` für diese
Aufrufe. Die lesenden Aufrufe im Quell-Repo (`ls-tree`, `show`, `archive`) bleiben unverändert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix im selben PR)
