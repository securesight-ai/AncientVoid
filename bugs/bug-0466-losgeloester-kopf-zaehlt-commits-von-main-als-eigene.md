---
id: BUG-0466
slug: losgeloester-kopf-zaehlt-commits-von-main-als-eigene
status: done
severity: S2
area: server
instance: dev
commit: "5f29871f55"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1760"
epic: "EPIC-P123"
created: 2026-12-25
reporter: "Prüfung des Etiketts an echten Sessions (EPIC-P123 T123.9), 25.12.2026"
---

# BUG-0466 — Ein losgelöster Kopf zählt die Commits von main als eigene: die Karte sagt „725 vor main“

## Gesehen

Eine Session mit losgelöstem Kopf, deren Arbeitsordner nur auf einen
älteren Stand von `main` zeigt, sagt in der Faktenzeile „725 vor main“.

## Erwartet

„0 vor main, 36 hinter main“ — die Commits gehören dem Hauptzweig, nicht der
Session.

## Repro

Am Prüfstand, mit dem Messweg des Hubs am echten Arbeitsordner. Der laufende
Hub liefert `stand` noch nicht (sein Stand ist älter als #1737); deshalb die
Messung offline mit dem Code von `main`, `WorkStateEngine.measure` so gebunden
wie `wireWorkStates`.

1. Session `bfb17829…` (omp), Basis `worktreeSha 63cf66d23` (20.12.2026). Das
   Reflog des Arbeitsordners endet mit
   `checkout: moving from docs/p115-abschluss to origin/main` auf `2ffc32269`.
2. `measure({ workdir, mainBranch: "main", sessionBase: "63cf66d23" })`.

**Ergebnis nach Schritt 2:** `ahead: 725, behind: null, base: "session-base"`.
Von Hand: `git rev-list --count origin/main..HEAD` ist 0,
`HEAD..origin/main` ist 36.

**Häufigkeit:** immer, wenn der Kopf einer Session nach dem Anlegen auf einen
anderen Stand des Hauptzweigs wechselt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Prüfstand, Messung offline am echten Ordner |
| Commit | `5f29871f55` (Stand von `main` vor der Korrektur) |
| Node-Version | 26.13.1 |
| Adapter | omp |
| Repro-Weg | Messweg des Hubs (der laufende Hub kennt `stand` noch nicht) |

## Logs

```text
WorkStateEngine.measure  → outcome=measured ahead=725 changed=1 behind=null base=session-base
git rev-list --count 63cf66d23..HEAD   → 725
git rev-list --count origin/main..HEAD → 0
git rev-list --count HEAD..origin/main → 36
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/workspace/work-state-engine.test.ts`, die drei Fälle mit „T123.9:“ | rot: drei von zwölf, unter anderem `ahead: 2` statt `0` und `base: "session-base"` statt `"main"` |

Der vorhandene Fall „ein losgelöster Kopf zählt eigene Commits gegen die Basis
der Session“ deckte nur einen Kopf mit eigenen Commits ab, nie einen, der nur
auf einen anderen Stand von `main` gewechselt hat.

## Eingrenzung

`apps/hub/src/features/workspace/application/work-state-engine.ts`, Zeilen
54–59 vor der Korrektur: Ein losgelöster Kopf nahm immer die
`sessionBase` als Bezug, auch wenn der Fern einen Hauptzweig kannte. Commits
des Hauptzweigs, die nach dem Anlegen der Session dazukamen, zählten so als
eigene.

## Behebung

Mit bekanntem Hauptzweig zählt auch ein losgelöster Kopf gegen ihn und nimmt
die Basis der Session aus der Zählung heraus; `behind` steht dort ebenfalls und zählt
bis zum Hauptzweig — die Basis geht nur von „vor“ ab, auch wenn der Kopf vor
ihr steht. Ohne Hauptzweig bleibt die Basis der Session der Bezug, ohne
beides ist die Zählung offen.
[ADR-0160](../docs/adr/0160-sitzungsstand-arbeitsstand-aus-git.md),
Ergänzung T123.9.

Am echten Arbeitsordner misst die Korrektur `ahead: 0, behind: 36,
base: "main"` — wie von Hand.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
- [x] `bugfix`: mit EPIC-P123 T123.9 behoben
