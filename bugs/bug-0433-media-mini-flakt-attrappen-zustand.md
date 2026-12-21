---
id: BUG-0433
slug: media-mini-flakt-attrappen-zustand
status: done
severity: S4
area: e2e
instance: dev
commit: "558cd53ed"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1570"
epic: ""
created: 2026-12-21
reporter: "Fix BUG-0429 (Agent), beim Prüfen der Player-E2E-Specs"
---

# BUG-0433 — `media-mini.spec.ts` flakt: die Spec schreibt und liest den Attrappen-Zustand neben dem Hub

## Gesehen

`e2e/specs/media-mini.spec.ts` fällt im Desktop-Projekt bei 915×412 in etwa
einem von 81 Läufen, in zwei Bildern:

1. `spielt()` bricht beim Lesen von `cliamp-state.json` ab:
   `SyntaxError: Unexpected end of JSON input` (Zeile 119).
2. Der Mini-Titel bleibt 10 s lang beim alten Wert: `Expected pattern:
   /Der schnelle/`, `Received string: "E2E Video dQw4w9WgXcQ"` (Zeile 121).

Am Stand ohne den BUG-0429-Fix genauso (Vergleichsmessung unten) — nicht
Folge einer Hub-Änderung vom 21.12.2026.

## Erwartet

Die Spec liest und ändert die Zustandsdatei der Attrappe, ohne mit dem Hub
um dieselbe Datei zu konkurrieren; die Messung ist wiederholbar.

## Repro

Voraussetzung: E2E-Hub mit cliamp-Attrappe (`hubOptions.playerCommand`).
Kein Adapter beteiligt.

1. `npx playwright test e2e/specs/media-mini.spec.ts --project=desktop --repeat-each=3`
2. Wiederholen, bis ein Lauf bei 915×412 rot ist.

**Ergebnis:** In drei Messläufen (243 Tests) dreimal rot, immer 915×412 —
zweimal Bild 2, einmal Bild 1.

**Häufigkeit:** manchmal — vor dem Fix 3 von 243; mit dem Fix 0 von 324
(zwei Messläufe `--repeat-each=6`, Projekt desktop) und `media-hub` 6 von 6.

### Was genau passiert (an der Trace des roten Laufs belegt)

Zeiten relativ zum Testbeginn, aus `trace.zip` des roten Laufs
(„Maus 915×412 Zoom 1.3“, Netzwerk-Spur):

| ms | Ereignis |
|---|---|
| 95920–96017 | `POST /api/player/paste` — der Hub erledigt `open`, wartet auf das geladene Medium und schickt den Startjob |
| 95972 | `GET /api/player` liefert den ersten Titel → der Mini erscheint → die Spec schreibt ihren Titel in die Datei |
| 96172, 100868, 105867 | `GET /api/player` liefert jedes Mal den **alten** Titel |

**Bild 2 (verlorenes Update):** Die Spec schreibt, während der Hub die Paste
noch abarbeitet. Der Startjob (`remote call play`) der Attrappe ist
lesen → ändern → schreiben auf derselben Datei; er schreibt seine vorher
gelesene Kopie zurück und überschreibt die Zeile der Spec. Der Mini zeigt
korrekt, was in der Datei steht — den alten Titel.

**Bild 1 (leere Datei):** Die Attrappe schrieb mit `writeFileSync(STATE)`
(leeren, dann schreiben). Ein Leser in diesem Fenster findet eine leere
Datei. Messung an der Attrappe (je 400 Schreibvorgänge, Leser pausenlos):

| Attrappe | Lesevorgänge | ungültige Lesungen |
|---|---|---|
| `writeFileSync(STATE)` | 1,62 Mio. | 182 |
| Nachbar-Datei + Umbenennen | 3,04 Mio. | 0 |

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub, Wegwerf-Prozesse) |
| Commit | `558cd53ed` (dasselbe Bild an `e7705887a` und `5cd78fd1f`) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Playwright-E2E |

## Logs

```text
[desktop] › e2e/specs/media-mini.spec.ts:130:9 › Mini-Player im schmalen Fenster (Touch) › 915×412, Zoom 1 @desktop
    SyntaxError: Unexpected end of JSON input
    > 119 |   const state = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;

[desktop] › e2e/specs/media-mini.spec.ts:130:9 › Mini-Player im schmalen Fenster (Maus) › 915×412, Zoom 1 @desktop
    Error: expect(locator).toHaveText(expected) failed
    Locator: locator('.media-mini-title')
    Expected pattern: /Der schnelle/
    Received string: "E2E Video dQw4w9WgXcQ"
    Timeout: 10000ms
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (`e2e/support`) | `e2e/support/cliamp-stand-in.test.ts` — neu | nicht vorhanden |
| E2E | `e2e/specs/media-mini.spec.ts`, `--repeat-each=6`, Projekt desktop | 80 von 81, 80 von 81 |
| E2E | `e2e/specs/media-hub.spec.ts` (schreibt dieselbe Datei) | grün |

**Ohne Fix rot sein muss:** `e2e/support/cliamp-stand-in.test.ts` — 30
Schreiber in Wellen, Leser pausenlos; erwartet 0 ungültige Lesungen (mit
`writeFileSync(STATE)`: 15 und 12 in zwei Läufen). Das zweite Bild ist ein
Wettlauf ohne deterministischen Test; es ist durch die Trace belegt und
durch die Messung entkräftet.

## Eingrenzung

Nur Testseite — kein Produktcode.

- `e2e/support/bin/cliamp` — `save()` schreibt nicht atomar; `remote call play`
  ist lesen → ändern → schreiben ohne Synchronisation gegen die Spec.
- `e2e/specs/media-mini.spec.ts:114–121` — `spielt()` schreibt die Datei,
  ohne die Antwort der Paste abzuwarten.
- `e2e/specs/media-hub.spec.ts:118–120` — schreibt dieselbe Datei (weit
  nach der Paste, gleiche latente Falle).

**Behoben mit [PR #1571](https://github.com/securesight-ai/AncientVoid/pull/1571):** Nur Testseite.
`spielt()` wartet auf die Antwort der Paste, bevor sie die Datei anfasst —
dann hat der Hub `open` und den Startjob erledigt, und niemand schreibt
mehr nebenher. Die Attrappe schreibt atomar (Nachbardatei, dann
umbenennen); beide Specs gehen über `patchCliampState()` in
`e2e/support/stand-in.ts`. Regressionstest
`e2e/support/cliamp-stand-in.test.ts` hält das Schreiben fest: mit
`writeFileSync(STATE)` rot (15 und 12 ungültige Lesungen), mit dem Fix
grün. Messung mit dem Fix: 0 von 324 in `media-mini`, 6 von 6 in
`media-hub`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [#1570](https://github.com/securesight-ai/AncientVoid/issues/1570)
- [x] `bugfix` — [PR #1571](https://github.com/securesight-ai/AncientVoid/pull/1571)
