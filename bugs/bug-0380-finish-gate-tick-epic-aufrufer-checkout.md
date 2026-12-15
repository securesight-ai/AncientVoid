---
id: BUG-0380
slug: finish-gate-tick-epic-aufrufer-checkout
status: done
severity: S3
area: scripts
instance: dev
commit: "b4ad6bac1"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1225"
epic: "EPIC-P112"
created: 2026-12-14
reporter: "SiLenTTz (#1225)"
---

# BUG-0380 — `finish-gate tick` liest die Epic-Datei aus dem Checkout des Aufrufers und nimmt damit anderen Aufgaben ihren Beleg

## Gesehen

Beim Setzen der Belege für PR #1215 und #1221 (EPIC-P112, 14.12.2026) hätte
`scripts/finish-gate.mjs tick` die Aufgabe T112.102f von `[x]` auf `[ ]` zurückgesetzt,
weil der Checkout des Aufrufers hinter `main` lag. Der Defekt zeigt sich nicht im Aufruf,
sondern erst im Docs-PR: `check:epics` (K3) wird dort rot.

## Erwartet

`tick` arbeitet auf dem Stand von `origin/main`. Die Epic-Datei kommt aus dem Wegwerf-Worktree,
der Beleg-PR ändert genau die Zeilen der übergebenen Aufgaben — egal, auf welchem Stand der
Checkout des Aufrufers steht. Bereits gesetzte Belege bleiben unverändert.

## Repro

Voraussetzung: ein Checkout mit Abhängigkeiten, ein gemergter PR mit Epic-Aufgabe, und
`origin/main` mindestens einen Beleg-Commit vor dem Checkout.

1. `git log --oneline HEAD..origin/main -- epics/<epic>.md` zeigt einen Beleg, den der
   Checkout nicht hat (nicht ziehen).
2. `node scripts/finish-gate.mjs tick --pr <gemergte PR> --epic <Pn> --tasks <Tn.m>` ausführen.
3. Den Docs-PR gegen `origin/main` ansehen: `git diff origin/main origin/docs/beleg-…`.

**Ergebnis nach Schritt 3:** Neben dem neuen Beleg steht für jede Aufgabe, die erst auf
`origin/main` einen Beleg bekommen hat, wieder `- [ ]` — die Zeile stammt aus dem Checkout
des Aufrufers.

**Häufigkeit:** immer, sobald der Checkout des Aufrufers hinter `main` liegt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Entwickler-Checkout) |
| Commit | `6adc1f750` (origin/main, 14.12.2026) |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | CLI bzw. End-to-end-Test gegen Bare-Repo und gh-Attrappe |

## Logs

Aus dem Issue (#1225): „tick() liest `epics/<epic>.md` aus `root` (Arbeitsbaum des Aufrufers),
schreibt den Text aber in einen Worktree, der von `origin/main` ausgeht."

Im Test nachgebaut (Aufrufer hinter `origin/main`, das dort für T9.2 schon einen Beleg hat),
rot vor dem Fix:

```text
FAIL scripts/finish-gate.test.mjs > die Epic-Datei kommt aus dem Wegwerf-Worktree: steht der
     Aufrufer hinter main, bleiben gesetzte Belege
AssertionError: expected '…' to be '…'
+ **Abschluss-Wächter:** finish-gate      ← Stand des Aufrufers
  - [x] **T9.1** Erste Beleg: …/pull/7 @0123456789abcdef0123456789abcdef01234567
- - [x] **T9.2** Zweite Beleg: …/pull/6 @cccccccccccccccccccccccccccccccccccccccc
+ - [ ] **T9.2** Zweite
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix | Stand nach dem Fix |
|---|---|---|---|
| End-to-end (Bare-Repo, gh-Attrappe) | `npx vitest run scripts/finish-gate.test.mjs` | grün — `root` war in jedem Fall frisch von `origin/main` geklont, Aufrufer und `origin/main` lagen nie auseinander | „die Epic-Datei kommt aus dem Wegwerf-Worktree …“ war vor dem Fix rot (siehe Logs), mit `b4ad6bac1` grün |

Welcher Test **müsste** ohne Fix rot sein: `scripts/finish-gate.test.mjs`, Fall „die
Epic-Datei kommt aus dem Wegwerf-Worktree“ — `origin/main` bekommt nach dem Klon des Aufrufers
einen Beleg dazu; der Docs-PR muss ihn enthalten. Ist er.

## Eingrenzung

`scripts/finish-gate.mjs`, `tick()`: `epicFile(root, epic)` und `readFileSync(join(root, file))`
lasen aus dem Toplevel des Aufrufers. Der Commit entsteht aber im Wegwerf-Worktree, den
`git worktree add … origin/main` kurz danach anlegt — zwei Stände, ein Text.

## Fix

`tick` legt den Wegwerf-Worktree zunächst ohne Ast an (`--detach`), liest die Epic-Datei daraus —
also von `origin/main` — und benennt erst danach den Ast. Der erzeugte Text ist damit
`origin/main` plus genau der neue Beleg; eine unbekannte Aufgabe hinterlässt weder Worktree noch
Ast, wie zuvor. `check`, `merge` und `tickLines` sind unverändert.

Der Push-Defekt derselben Issue hat eine eigene, ältere Akte: BUG-0364.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue vorhanden: [#1225](https://github.com/securesight-ai/AncientVoid/issues/1225)
- [x] `bugfix` — Fix in PR, der Issue #1225 schließt
