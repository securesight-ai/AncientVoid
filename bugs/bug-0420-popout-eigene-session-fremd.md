---
id: BUG-0420
slug: popout-eigene-session-fremd
status: done
severity: S3
area: pwa
instance: dev
commit: "e8d608bcd"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1442"
epic: "EPIC-P117"
created: 2026-12-18
reporter: "Abschluss EPIC-P117 (Agent); Fund aus T117.12"
---

# BUG-0420 — Das Popout-Fenster behandelt die eigene Session als fremd: keine Bildvorschau, Anfragen über den Flotten-Pfad

## Gesehen

In einem eigenen Fenster („Kachel 1 in eigenem Fenster öffnen“) fehlt bei der **eigenen** Session die
Bildvorschau unter einem Werkzeugaufruf, obwohl dieselbe Kachel im Hauptfenster sie zeigt. Das Fenster
adressiert seinen eigenen Hub dabei wie einen anderen Rechner der Flotte: die Anfragen der Session
gehen an `/api/hosts/<eigene Host-ID>/…`, und `…/fleet` antwortet 403
`path not routable to other hosts`. Im Hauptfenster laufen dieselben Anfragen direkt
(`/api/sessions/<id>/…`, `/api/fleet` → 200).

## Erwartet

Das Fenster kennt den eigenen Hub wie das Hauptfenster: Die eigene Session bleibt die eigene —
Bildvorschau wie in der Kachel, Anfragen direkt, `/api/fleet` statt `/api/hosts/<eigene ID>/fleet`.
Nur Sessions eines anderen Rechners gehen über `/api/hosts/<hostId>/…` und zeigen keine Vorschau.

## Repro

Voraussetzung: Hub lokal, Desktop-Breite (ab 700 px), eine Session am **eigenen** Hub, in der ein
Werkzeug eine Bilddatei liest oder ihren Namen in der Ausgabe nennt (hier: `Bash: ls -1 sonde-shot.png`,
Ausgabe `sonde-shot.png`). Weg: PWA im Browser.

1. Session in der Liste öffnen (Kachel 1), im Chat „Vollständigen Stream anzeigen“ (Auge über dem
   Eingabefeld).
2. Werkzeugzeile `#8 · tool_use` ansehen.
3. In der Kachelleiste „Kachel 1 in eigenem Fenster öffnen“ (⧉).
4. Im Fenster ebenfalls „Vollständigen Stream anzeigen“, Netzwerk-Tab des Fensters öffnen.

**Ergebnis nach Schritt 2:** unter dem Aufruf steht „Dateien aus dieser Werkzeug-Ausgabe:“ mit dem Chip
`sonde-shot.png Vorschau laden`.

**Ergebnis nach Schritt 4:** dieselbe Werkzeugzeile ohne Chip (die `tool_result`-Zeile `#13` mit dem
Text `sonde-shot.png` steht aber da). Anfragen des Fensters:
`GET /api/hosts/omarchy/sessions/<id>/queue`, `…/draft`, `…/tokens`, `…/diff`, `…/main-sync`,
`POST /api/hosts/omarchy/events/<id>/tail-ticket`, `GET /api/hosts/omarchy/approvals`,
`GET /api/hosts/omarchy/adapters`, `GET /api/hosts/omarchy/fleet` → 403. `omarchy` ist die Host-ID des
Hubs selbst (`GET /api/fleet/hello` → `hostId: "omarchy"`, `session.hostId: "omarchy"`).

**Häufigkeit:** immer — vier Läufe der Sonde; der Chip-Zähler stand in jedem bei 1 (Hauptfenster) zu
0 (Fenster), die Pfade wurden im ersten Lauf vollständig ausgelesen und standen danach gleich.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub der Playwright-Suite, Projekt `alpha` ohne `origin`) |
| Commit | `e8d608bcd` (origin/main, 18.12.2026) |
| Node-Version | 26.13.1 |
| Adapter | claude (Stand-in `e2e/support/bin/claude`) |
| Repro-Weg | PWA — Playwright Chromium, Projekt `desktop` (1440 × 900) |

## Logs

Wegwerf-Spec (nicht committet), Lauf vom 18.12.2026 15:09–15:12 UTC, Auszug der aufgezeichneten Werte
(Query-Strings und Token nicht ausgegeben):

```text
selfHostId: omarchy · sessionHostId: omarchy · popupUrl: /?…
Hauptfenster  .tool-image-chip: ["sonde-shot.png Vorschau laden"]   (1 Chip)
Popout        .event.tool_use: 1 · .tool-image-chip: []             (0 Chips)
              .event.tool_result: "#13 · tool_result … sonde-shot.png"

Popout — Antworten:
  403 /api/hosts/omarchy/fleet
  200 /api/hosts/omarchy/sessions/<id>/queue | draft | tokens | diff | pc
  201 /api/hosts/omarchy/events/<id>/tail-ticket
  200 /api/hosts/omarchy/approvals | adapters | adapters/claude/usage | adapters/claude/models
  501 /api/hosts/omarchy/sessions/<id>/main-sync

Direkt am Hub (Geräte-Token des Tests):
  GET /api/hosts/omarchy/fleet      → 403 {"error":"path not routable to other hosts","hostId":"omarchy"}
  GET /api/fleet                    → 200 {"self":"omarchy","hosts":[{"hostId":"omarchy","self":true,…}]}
  GET /api/sessions/<id>/main-sync  → 501 {"error":"Main-Sync nicht moeglich: Projekt … hat kein Haupt-Fern 'origin'","reason":"no_remote"}
```

Zur 501 von `main-sync`: sie kommt am selben Projekt **auch auf dem direkten Pfad** (`no_remote` — das
E2E-Projekt hat kein `origin`). Sie ist in dieser Umgebung keine Folge des Popout-Pfads und gehört nicht
zu diesem Befund.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `npx playwright test e2e/specs/windows.spec.ts --project=desktop -g "⧉ legt die Kachel in ein eigenes Fenster"` | grün (1/1) — prüft Hülle, Abzeichen, Fokus und Rückkehr, nicht Pfade oder Vorschau der eigenen Session |
| Unit | `apps/pwa/test/features/tool-image.test.ts` (`sessionRefFor`), `apps/pwa/test/app/api.test.ts`, `tile-ref.test.ts`, `wire-frame.test.ts` (`remoteHost`, `setSelfHostId`, `sessionApiFor`) | grün (4 Dateien, 47 Tests) — jede Funktion für sich; keine Datei rendert `PopoutShell` mit `SessionTail` |

Ohne Fix rot sein müsste ein E2E-Fall in `e2e/specs/windows.spec.ts` (Vorschlag, nicht geschrieben):
Kachel mit einem `tool_use`/`tool_result`, das eine Bilddatei nennt, ins Fenster legen und dort
`.tool-image-chip` erwarten; dazu `popup.on("request")` mit der Assertion, dass keine Anfrage der
eigenen Session `/api/hosts/` trägt. Den roten Test schreibt `bugfix`.

## Eingrenzung

`apps/pwa/src/`:

- `shared/session/host.ts:1-11` — `selfHostId` ist ein Modul-Zustand, gesetzt nur über
  `setSelfHostId`.
- `app/main.tsx:262` — `isPopoutWindow() ? <PopoutShell /> : <Main />`: nur `Main` ruft `useAppBoot`
  (`main.tsx:99`), und nur dort wird `setSelfHostId(h.hostId)` aus `/api/fleet/hello` gesetzt
  (`app/use-app-boot.ts:27-30`). Im Fenster bleibt `selfHostId` daher `null`, und
  `remoteHost("<eigene ID>")` liefert die eigene ID statt `null` (`host.ts:9-11`).
- `app/windows/PopoutShell.tsx:126` — die Session lädt noch direkt über `hostApi(target.hostId)`
  (das Ziel einer eigenen Session trägt keine `hostId`). Danach reicht die Hülle den **Datensatz**
  mit `session.hostId` weiter.
- `features/session/presentation/SessionTail.tsx:55` — `sessionApiFor(session.hostId)` →
  `features/session/infrastructure/api.ts:51-55` stellt jede Anfrage auf
  `/api/hosts/<remote>/…` um.
- `features/session/presentation/SessionTail.tsx:60-62` →
  `features/session/domain/tool-image.ts:102-109` — `sessionRefFor(session, remoteHost(session.hostId))`
  liefert `undefined`, sobald der Rechner als fremd gilt; `toolImageHits` (`:181`) zeichnet dann
  nichts. Das ist absichtlich für fremde Sessions (die Rohroute braucht die Projektwurzel dieses
  Hubs) und greift hier fälschlich für die eigene.
- Dasselbe `sessionRef` nutzt `features/session/presentation/EventRow.tsx:74` seit PR #1440
  (`useSecondOpinionLinks(sessionRef?.id)`): laut Bericht T117.12 zeigt das Fenster deshalb auch die
  Ergebnis-Karte der Zweitmeinung an der eigenen Antwort nicht. **Nicht erneut reproduziert** —
  #1440 war bei der Bestätigung noch nicht in `main`.

Nicht geprüft: `hubctl` (rein PWA-Seitig), Handy und Tablet (kein Popout dort), das Fenster einer
Session eines wirklich fremden Rechners (dort sind Pfad und fehlende Vorschau richtig).

**Schwere S3:** Die Vorschau fehlt nur im Fenster; die Kachel im Hauptfenster zeigt sie (Workaround).
Die Umleitung über den Flotten-Pfad trifft aber jede Anzeige im Fenster, die an `session.hostId`
entscheidet, und `fleet` scheitert dort sicher.

Vorbestehend und unabhängig von EPIC-P117: das Fenster rendert `SessionTail` seit EPIC-P34, die
Bildvorschau seit dem 23.11.2026. Sichtbar wurde es bei T117.12, weil eine neue Anzeige an derselben
Stelle entscheidet.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt ([#1442](https://github.com/securesight-ai/AncientVoid/issues/1442), URL in `forge:`)
- [x] behoben (19.12.2026), siehe Abschnitt „Fix“

## Fix

`PopoutShell` lernt den eigenen Hub über `learnSelfHostId` (neu in `shared/session/host.ts`), bevor die Session geladen wird; danach gilt die eigene Id nicht mehr als fremder Rechner. Tests: `apps/pwa/test/shared/session-host.test.ts` und im E2E `windows.spec.ts` (keine Anfrage der eigenen Session unter `/api/hosts/`) — ohne Fix rot (15 Anfragen über den Flotten-Pfad).
