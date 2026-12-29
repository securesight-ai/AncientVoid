---
id: BUG-0515
slug: chat-einstiege-fehlen-bis-neuladen
status: done
severity: S3
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/2009"
epic: ""
created: 2026-12-29
reporter: "Meldung „Chat-Knöpfe am PC nicht mehr zu sehen“ (sim/P0052); beim Eingrenzen reproduziert"
---

# BUG-0515 — Chat-Einstiege bleiben nach einem gescheiterten Profil-Abruf bis zum Neuladen weg

## Gesehen

Die drei Chat-Einstiege (Kopfzeile der Übersicht, Knopf in der Seitenleiste, Blase im Kachel-Kopf)
fehlen, wenn der Abruf von `/api/chat/profile` beim Start der Seite einmal scheitert. Sie kommen
ohne Neuladen nicht zurück, auch wenn der Weg längst frei ist.

## Erwartet

Ein gescheiterter Abruf heißt „noch nicht bekannt“, nicht „kein Chat“. Die Einstiege erscheinen,
sobald ein späterer Abruf die Antwort bekommt.

## Repro

Voraussetzung: Hub mit Chat (`enabled: true`), PWA am PC (1280 px und breiter), Sitzung geöffnet.

1. In der Browser-Konsole `GET /api/chat/profile` blockieren (Playwright: `context.route("**/api/chat/profile", r => r.abort())`).
2. Sitzung öffnen und die Seite neu laden.
3. Blase im Kachel-Kopf, Blase in der Kopfzeile und „Chat in eigenem Fenster öffnen“ in der Seitenleiste zählen.
4. Blockade aufheben, zwischen Übersicht und Sitzung wechseln, das Fenster verlassen und zurückkehren.
5. Seite neu laden.

**Ergebnis nach Schritt 3:** 0 von 3 Einstiegen, 2 fehlgeschlagene Abrufe im Netz.
**Nach Schritt 4:** weiter 0 von 3, kein neuer Abruf. **Nach Schritt 5:** 3 von 3, 2 Antworten mit 200.

**Häufigkeit:** immer, sobald der Abruf beim Start scheitert

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), E2E-Hub |
| Commit | `c88dee62d` (Live-Stand `e998acfbd` hat dieselben Dateien) |
| Repro-Weg | PWA (Playwright, Chromium) |

## Logs

Protokoll der Messung (sim/P0052, V7), Netzereignisse der Seite:

```text
START start-blockiert: kopfzeile 0, kachel 0, leiste 0 | Netz: FEHLER net::ERR_FAILED, FEHLER net::ERR_FAILED
START freigegeben-nach-navigation: kopfzeile 0, kachel 0, leiste 0 | Netz: kein Abruf
START nach-neuladen: kopfzeile 1, kachel 1, leiste 1 | Netz: ANTWORT 200, ANTWORT 200
```

## Ursache

`apps/pwa/src/features/chat/infrastructure/profile-api.ts:19` — `catch { return null; }` machte
jeden Fehler zu „kein Chat“. `useChatSurface` (`app/ChatView.tsx`) lädt nur bei einem Wechsel von
`ready`, `SessionChatEntry` (`app/SessionChatEntry.tsx`) nur beim Einhängen: nichts fragt erneut.

Ob das die Meldung am PC war, ist nicht belegt. Das Hub-Journal zeigt keinen Profil-Abruf des PC,
der fehlschlug; ein Abruf, der im Browser scheitert, erreicht das Journal nie.

## Fix

- `profile()` wirft bei Netz, 401 und 5xx; `null` nur, wenn der Hub ohne Chat antwortet (404, 501).
- `useChatStatus` (neu, `app/ChatView.tsx`) ist der eine Zustand für Kopfzeile, Seitenleiste und
  Kachel: „unbekannt“ statt „aus“, einmalige Wiederholung nach 2 s, sonst bei Fokus, Netz und
  Sichtbarkeit des Fensters.
- Die Chat-Fläche behält ihr ehrliches „kein Chat“ (`wire-chat.ts` fängt den Fehler).

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/pwa/test/app/chat-surface.test.ts apps/pwa/test/features/chat/start.test.ts` | 3 von 13 rot |
| E2E | `npx playwright test e2e/specs/chat-fenster.spec.ts --project=desktop` | Fall „nach einem gescheiterten Profil-Abruf …“ neu |

## Eingrenzung

`apps/pwa`: `features/chat/infrastructure/profile-api.ts`, `app/ChatView.tsx`, `app/SessionChatEntry.tsx`, `app/wire-chat.ts`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
