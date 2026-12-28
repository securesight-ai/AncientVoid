---
id: BUG-0486
slug: session-offline-ohne-fuehrung
status: done
severity: S3
area: pwa
instance: dev
commit: "bb77adfc8"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1703"
epic: "EPIC-P117"
created: 2026-12-23
reporter: "Agent, 23.12.2026 (EPIC-P117 T117.22 — die offline geöffnete Fläche im Lauf mit Service Worker)"
---

# BUG-0486 — Offline geöffnete Session zeigt die Führung nicht

## Gesehen

Eine Session einer Führungskette wird geöffnet, während keine Verbindung besteht — aus der
Übersicht, die der Service Worker aus dem Cache liefert, oder durch Neuladen ohne Verbindung.
Der Chat steht da (gespeicherter Verlauf, „Gespeicherter Stand vom … — offline“), aber der Kopf
zeigt keine Führung: weder „Führung: führt.“ noch „Führung: abgegeben.“, keinen Zeitstempel
„Letzter bekannter Stand von …“, nicht „kein vom Hub bestätigter Stand“, und am Composer fehlt
der Sperrgrund (`lead-note`). Die Quelle, die abgegeben hat, und das Ziel, das führt, sehen aus
wie Sessions ohne Führung. Kommt die Verbindung zurück, steht das Banner.

## Erwartet

ADR-0155 §5 und der Nachtrag T117.21: ohne Verbindung zeigt der Kopf den letzten bekannten Stand
mit der Hub-Zeit des jüngsten bekannten Ereignisses; ohne lesbares Ereignis sagt er „kein vom
Hub bestätigter Stand“ statt zu schweigen. Der Sperrgrund am Composer bleibt. Das gilt auch für
die Fläche, die offline geöffnet wird — die Führungs-Ereignisse liegen im gespeicherten Verlauf
des Geräts.

## Repro

Voraussetzung: E2E-Hub der Playwright-Suite, PWA im Chromium mit Service Worker
(`serviceWorkers: "allow"`), vorher ein Lauf online, damit Verlauf und Projektionen gespeichert
sind. Weg: PWA.

1. Session A (Adapter `dummy`, „Wanderstab Führung“) → Kartenmenü → „Hier weiterarbeiten…“ →
   „Neue Session“ → „Hier weiterarbeiten“. Die Führung wechselt A → B.
2. B und A online öffnen (bis „Führung: führt.“ bzw. „Führung: abgegeben.“), dann die Übersicht.
3. Verbindung trennen (`context.setOffline(true)`).
4. In der Übersicht die Karte von B öffnen; danach `#/sessions/<A>` aufrufen.

**Ergebnis nach Schritt 4:** `[data-testid=lead-banner]` und `[data-testid=lead-note]` fehlen in
beiden Sessions; der Chat zeigt je vier Antworten aus dem gespeicherten Verlauf, die Notizen
„Gespeicherter Stand vom … — offline“ und „Offline — Senden ist gesperrt, dein Entwurf bleibt.“
stehen.

**Häufigkeit:** immer (zwei Läufe im Projekt `mobile`: der Rotlauf des E2E-Falls und eine Sonde
mit fünf Öffnungen — App offen und nach Neuladen offline; im letzten Schritt online stand das
Banner wieder da).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub der Playwright-Suite, Projekt `alpha`) |
| Commit | `49b47153f` (origin/main, 23.12.2026; PWA-Code unverändert zu `bb77adfc8`) |
| Node-Version | 26.13.1 |
| Adapter | dummy (`@ancientvoid/adapter-dummy`) |
| Repro-Weg | PWA — Playwright Chromium, Projekt `mobile` |

## Logs

Rotlauf des E2E-Falls, 23.12.2026 12:16 UTC (gekürzt):

```text
› … offline geöffnet (T117.22) › offline geöffnet: die Session zeigt die Führung mit dem letzten bekannten Stand und seiner Zeit, Versand und Zurückholen sind gesperrt — online wird das Ziel neu geprüft
  Error: expect(locator).toContainText(expected) failed
  Locator: getByTestId('lead-banner')
  Expected substring: "führt"
  Error: element(s) not found
  321 |       await expect(banner()).toContainText("führt");
```

Wegwerf-Sonde (nicht committet), 23.12.2026 11:59 UTC, aufgezeichnete Werte, IDs gekürzt:

```text
Quelle A, offline geöffnet (App offen):     #/sessions/f359cb36-…  Antworten 4  lead-banner []  lead-note []
                                            badge-stale ["Daten vom 23.12.2026, 12:59:39 (offline) — tippen für Neu laden",
                                                         "Gespeicherter Stand vom 23.12.2026, 12:59:38 — offline",
                                                         "Offline — Senden ist gesperrt, dein Entwurf bleibt."]
Ziel B, offline geöffnet (App offen):       #/sessions/bd5d27b6-…  Antworten 4  lead-banner []  lead-note []
Quelle A, nach Neuladen offline:            #/sessions/f359cb36-…  Antworten 4  lead-banner []  lead-note []
Quelle A und Ziel B, nach Neuladen offline geöffnet:             lead-banner []  lead-note []
gespeicherter Verlauf A: 25 Ereignisse, Ende "session.lead_moving","session.stopped","session.lead_moved"
gespeicherter Verlauf B: 24 Ereignisse, mit "session.lead_moving" … "session.lead_arrived"
Quelle A, online (Ziel war offline gelöscht): lead-banner ["Führung: Status unklar. Führung zurückholen"]
```

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/session/lead.test.ts` (`leadOf`, `lastKnownAt`) | grün — reine Faltung; `leadOf([], …)` ergibt dort absichtlich `"leading"` (Zeile 45). Nicht geprüft ist, welche Ereignisliste die Ableitung der Session-Ansicht ihr gibt |
| Contract (`adapter-testkit`) | nicht betroffen (PWA) | — |
| E2E | `e2e/specs/session-continuation.spec.ts`, „offline geöffnet: die Session zeigt die Führung …“ (T117.22) | **rot** — steht als `test.fixme("BUG-0486: …")` bis zum Fix |
| E2E | dieselbe Datei, die drei Offline-Fälle aus T117.21 | grün — sie trennen die Verbindung erst unter einer schon offenen Fläche |

Ohne Fix rot müsste ein Unit-Test in `apps/pwa/test/features/session/` für die Ableitung der
Session-Ansicht sein (Datei vorschlagen: `session-tail-derived.test.ts`): gespeicherter Verlauf
einer abgegebenen Quelle, keine Live-Ereignisse → `lead.state === "moved"`, `standVon` die
Hub-Zeit des letzten Ereignisses. Heute ergibt die Ableitung dort `"leading"` und `null`.

## Eingrenzung

`apps/pwa/src/features/session/presentation/session-tail-derived.ts:59-61` — `leadOf(events, record)`
und `lastKnownAt(events)` lesen nur die Live-Ereignisse. Ohne Verbindung bleibt `events` leer;
gezeigt wird der gespeicherte Verlauf (`useTailEvents.ts:136`, `tailEvents` → `shownEvents`), den
die Ableitung nicht sieht. Damit gilt `state: "leading"`, `chain: false`, und `LeadBanner.tsx:26`
gibt `null` zurück; `standVon` ist `null`. `SessionRunStrip.tsx:18` leitet daraus `leadNote` → `null`.
Die T117.21-Fälle sehen das nicht, weil dort die Live-Ereignisse beim Offline-Gang schon im
Zustand stehen.

## Behebung

- **Ursache:** `session-tail-derived.ts:59-61` (vor dem Fix) las Führung und Zeit des Stands nur aus
  den Live-Ereignissen. Ohne Verbindung sind die leer; gezeigt wird der gespeicherte Verlauf des
  Geräts (`shownEvents`), den die Ableitung an anderen Stellen längst benutzt.
- **Änderung:** `leadOf` und `lastKnownAt` bekommen `shownEvents`. Online ist das unverändert — dort
  sind `shownEvents` die Live-Ereignisse.
- **Tests** (28.12.2026):
  - `npx vitest run apps/pwa/test/features/session/session-tail-derived.test.ts` (neu, drei Fälle) —
    ohne Fix 2 rot (die Quelle zeigt „führt“ statt „abgegeben“, das Ziel keine Kette), mit Fix 3/3 grün.
  - `npx playwright test e2e/specs/session-continuation.spec.ts --project=mobile --workers=1 --retries=0 -g offline`
    — der Fall „offline geöffnet: die Session zeigt die Führung …“ (T117.22) ist aus dem `test.fixme`
    befreit; 4 passed (52 s), zusammen mit den drei T117.21-Fällen.
- **Grenzen:** Die übrigen Ableitungen derselben Stelle (Lauf-Fortschritt, Hintergrund-Aktivitäten,
  Fabrik-Link, Workspace) lesen weiter nur die Live-Ereignisse — nicht Teil dieser Akte. Nicht am
  Gerät geprüft.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
- [x] Gemergt mit #1876, ausgerollt am 28.12.2026 mit `1407b4173`. Nicht am Gerät geprüft.
