---
id: P0018
title: PWA laedt beim Start alle Seiten mit: 1,75 MB Einstiegsbuendel
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0018: PWA laedt beim Start alle Seiten mit: 1,75 MB Einstiegsbuendel

**Suspected cause:** Seiten, die man selten öffnet (Einstellungen, Automationen, Swarms, Mockups, Release-Notes, Pentest, Medienanalyse), sind statisch eingebunden und werden vor dem ersten Bild mit übersetzt und ausgeführt.

## Attempts

- V1 2026-12-28
  - **Context:** `origin/main`, Vite-Bau; Start der Übersicht in Chromium gegen einen Test-Hub, CPU 4x gedrosselt, ohne Service-Worker, je 9 Läufe: Einstieg 1746 kB, sichtbar nach rund 670 ms, davon 390 ms JavaScript
  - **Change:** diese Seiten per `import()` nachladen und nach dem ersten Bild im Leerlauf vorholen
  - **Why:** rund ein Viertel des Bündels gehört zu selten geöffneten Seiten (Sourcemap)
  - **Hypothesis:** Übersetzen und Ausführen des ungenutzten Codes verzögert den Start
  - **Expected (before the test):** Einstieg mindestens 20 % kleiner und Zeit bis zur Übersicht mindestens 8 % kürzer; sonst verwerfen
  - **Result:** Einstieg 1750 → 1420 kB (−19 %), übertragen 532 → 440 kB. Zeit bis zur Übersicht, paarweise abwechselnd, zweimal 40 Paare: 705 → 657 ms und 735 → 672 ms (Median je Paar −7,7 % und −7,3 %), JavaScript-Zeit rund −10 %. Beide Schwellen knapp verfehlt
  - **Decision:** open: messbar schneller, aber unter der eigenen Schwelle; der Eigentümer entscheidet
  - **Evidence:** Commit auf `perf/pwa-startbuendel`; Blockmessungen waren bei Last 11–21 unbrauchbar, gezählt sind nur die paarweisen
