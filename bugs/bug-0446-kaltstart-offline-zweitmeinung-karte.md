---
id: BUG-0446
slug: kaltstart-offline-zweitmeinung-karte
status: done
severity: S3
area: pwa
instance: dev
commit: "bb77adfc8"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1704"
epic: "EPIC-P117"
created: 2026-12-23
reporter: "Agent, 23.12.2026 (EPIC-P117 T117.22 — die offline geöffnete Fläche im Lauf mit Service Worker)"
---

# BUG-0446 — Kaltstart ohne Verbindung: die Karte der Zweitmeinung fehlt

## Gesehen

Die PWA wird ohne Verbindung neu geladen (Hülle aus dem Service-Worker-Cache) und die Quelle
einer Zweitmeinung geöffnet. Der Chat steht aus dem gespeicherten Verlauf, die Aktion
„Zweitmeinung anfragen“ ist da — aber die Karte der Zweitmeinung fehlt: kein Zustand
(„Gestartet“), kein „Zuletzt gespeicherter Stand von …“, kein gesperrter „Auftrag abbrechen“.
Ist die App dagegen schon offen, wenn die Verbindung ausfällt, zeigt dieselbe offline geöffnete
Session die Karte mit Zustand, Zeit und gesperrtem Abbruch.

## Erwartet

ADR-0155 §5 (K10): die PWA zeigt bei der Zweitmeinung den letzten Stand mit Zeitstempel und
sperrt den Versand ohne Verbindung — auch wenn die Seite ohne Verbindung startet. Die Ereignisse
der Zweitmeinung liegen auf dem Gerät (`session.second_opinion` im gespeicherten Verlauf der
Quelle).

## Repro

Voraussetzung: E2E-Hub der Playwright-Suite, PWA im Chromium mit Service Worker
(`serviceWorkers: "allow"`). Weg: PWA.

1. Session mit Adapter `claude` anlegen („Prüfe die Suche SO_TRAEGE“), die erste Antwort abwarten,
   die Session im Browser öffnen.
2. `navigator.serviceWorker.ready` abwarten, Seite neu laden. An der Antwort „Zweitmeinung
   anfragen“ → Ziel `claude` → „Vorschau“ → „Senden“. Die Karte zeigt „Gestartet“.
3. Verbindung trennen (`context.setOffline(true)`), Seite neu laden.

**Ergebnis nach Schritt 3:** die Antwort „Antwort auf: Prüfe die Suche SO_TRAEGE · Claude …“ ist
sichtbar, daneben „Gespeicherter Stand vom … — offline“ und „Offline — Senden ist gesperrt, dein
Entwurf bleibt.“; `[data-testid=second-opinion-card]` fehlt.

**Häufigkeit:** immer (zwei Läufe im Projekt `mobile`).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub der Playwright-Suite, Projekt `alpha`) |
| Commit | `49b47153f` (origin/main, 23.12.2026; PWA-Code unverändert zu `bb77adfc8`) |
| Node-Version | 26.13.1 |
| Adapter | claude (Stand-in `e2e/support/bin/claude`) |
| Repro-Weg | PWA — Playwright Chromium, Projekt `mobile` |

## Logs

Rotlauf des E2E-Falls, 23.12.2026 12:13 UTC (gekürzt):

```text
› … offline neu geladen: die Session zeigt die Karte mit letztem Stand und Zeitstempel, Abbruch und Dialog sind gesperrt
  Error: expect(locator).toHaveAttribute(expected) failed
  Locator: locator('.event.assistant').first().getByTestId('second-opinion-card')
  Expected: "gestartet"
  Error: element(s) not found
```

Seitenabzug nach dem Scheitern (gekürzt):

```text
button "Daten vom 23.12.2026, 13:13:30 (offline) — tippen für Neu laden"
text:   Gespeicherter Stand vom 23.12.2026, 13:13:32 — offline Offline — Senden ist gesperrt, dein Entwurf bleibt.
paragraph: "Antwort auf: Prüfe die Suche SO_TRAEGE · Claude claude-sonnet-5"
button "Zweitmeinung anfragen"
button "Senden" [disabled]
```

Wegwerf-Sonde (nicht committet), 23.12.2026 11:55 UTC — derselbe Auftrag, einmal mit offener
App, einmal nach Neuladen offline (gekürzt):

```text
Session offline geöffnet (App offen):   second-opinion-card ["Gestartet claude · Standardmodell · 12:55 Zuletzt gespeicherter Stand von 12:55:37 Auftrag abbrechen"]
                                        data-state "gestartet"  Auftrag abbrechen: disabled
Session nach Neuladen offline:          second-opinion-card []   data-state []
gespeicherter Verlauf der Quelle:       14 Ereignisse, Ende "session.second_opinion","session.second_opinion"
```

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/session/use-forms.test.ts` (Formular und Karte der Zweitmeinung) | grün — läuft gegen eine Attrappe des Stands (`secondOpinionStand` als `vi.fn`); `second-opinion-store.ts` selbst hat keinen Test |
| Contract (`adapter-testkit`) | nicht betroffen (PWA) | — |
| E2E | `e2e/specs/second-opinion.spec.ts`, „offline neu geladen: die Session zeigt die Karte mit letztem Stand und Zeitstempel …“ (T117.22) | **rot** — steht als `test.fixme("BUG-0446: …")` bis zum Fix |
| E2E | dieselbe Datei, „offline geöffnet: die Übersicht kommt aus dem Cache …“ (T117.22) | grün — App offen, die Karte steht mit Zeit; nur das Neuladen verliert sie |
| E2E | dieselbe Datei, „offline: letzter Stand mit Zeitstempel, Senden und Abbruch gesperrt …“ (T117.21) | grün — Verbindung fällt unter offener Fläche |

Ohne Fix rot müsste ein Unit-Test bei `apps/pwa/test/features/session/` für den Stand der
Zweitmeinung sein (Datei vorschlagen: `second-opinion-store.test.ts`): ein frischer Seitenzustand
ohne Verbindung und ein gespeicherter Verlauf mit `session.second_opinion`-Ereignissen müssen
einen lesbaren Stand ergeben. Ob der Weg dafür in den Service-Worker-Cache gehört oder der Stand
auf dem Gerät persistiert wird, ist die Entscheidung des Fixes.

## Eingrenzung

`apps/pwa/src/features/session/infrastructure/second-opinion-store.ts:23` — der Stand je Session
lebt nur im Speicher der Seite (`new Map`); nach einem Neuladen ist er leer. `laden()` liest
`GET /api/sessions/:id/second-opinion`; der Weg fehlt in `CACHEABLE_API_PATTERNS`
(`apps/pwa/public/sw.js:118-132`), ohne Verbindung antwortet der Worker mit 503. `SecondOpinionCard.tsx:17`
(`if (!link) return null`) rendert dann nichts — auch nicht den vorhandenen Satz „Offline — kein
Stand dieser Zweitmeinung vorhanden.“.

## Behebung

Ursache — zwei Stellen, derselbe Weg (`GET /api/sessions/:id/second-opinion` beim Start ohne Verbindung):

- `apps/pwa/public/sw.js:118-132` — der Weg fehlte in `CACHEABLE_API_PATTERNS`. Der Worker lagert nur dort
  ein, was die Liste nennt; ohne Verbindung fand er zur Projektion nichts und antwortete 503.
- `apps/pwa/src/features/session/infrastructure/second-opinion-store.ts:44` — der Zeitpunkt des Stands war
  immer die Uhr des Geräts beim Lesen (`new Date()`). Aus dem Cache gelesen hätte „Zuletzt gespeicherter
  Stand von …“ den Moment des Neuladens genannt, nicht den der Speicherung (K10: die Zeit gehört zum Stand).
- `SecondOpinionCard.tsx:17` (`if (!link) return null`) war nur die Folge: ohne Link keine Karte.

Entscheidung: der Stand gehört in den Cache des Service Workers, nicht in eine zweite Faltung der
`session.second_opinion`-Ereignisse in der PWA — der Worker ist der eine Weg, über den eine ohne Verbindung
geöffnete Fläche ihre Projektionen bekommt (T8.2, EPIC-P99); die Projektion rechnet weiter allein der Hub.

Änderung:

- `sw.js`: `^\/api\/sessions\/[^/]+\/second-opinion$` in `CACHEABLE_API_PATTERNS` — nur das Lesen (GET);
  Vorschau, Versand und Abbruch sind POST und bleiben draußen.
- `ports.ts` / `api.ts`: `secondOpinionLinks` liest über `stamped` (der bestehende K10-Weg der Session-HTTP)
  und trägt `cachedAt` — die Speicherzeit, die der Worker beim Antworten aus dem Cache setzt.
- `second-opinion-store.ts`: `fetchedAt = cachedAt ?? now` — eine gespeicherte Antwort gehört zu ihrer
  Speicherzeit, eine frische zur Zeit des Lesens wie bisher.
- `e2e/specs/second-opinion.spec.ts`: der Fall „offline neu geladen …“ ist aus dem `test.fixme` befreit,
  wartet vorher ausdrücklich auf die Projektion im Worker-Cache (`apiCached`) und prüft wie sein Nachbar,
  dass die gezeigte Zeit nicht später ist als der Offline-Gang.

Tests:

| Test | Ohne Fix | Mit Fix |
|---|---|---|
| `apps/pwa/test/public-sw.test.ts` „ein unter dem Worker gelesener Stand kommt ohne Verbindung zurück …“ — der echte Worker mit einem Cache, der nur zurückgibt, was er eingelagert hat | rot: `expected 503 to be 200` | grün |
| `apps/pwa/test/features/session/second-opinion-store.test.ts` (neu) „eine vom Service Worker gespeicherte Antwort ergibt den Stand mit der Zeit ihrer Speicherung“ — echter HTTP-Client und Store, `fetch` durch eine gespeicherte Antwort ersetzt | rot: `fetchedAt` war `2026-12-27T20:00:56.293Z` (Uhr des Geräts) statt `2026-12-23T12:55:37.000Z` | grün |
| `e2e/specs/second-opinion.spec.ts` „offline neu geladen …“ (`--project=mobile`) | rot an der Vorbedingung `apiCached`: der Weg liegt in keinem Cache | grün, `--repeat-each=3` 3/3 |
| `e2e/specs/second-opinion.spec.ts` „offline geöffnet: die Übersicht kommt aus dem Cache …“ und „offline: letzter Stand mit Zeitstempel …“ (T117.21) | — (Nachbarn, unverändert grün; ihre Zeitregel prüft jetzt `zeitDesStands`) | grün |

```text
npx vitest run apps/pwa/test/public-sw.test.ts apps/pwa/test/features/session/second-opinion-store.test.ts
  ohne Fix: 2 failed (503 statt 200; fetchedAt = Uhr des Geräts)   mit Fix: 12 passed
npx vitest run apps/pwa/test/features/session/session-client.test.ts apps/pwa/test/features/session/use-forms.test.ts apps/pwa/test/features/session/second-opinion-at-message.test.ts
  mit Fix: 41 passed (5 Dateien, zusammen mit den beiden oben)
npx playwright test e2e/specs/second-opinion.spec.ts --project=mobile --workers=1 --retries 0 -g offline
  mit Fix: 3 passed (46,6 s) — T117.21 und beide T117.22-Fälle
npm run lint / npm run typecheck: grün
```

Belege: Kaltstart ohne Verbindung liest die Projektion aus dem Worker-Cache; die Karte steht mit
„Gestartet claude · Standardmodell“, „Zuletzt gespeicherter Stand von …“ (Speicherzeit, nicht später als der
Offline-Gang) und gesperrtem „Auftrag abbrechen“; der Dialog sperrt Vorschau und Senden (E2E, 3/3).
Ist die App offen, wenn die Verbindung ausfällt, antwortet der Worker jetzt ebenfalls aus dem Cache statt mit
503; [INFERENCE] aus Worker- und Store-Test: der Fehlerhinweis „Stand der Zweitmeinung nicht lesbar: offline“
entfällt dort, der Stand steht mit seiner Speicherzeit, und die globale Markierung „Daten vom … (offline)“
sagt weiter, dass die Antwort gespeichert ist.

Grenzen:

- Die Projektion muss vorher unter dem Service Worker online gelesen worden sein (die Karte pollt alle 2,5 s,
  solange ein Auftrag offen ist — das füllt den Cache). Nie gelesen → weiterhin 503 und ohne Karte; die
  gespeicherten `session.second_opinion`-Ereignisse im Verlauf werden nicht gefaltet (bewusst, siehe Entscheidung).
- Der gespeicherte Stand ist der der letzten Lesung: endet der Auftrag, nachdem die Karte zuletzt las, zeigt
  der Kaltstart „Gestartet“ mit dieser Zeit — ehrlich als gespeicherter Stand, online liest die Karte neu.
- Sitzt die Quelle an einem fremden Host (`/api/hosts/…`), lagert der Worker wie bei allen Session-Lesungen
  nicht ein — unverändert.
- Nicht am Gerät geprüft; [INFERENCE] aus dem Worker-Verhalten, dass die Markierung `X-AncientVoid-Cached-At`
  auf Android Chrome genauso gesetzt wird wie im Chromium der Suite.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
- [x] Gemergt mit #1879, ausgerollt am 28.12.2026 mit `1407b4173`. Nicht am Gerät geprüft.
