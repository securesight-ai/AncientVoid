---
id: P0025
title: Tests rot auf diesem Rechner oder unter Last wegen Umgebung und fester Fristen
status: solved
area: tests
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0025: Tests rot auf diesem Rechner oder unter Last wegen Umgebung und fester Fristen

**Suspected cause:** Die Tests hängen an der Umgebung (globale Git-Konfiguration) und an festen Fristen, nicht am Produkt.

## Attempts

- V1 2026-12-28
  - **Context:** main nach PR #1915, dieser Rechner (globaler Pre-Commit-Hook mit gitleaks)
  - **Change:** `skill-curate.test.mjs` ohne globale und System-Git-Konfiguration
  - **Why:** `git commit` im Wegwerf-Repo scheiterte; gitleaks meldet drei Treffer in der kopierten Doku
  - **Hypothesis:** der Hook des Rechners, nicht das Skript
  - **Expected (before the test):** 12 von 12 grün (vorher 9)
  - **Result:** 12 von 12
  - **Decision:** adopted
  - **Evidence:** `scripts/skill-curate.test.mjs`
- V2 2026-12-28
  - **Context:** Playwright, 4 Worker, `session-continuation.spec.ts` „A→B→A“
  - **Change:** Kartenmenü neu öffnen, wenn es vor dem Klick verschwunden ist
  - **Why:** im Fehlerbild ist das Menü zu; die Karte wechselt die Gruppe und wird neu eingehängt (vgl. BUG-0465)
  - **Hypothesis:** wie oben
  - **Expected (before the test):** 0 Fehlschläge in mindestens 30 Läufen (vorher 3 von 30)
  - **Result:** 0 von 45
  - **Decision:** adopted
  - **Evidence:** `e2e/specs/session-continuation.spec.ts`
- V3 2026-12-28
  - **Context:** `proposal-dialog.test.tsx`, doppelt so viele Rechenschleifen wie Kerne
  - **Change:** `settle()` wartet 30 Takte zu 0 ms statt 15 ms
  - **Why:** die Kette aus Effekt, Antwort und Zeichnen sind 0-ms-Takte; eine Frist läuft unter Last vorher ab
  - **Hypothesis:** wie oben
  - **Expected (before the test):** 0 Fehlschläge in 15 Läufen (vorher 2 von 10)
  - **Result:** 0 von 15
  - **Decision:** adopted
  - **Evidence:** `apps/pwa/test/features/access/proposal-dialog.test.tsx`

## Nicht geändert

- `media-hub.spec.ts:56` war vorher rot und ist auf heutigem main grün.
- `3d-tiefe.spec.ts:78` reißt unter vier parallelen Workern gelegentlich die 200 ms (1 von 12, 252 ms). Es ist eine
  Messlatte für lokale Hardware; die Grenze bleibt.
