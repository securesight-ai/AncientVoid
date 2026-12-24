---
id: BUG-0460
slug: aenderungen-lesen-jeden-commit-nacheinander
status: done
severity: S2
area: server
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1724"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0460 — Der Reiter „Änderungen“ liest bei jedem Öffnen alle Commits nacheinander neu

## Gesehen

Bei Sessions mit vielen Commits dauert der Reiter viele Sekunden, auch beim zweiten Öffnen.

## Erwartet

Commits werden parallel gelesen und gemerkt, weil sich ein Commit nie ändert.

## Repro

1. Session mit rund 200 Commits öffnen.
2. Reiter „Änderungen“ öffnen, schließen, wieder öffnen.

**Ergebnis:** jedes Öffnen startet rund 600 git-Aufrufe nacheinander.

**Häufigkeit:** immer

## Logs

```text
Hub-Log, 24 h, 23.12.2026: Diff bis 35 s
Isoliert, 199 Commits:     etwa 4000 ms, danach 1844 ms, Folgeabruf 65 ms
```

## Tests

`apps/hub/test/features/sessions/git-diff.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/hub/src/features/sessions/infrastructure/session-diff.ts`

## Behebung

Neue `commit-diffs.ts`: höchstens sechs Commits gleichzeitig, Merkspeicher bis 32 Mio. Zeichen. Fehlergebnisse werden nicht gemerkt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
