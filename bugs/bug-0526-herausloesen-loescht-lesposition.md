---
id: BUG-0526
slug: herausloesen-loescht-lesposition
status: done
severity: S3
area: pwa
instance: dev
commit: "efe04a2dc"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2130"
epic: "EPIC-P43"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode), Nightly #2002"
---

# BUG-0526 — Herauslösen löscht die Leseposition der Ansicht

## Gesehen

Eine Ansicht steht in der Kachel auf einer eigenen Scrollposition. Beim Herauslösen in ein
eigenes Fenster ist diese Position weg: Das Fenster öffnet am Grund, die Kachel hat die
gespeicherte Position gelöscht.

## Erwartet

Das Fenster steht dort, wo die Kachel stand (AC-P43-7: „Scrollposition einer herausgelösten
Ansicht überlebt das Öffnen des Fensters“).

## Repro

Hub mit Test-Attrappe `opencode`, Desktop 1440×900, ein Zug mit einer geänderten Datei.

1. Session öffnen, Reiter „Änderungen“.
2. Die Ansicht in der Kachel mit dem Mausrad nach unten lesen (Position deutlich über 0).
3. Am Kopf „Änderungen in eigenem Fenster öffnen“.

**Ergebnis nach Schritt 3:** `ancientvoid.tailScroll.<session>.diff` ist aus dem Gerätespeicher
weg; das Fenster zeigt den Anfang. Dasselbe ohne Mausrad, nur mit gespeicherter Position und
Kachel auf Position 57 (Nightly-Lauf 53143065305, `herausloesen.spec.ts:155`: erwartet „360“,
gelesen `null`).

**Häufigkeit:** immer, 3 von 3 lokal ohne Retry; im Nightly in zwei Läufen je zweimal.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Test-Hub, `127.0.0.1`) |
| Commit | `efe04a2dc` |
| Node-Version | 26.15.1 |
| Adapter | opencode (E2E-Attrappe) |
| Repro-Weg | PWA (Playwright Chromium) |

## Logs

Wegwerf-Spec mit Protokoll der Speicherzugriffe im Hauptfenster, 01.01.2027. Das Fenster hat
die Position gesetzt (`key=360`), danach löst die Kachel aus:

```text
mutation: tail=sh=1122 ch=672 st=57 key=360      # Kachel vor dem Herauslösen
mutation: tail=sh=132 ch=132 st=0 key=360        # Platzhalter statt Ansicht, Fläche klemmt auf 0
event scroll target=tail-scroll: sh=132 ch=132 st=0 key=360
REMOVE ancientvoid.tailScroll.<session>.diff @ /#/
    at Object.writeTailScroll (assets/index-*.js)
    at onScroll (assets/index-*.js)               # SessionScrollArea.tsx:61
event scroll target=head-panel-clip: … key=null
```

Im Fenster selbst: kein `removeItem`, kein `clear`, kein Tokenwechsel.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/tail-scroll.test.ts` | grün; prüft nur die Speicherfunktionen, das Ereignis sieht sie nicht |
| Contract (`adapter-testkit`) | nicht betroffen | |
| E2E | `npx playwright test e2e/specs/herausloesen.spec.ts --project=mobile --retries 0 --repeat-each 3 -g "AC-P43-7"` | rot, 0/3 (`Expected "357"`, `Received null`) |

Die alte Fassung des Falls setzte die Position ins Fenster und las sie dort zurück; sie war
grün, solange die Kachel zufällig nicht auf einer Position stand.

## Eingrenzung

`apps/pwa/src/features/session/presentation/SessionScrollArea.tsx:61` — `onScroll` schreibt
bei jedem Scroll-Ereignis, auch wenn die Fläche nur klemmt, weil `SessionTabPanels.tsx:50`
den Platzhalter derselben Fläche zeigt. `tail-scroll.ts:25` löscht den Schlüssel bei `top ≤ 0`.

## Behebung

- `SessionScrollArea.tsx`: Eine herausgelöste Ansicht (`viewWindow` und `viewKind` gesetzt) schreibt keine
  Scrollposition mehr. Die gespeicherte bleibt, das Fenster nimmt sie ein. Gemergt mit
  [#2131](https://github.com/securesight-ai/AncientVoid/pull/2131) (`dff45e0f5`).
- Die Spec liest jetzt mit dem Mausrad in der Kachel: ohne Fix 0/3 (Erwartet „357“, gelesen `null`), mit Fix 3/3;
  Nachbarn 48 bestanden. Verlauf: P0085 V20.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (PR #2131, gemergt)
