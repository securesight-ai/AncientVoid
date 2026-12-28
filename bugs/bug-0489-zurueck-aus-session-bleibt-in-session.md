---
id: BUG-0489
slug: zurueck-aus-session-bleibt-in-session
status: done
severity: S3
area: pwa
instance: dev
commit: "431d043c7"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1875"
epic: ""
created: 2026-12-27
reporter: "E2E-Lauf auf dem Entwicklungsrechner, 27.12.2026 (Koordinator); Zeitlinie mit Browser-Sonde im E2E-Hub"
---

# BUG-0489 — Zurück aus der Session bleibt in der Session: die verspätete Antwort des Hubs überschreibt die neuere Adresse

## Gesehen

Auf dem Handy-Layout wird aus der Übersicht eine Session geöffnet und sofort „Zurück“ gedrückt, während
der Hub die Session noch lädt. Die Adresszeile springt zurück auf die Übersicht, die Übersicht erscheint
kurz — dann steht wieder die Session. Der Browser-Schritt ist verbraucht, die Adresse lügt.

## Erwartet

„Zurück“ führt in die Übersicht und bleibt dort. Eine Antwort, die zu einer schon verlassenen Adresse
gehört, ändert die Ansicht nicht mehr.

## Repro

Voraussetzung: Hub mit einer ruhigen Session, PWA im Handy-Layout (unter 700 px).

1. In der Übersicht die Karte der Session antippen (`.session-open`).
2. Sobald die Adresse `#/sessions/<id>` steht, „Zurück“ drücken, bevor `GET /api/sessions/<id>`
   beantwortet ist (am schnellsten über einen gebremsten Request, siehe E2E unten).

**Ergebnis nach Schritt 2 vor dem Fix:** Adresse `/`, Übersicht zeichnet sich, dann kommt die Antwort
des Hubs und die Session steht wieder; die Überschrift „AncientVoid“ und `.section-zuletzt` fehlen.

**Ergebnis nach dem Fix:** Adresse `/`, Übersicht bleibt — die Antwort wird verworfen, weil ihre Adresse
nicht mehr die aktuelle ist.

**Häufigkeit:** immer, wenn „Zurück“ vor der Antwort kommt. Ohne Bremse ist das Fenster wenige
Millisekunden: Auf dem Entwicklungsrechner verliert der E2E-Fall T43.3 bestimmt, auf den GitHub-gehosteten
Runnern kommt die Antwort zuerst und der Fall besteht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub mit nachgebauten Providern, zufälliger Loopback-Port) |
| Commit | `431d043c7` (`main`); Router, `main.tsx` und `e2e/support/fixtures.ts` sind seit `c7da8e8af` unverändert, nur `session.spec.ts` änderte sich |
| Node-Version | 26.13.1, Playwright 1.65.2 (Chromium des Bündels) |
| Adapter | dummy, claude (Attrappen) |
| Repro-Weg | PWA, `e2e/specs/session.spec.ts` |

## Logs

E2E-Fall T43.3 auf dem Entwicklungsrechner, ohne Fix: scheitert nach 45 s in `openQuiet`
(`e2e/support/fixtures.ts:164`, wartet auf `.section-zuletzt .section-fold`); der Seitenabdruck zeigt
weiter die Session mit Freigabekarte, die Adresse ist `/`.

Zeitlinie derselbe Fall mit Sonde im Browser (`performance.now()` in ms seit dem Laden, nach `seeAll`;
Kurzbelege `pop`/`hash` = `popstate`/`hashchange`, `dom` = Kinder von `#app`):

```text
441.7  hash   #/sessions/<id>          Karte angetippt: Adresse gesetzt, Session zeichnet aus dem Listeneintrag
443.3  GET    /api/sessions/<id>       Router lädt die Session nach — Antwort bleibt aus
525.9  pop    /                        Zurück
526.0  hash   /
539.0  dom    .app-page=1              Übersicht — richtig, der Router hat die Liste gesetzt
563.6  200    /api/sessions/<id>       Antwort 38 ms zu spät; Adresse ist schon /
576.8  dom    .session-live=1          Session wieder da (BUG-0489)
```

Zwei weitere Läufe derselben Sonde bestanden: dort kam die Antwort 4 ms **vor** dem Zurück-Schritt
(600.8 → 604.7 und 519.0 → 523.2). Das erklärt die Maschinenabhängigkeit — es ist ein Wettlauf, kein
Bestimmtheitsfehler des Routers.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/app/use-hash-route.test.ts` | nicht vorhanden |
| E2E | `e2e/specs/session.spec.ts`, Fall „T43.3: der Start ordnet …“ | rot auf dem Entwicklungsrechner, grün auf Hosted-Runnern (Fenster trifft dort nicht) |
| E2E | `e2e/specs/session.spec.ts`, Fall „BUG-0489: Zurück, während die Session noch lädt …“ (Antwort gebremst) | nicht vorhanden |

Ohne Fix rot sind der Unit-Fall (beide Zweige: verspätete Antwort, verspäteter Fehlschlag) und der
gebremste E2E-Fall; der natürliche E2E-Fall T43.3 ist es nur dort, wo der Zurück-Schritt gewinnt.

## Eingrenzung

- `apps/pwa/src/app/use-hash-route.ts:98-106` (vor dem Fix): `openFromHash` lädt unter der Adresse
  `#/sessions/<id>` die Session mit `hostApi(…).session(…)` und setzt das Ergebnis in `.then` und
  `.catch` **bedingungslos** auf die Route. Zwischen Anfrage und Antwort kann die Adresse wechseln
  (`popstate` + `hashchange` auf `/` → `setRoute({ view: "list" })`); die spätere Antwort läuft trotzdem
  in `setRoute({ view: "tail", session })` und überschreibt die neuere Ansicht. Dasselbe gilt für den
  Fehlschlag: `missing` erschiene auf einer anderen Seite.
- `apps/pwa/src/app/main.tsx:213-223` (Handy-Pfad): `onOpen` setzt Adresse und Route sofort aus dem
  Listeneintrag, der `hashchange` lässt den Router dieselbe Session noch einmal laden — deshalb gibt es
  überhaupt eine zweite, asynchrone `setRoute`, während die Session schon sichtbar ist.
- Die Reihenfolge der `hashchange`-Hörer (Router, Fenster-Speicher `phone-windows-store.ts:92`) ist
  unbeteiligt: beide laufen synchron, die Übersicht erscheint korrekt (539.0); erst die Antwort (563.6)
  dreht die Ansicht zurück. Der Tour-Signal-Hörer (`tour-signal.ts`) ist außerhalb eines Rahmens nicht aktiv.
- Kein Testfehler: Die Erwartung des E2E-Falls ist richtig; der Fall traf auf diesem Rechner nur zuverlässig
  den Wettlauf. Die Entscheidung ist Produktfehler.

## Behebung

- **Ursache:** `use-hash-route.ts` wendete die Antwort der Session-Anfrage ohne Blick auf die Adresse an,
  für die sie angefragt war (`file:line` 98–106 vor dem Fix).
- **Änderung:** `openFromHash` merkt sich die Adresse der Anfrage und setzt die Route nur, wenn
  `location.hash` noch dieselbe ist — für Erfolg und Fehlschlag (BUG-0426-Hinweis bleibt für die eigene Adresse).
- **Tests:**
  - `npx vitest run apps/pwa/test/app/use-hash-route.test.ts` — ohne Fix 2 rot (Antwort öffnet die Session
    wieder; Fehlschlag meldet `missing` auf der Übersicht), mit Fix 3/3 grün.
  - `npx playwright test e2e/specs/session.spec.ts --project=mobile --grep "BUG-0489" --workers=1 --retries 0`
    — ohne Fix rot (`expect(übersicht).toBeVisible()` nach der freigegebenen Antwort: „element(s) not found“),
    mit Fix grün.
  - `npx playwright test e2e/specs/session.spec.ts --project=mobile --grep "T43.3: der Start ordnet|BUG-0489"
    --workers=1 --retries 0 --repeat-each=2` — zweimal gefahren: 2 × 4/4 grün, kein Flackern.
- **Belege:** Seitenabdruck des roten T43.3 (Session mit Freigabekarte bei Adresse `/`); Zeitlinie oben;
  Fehlerkontext des roten gebremsten E2E-Falls.
- **Grenzen:** Zwei Antworten auf dieselbe Adresse (weg und zurück, beide unterwegs) können die ältere
  vor der neueren anwenden — dieselbe Session, ein älterer Stand; Ereignisstrom und Shell-Status liest die
  Session nicht aus der Route. Am breiten Layout (Kacheln) lädt der Router nicht nach (kein `hashchange`),
  der Fall entsteht dort nur über Adress-Wechsel per Link.

## Auslieferung

Gemergt mit #1877, ausgerollt am 28.12.2026 mit `1407b4173`. Nicht am Gerät geprüft.
