---
id: BUG-0396
slug: process-runner-kill-wartet-nicht
status: open
severity: S2
area: workers
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1314"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0396 — `ProcessRunner.kill()` wartet nicht und eskaliert nicht

## Gesehen

Ein Kind, das SIGTERM ignoriert, lebt nach `kill()` weiter; `kill()` löst nach
0 ms auf — ohne Exit abzuwarten, ohne SIGKILL-Eskalation, ohne Prozessgruppe.
Nach 3 s läuft die PID noch. Betroffen ist der Fallback-Runner ohne tmux; der
tmux-Weg hat die Eskalation (`orphans.ts` `terminateProcesses`: SIGTERM → Frist
→ SIGKILL).

## Erwartet

`kill()` beendet das Kind auch dann, wenn es SIGTERM ignoriert (SIGTERM → Frist
→ SIGKILL), und wartet auf den Exit.

## Repro

Wegwerf-Test gegen `packages/workers` (ProcessRunner):

1. Kind `node -e 'process.on("SIGTERM", () => process.stdout.write("ignored\n")); setInterval(() => {}, 1000)'` über den Runner starten.
2. `kill()` abwarten und die Zeit messen.
3. Nach 3 s Prozessliste prüfen.

**Ergebnis nach Schritt 2:** `kill()` resolved after 0 ms.
**Ergebnis nach Schritt 3:** PID lebt noch, stdout enthält `ignored`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Test, `packages/workers`) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Node-Test mit ProcessRunner |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
kill() resolved after 0 ms
pid <n> alive after 3s: true stdout: "ignored"
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/workers/test/process.test.ts` | grün; kein Fall „Kind ignoriert SIGTERM“ |

Ohne Fix rot müsste: `packages/workers/test/process.test.ts` — „kill() beendet
auch ein Kind, das SIGTERM ignoriert“.

**Nebenbefund** (in derselben Datei, eigener Zug bei der Reparatur): `exited()`
(`process.ts:59-63`) hängt, wenn der Exit bereits mit Signal feuerte (`exitCode === null`,
`signalCode` gesetzt).

## Eingrenzung

`packages/workers`, `packages/workers/src/process.ts:56-58` —
`kill: async (signal) => { proc.kill(signal ?? "SIGTERM"); }`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
