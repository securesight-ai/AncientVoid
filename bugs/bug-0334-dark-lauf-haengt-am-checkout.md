---
id: BUG-0334
slug: dark-lauf-haengt-am-checkout
status: done
severity: S2
area: loops
instance: live
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/659"
epic: EPIC-P91
created: 2026-12-01
reporter: "Nutzer (PWA, Meldung 01.12.2026); Ursache Agent"
---

# BUG-0334 — Dark-Lauf blockiert am Zustand des Projekt-Checkouts, statt selbst sauber zu ziehen

## Gesehen

Ein Dark-Lauf (`ralph-hub`, Betriebsart `dark`, Agent `cursor`) aus dem Start-Formular endet
sofort am Gate `verify`: „Arbeitsbaum nicht sauber — ein Dark-Lauf übernimmt keine fremden
Änderungen“. Kein Agenten-Zug. Der Nutzer: „Wenn ein Loop startet, muss zuerst alles sauber
gezogen werden, vom System selbst ohne User, so dass der Loop sauber starten und durchlaufen
kann.“

## Erwartet

Der Lauf holt sich seinen Stand selbst — frisch von `origin/<Basis>` — und hängt nicht davon
ab, ob der gewählte Checkout untracked Dateien, geänderte Dateien oder einen anderen Zweig hat.

## Repro

Voraussetzung: ein Projekt-Checkout, in dem `git status --porcelain` nicht leer ist. Im
gemeldeten Fall der Checkout, von dem der Hub selbst läuft, mit einem verlinkten Git-Worktree
darin (`?? av-p92-snapshots/`) — dort ist das dauerhaft so.

1. „Neue Session“, Loop `ralph-hub`, Betriebsart `dark` (bestätigen), Ziel und Agent wählen.
2. „Starten“.

**Ergebnis nach Schritt 2:** `loop.hold` „Gate verify: Arbeitsbaum nicht sauber — ein Dark-Lauf
übernimmt keine fremden Änderungen“, kein Agenten-Zug; im Laufverzeichnis (`dark/<runId>/cmd.out`)
steht die Ausgabe von `git status --porcelain`: `?? av-p92-snapshots/`.

**Häufigkeit:** immer, wenn der gewählte Checkout nicht sauber ist.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), PWA im Browser |
| Commit | `8754a5d0` |
| Node-Version | 26.x |
| Adapter | `loop:ralph-hub` (Betriebsart `dark`) |
| Repro-Weg | PWA (Nutzermeldung, Laufverzeichnis) · Unit-Test mit echter Git-Welt (Agent) |

## Logs

Laufverzeichnis des Dark-Laufs, Ausgabe des letzten Befehls vor dem Haltegrund:

```text
?? av-p92-snapshots/
```

PWA: „Loop · ralph-hub · dark · wartet auf dich — Der Loop wartet auf eine Person: Gate verify:
Arbeitsbaum nicht sauber — ein Dark-Lauf übernimmt keine fremden Änderungen“.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run packages/loops/ralph-hub/test/ralph-hub.dark.test.ts` | „rot: Arbeitsbaum beim Start nicht sauber — kein einziger Agenten-Zug“ verlangte genau das Fehlverhalten |
| E2E | `npx playwright test e2e/specs/ralph-hub.spec.ts` | grün — die Testwelt hat einen sauberen Checkout |
| Contract (`adapter-testkit`) | — | nicht betroffen |

## Eingrenzung

`packages/loops/ralph-hub/src/dark.ts`, `prepare()`: Sauber-Check auf den Projekt-Checkout
vor dem ersten Zug, Zweig per `checkout -b` im Projekt-Checkout, am Ende Zurückstellen des
ursprünglichen Zweigs. `packages/loops/ralph-hub/src/index.ts`, `seedState()`: las die
Epic-Datei aus dem Checkout statt von der Basis.

## Nachtrag

Umnummeriert von BUG-0332 auf BUG-0334 (01.12.2026): Auf `main` wurde die 0332 zwischenzeitlich
für einen Terminal-Fix vergeben; der Fix-Commit dieses PR trägt noch die alte Nummer in seiner
Zusammenfassung — gemeint ist diese Akte.

## Abschluss

Fixed über PR #660 (Merge-Commit `13922467`, Zusammenfassung noch mit der alten Nummer
BUG-0332 — siehe Nachtrag); GitHub-Issue #659 schloss mit dem Merge. Re-Verify: der
Unit-Test aus dem Test-Ring oben ist im PR-Gate grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — ADR-0141, PR folgt
