---
id: BUG-0516
slug: akten-und-adr-nummern-kollidieren-zwischen-zweigen
status: open
severity: S3
area: scripts
instance: dev
commit: "1203cf1f8"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2144"
epic: "EPIC-P103"
created: 2026-12-29
reporter: "Claude (Retro EPIC-P103)"
---

# BUG-0516 — Akten- und ADR-Nummern kollidieren zwischen parallelen Zweigen

## Gesehen

`python sim/sim_index.py --new` und `--adr` vergeben die nächste Nummer nur aus dem eigenen
Arbeitsbaum. An einem Tag musste der Swarm-Zweig dreimal umnummerieren: P0043, dann P0044/P0045
und ADR-0179 (nach dem Abgleich mit main doppelt), dann P0050/P0051 und ADR-0181 (vom offenen
PR #2008 belegt). Auf main liegen schon zwei Akten P0043.

## Erwartet

Vor der Vergabe warnt das Werkzeug, wenn main oder ein offener PR dieselbe Nummer trägt, oder es
schlägt eine freie Nummer vor.

## Repro

1. Zwei Arbeitsbäume vom selben main-Stand.
2. In beiden `python sim/sim_index.py --new "…" --area pwa`.
3. Beide Zweige mergen.

**Ergebnis nach Schritt 3:** zwei Akten mit derselben Nummer, `sim/INDEX.md` führt beide.

**Häufigkeit:** immer, wenn parallel gearbeitet wird

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `1203cf1f8` |
| Repro-Weg | Skript |

## Logs

```text
sim/P0043-epics-ordner-mit-137-dateien.md
sim/P0043-netz-tab-fehler-sind-nur.md
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | Test für `sim/sim_index.py` (Nummernwahl gegen `origin/main` und offene PRs) | nicht vorhanden |

## Eingrenzung

`sim/sim_index.py`, Nummernwahl für `--new` und `--adr`. Der Abgleich mit offenen PRs braucht
`gh`; ohne Netz muss er still auf den lokalen Stand zurückfallen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
