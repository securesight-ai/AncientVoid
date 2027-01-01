---
id: BUG-0527
slug: dock-klappt-unter-ruhendem-zeiger-ein
status: done
severity: S4
area: pwa
instance: dev
commit: "03406e677"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2134"
epic: ""
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode), Nightly 53158410011"
---

# BUG-0527 — Dock am unteren Rand klappt unter dem ruhenden Zeiger ein, wenn sich die Seite neu ordnet

## Gesehen

Am Desktop ist das Dock mit dem Eingabefeld am unteren Rand eingezogen (22 px); Hover klappt es auf.
Kommt währenddessen ein Ereignis der Session an (Zug endet, Zwischenschritt, Nachladen), verschiebt
sich das Dock unter dem ruhenden Zeiger, der Hover fällt weg, und es klappt wieder ein. Es bleibt zu,
bis sich die Maus bewegt; ein Klick auf das Eingabefeld trifft die Session-Fläche.

## Erwartet

Das geöffnete Dock bleibt unter dem Zeiger offen, solange dieser in seiner Fläche liegt — auch wenn
sich die Seite oberhalb neu ordnet. Ob das eine kurze Verzögerung vor dem Einziehen oder ein fester
Stand am unteren Rand ist, ist eine Designfrage.

## Repro

Hub mit Test-Attrappe `opencode`, Desktop 1280×720 (Projekt `desktop`), eine Session mit dem Zug
`Hallo WARTE6` (Antwort erst nach 6 s).

1. Session öffnen, warten, bis das Dock eingezogen ist (Höhe unter 32 px).
2. Das Dock mit der Maus anfahren: Es klappt auf, das Eingabefeld ist frei.
3. Maus nicht bewegen und das Zugende abwarten.

**Ergebnis nach Schritt 3:** Das Dock springt (Unterkante 553 → 532 px), `:hover` fällt weg, es
steht wieder bei 22 px mit `overflow: clip` und `pointer-events: none`. Das Eingabefeld ist von
`.session-live` verdeckt — dauerhaft, auch im Zustand `idle`.

**Häufigkeit:** immer, wenn ein Ereignis den Zeiger erreicht. Im Nightly 53158410011 zweimal
(`session-bedienung.spec.ts:30`: 45 s lang abgefangen, erst `st-working`, dann `idle`).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Test-Hub, `127.0.0.1`) |
| Commit | `03406e677` |
| Node-Version | 26.15.1 |
| Adapter | opencode (E2E-Attrappe) |
| Repro-Weg | PWA (Playwright Chromium) |

## Logs

Zeitreihe einer Wegwerf-Spec, eine Lesung je Sekunde, Maus nach dem Hover nicht bewegt:

```text
nach hover  hub=working :: dock y=351–553 h=202 hover=true  clip=auto  | feld y=452–496 | hit@feld=textarea.composer-input
t+5s        hub=working :: dock y=351–553 h=202 hover=true  clip=auto  | feld y=452–496 | hit@feld=textarea.composer-input
t+6s        hub=working :: dock y=510–532 h=22  hover=false clip=clip  | feld y=611–655 | hit@feld=div.session-live st-working
t+7s        hub=idle     :: dock y=510–532 h=22  hover=false clip=clip  | feld y=611–655 | hit@feld=div.session-live
```

Die Einzieh-Regel steht in `13-status-and-inventory.css:308`:
`.dock-stack[data-retract]:has(.chat-level):not(:hover, :focus-within, …)`. Das Dock ist
`position: sticky`; jede Höhenänderung oberhalb verschiebt es.

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| E2E | `e2e/specs/session-bedienung.spec.ts` „Chatsteuerung am unteren Rand @desktop“ | zeitabhängig rot; die Spec wartet jetzt auf den Zug und wiederholt Öffnen und Klick |

Unter CPU-Last (32 Last-Brenner auf 16 Kernen, fünf Parallelen): ohne Abhilfe 2 von 15 Läufen rot
mit der Signatur des Nightly; nur „auf Zugende warten“ 3 von 15 rot; mit Wiederholung 15 von 15
grün. Die Spec bleibt grün, das Verhalten des Docks bleibt.

## Eingrenzung

`apps/pwa/src/app/styles/13-status-and-inventory.css:308` (Einziehen allein am `:hover`) und der
sticky Stand des Docks in der laufenden Fläche. Keine Änderung vorgeschlagen, bevor entschieden ist,
ob Öffnen-Halten gewünscht ist.

## Behebung

`useRestingDock` (`features/session/application`): Ein Verlassen des Docks hält es offen
(`data-rest-open`); die CSS-Regel behandelt das Attribut wie `:hover`. Schließt erst die nächste
Zeigerbewegung oder der nächste Klick außerhalb — wer wirklich geht, erzeugt die sofort. Ein Zeitkriterium
(„keine Bewegung seit 120 ms") erwies sich im Test als zu grob: Eine Layoutänderung direkt nach dem Anfahren
fiel dadurch wie ein echtes Fortgehen aus.

Test: `session-bedienung.spec.ts` „Das geöffnete Dock bleibt offen, wenn unter dem ruhenden Zeiger ein Zug
endet" (deterministisch mit `WARTE6`): ohne Fix rot (Attribut bleibt aus, Dock klappt zu), mit Fix grün;
 Laststichprobe 10 Läufe mit fünf Parallelen bestanden. Die Spec „Chatsteuerung am unteren Rand" bleibt
mit Warten und Wiederholung als Sicherheit.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
