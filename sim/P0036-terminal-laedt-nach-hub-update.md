---
id: P0036
title: Terminal lädt nach Hub-Update nicht: alter Chunk kommt als index.html zurück
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0036: Terminal lädt nach Hub-Update nicht: alter Chunk kommt als index.html zurück

**Suspected cause:** Seit T113.8 (ade6a503b) lädt die PWA das Terminal als eigenen Chunk erst beim Öffnen. Ein Tab, der vor einem Rollout geladen wurde, fragt nach dem Update den alten Dateinamen `assets/TerminalPage-<alter Hash>.js` an. Die Datei gibt es nicht mehr; `setNotFoundHandler` in `apps/hub/src/composition/app-static.ts` antwortet mit `index.html` (200, text/html). Der Modul-Import scheitert am MIME-Typ, `TerminalEntry.tsx` zeigt `terminal.load_failed`. Der Service Worker (`networkFirstShell`) legt diese HTML-Antwort zusätzlich unter der Asset-URL in den Cache, weil sie `ok` ist. Ein Terminal, das nie geöffnet wurde, fehlt außerdem offline.

## Attempts

- V1 2026-12-28
  - **Context:** Live-Hub :7373 auf 07181401e, Uptime 872 s (kurz vorher neu gestartet)
  - **Change:** keine, Bestandsaufnahme mit `curl` gegen einen nicht vorhandenen Chunk-Namen
  - **Why:** Meldung des Menschen: Terminal muss regelmäßig neu geladen werden
  - **Hypothesis:** Ein veralteter Chunk-Pfad kommt nicht als 404, sondern als index.html zurück
  - **Expected (before the test):** `GET /assets/TerminalPage-ALTERHASH.js` liefert 200 mit `text/html`
  - **Result:** 200 `text/html; charset=utf-8`, wie erwartet
  - **Decision:** open (Fix noch nicht gebaut)
  - **Evidence:** curl gegen 127.0.0.1:7373; `apps/hub/src/composition/app-static.ts`, `apps/pwa/src/features/terminal/presentation/TerminalEntry.tsx`, `apps/pwa/public/sw.js`

- V2 2026-12-28
  - **Context:** Branch fix/terminal-chunk-nach-update, E2E-Test-Hub (Playwright, desktop und mobile)
  - **Change:** Hub 404 für fehlende /assets/*; SW ohne HTML unter Asset-Adressen, bei 404 die gecachte Fassung, Cache v7; Terminal im Leerlauf vorladen (`app/preload-terminal.ts`, requestIdleCallback, spätestens 3 s). Ein erster Entwurf lud bei Fehlschlag einmal selbst neu (Sperre über sessionStorage); verworfen, weil `presentation/` laut check:architektur (N19, N25) kein sessionStorage und keine weiteren Promise-Ketten haben darf und der Fall ohnehin durch Vorladen, SW und 404 abgedeckt ist
  - **Why:** V1
  - **Hypothesis:** Ist das Terminal vor dem Update im Speicher, braucht ein alter Tab die gelöschte Datei nicht mehr
  - **Expected (before the test):** neuer E2E-Fall „Tab von vor dem Hub-Update“ rot ohne Vorladen, grün mit; 404-Unit-Test grün
  - **Result:** wie erwartet: ohne Vorladen 1 von 1 rot, mit Vorladen 4 von 4 grün (beide Fälle, beide Ansichten); app-compression.test.ts 4 von 4
  - **Decision:** adopted
  - **Evidence:** e2e/specs/terminal.spec.ts, apps/hub/test/app-compression.test.ts, Branch fix/terminal-chunk-nach-update (PR #1971)

<!-- Next attempt; replace this comment with it:
- V1 YYYY-MM-DD
  - **Context:** <model, tool, data>
  - **Change:** <what exactly>
  - **Why:** <the reason for trying>
  - **Hypothesis:** <the cause this test checks>
  - **Expected (before the test):** <a checkable outcome, ideally a number>
  - **Result:** <only after the test>
  - **Decision:** <adopted / rejected / open>
  - **Evidence:** <file, commit or measurement>
-->
