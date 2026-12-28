---
id: P0020
title: Provider-Seite verwechselt fehlende, veraltete und nicht unterstützte Messwerte
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0020: Provider-Seite verwechselt fehlende, veraltete und nicht unterstützte Messwerte

**Suspected cause:** Die Seite kennt je Anbieter nur einen Satz zum Kontingent. Ein fehlgeschlagener Abruf, eine alte Messung und ein nicht unterstütztes Signal landen im selben oder in einem falschen Satz; Erreichbarkeit, Anmeldung und Modelle fehlen ganz.

## Attempts

- V1 2026-12-28
  - **Context:** `StatusPage.tsx` auf dem Stand nach Paket 5, anonymisierte Fixture mit zwei Konten desselben Programms, gemessener Null, fehlender und alter Messung
  - **Change:** keine, Bestandsaufnahme mit e2e/specs/provider-status.spec.ts
  - **Why:** AC-P128-5 verlangt, dass fehlende Werte nie als Null oder als „nicht unterstützt“ erscheinen.
  - **Hypothesis:** Ein ausgefallener Abruf erscheint als „Kein Kontingent-Signal“, ein abgelaufenes Fenster als aktueller Wert.
  - **Expected (before the test):** mindestens zwei der fünf Fälle falsch beschriftet
  - **Result:** 2 von 5 falsch: Das seit zwei Stunden abgelaufene Fenster steht als „5h 42 %“ wie ein aktueller Wert da, der ausgefallene Abruf als „Kein Kontingent-Signal“. Verbindung, Anmeldung und Modelle zeigt die Seite gar nicht.
  - **Decision:** open
  - **Evidence:** e2e/specs/provider-status.spec.ts
- V2 2026-12-28
  - **Context:** gleiche Fixture
  - **Change:** eine Karte je Anbieter, Konto und Rechner; vier getrennte Angaben (Verbindung, Anmeldung, Modelle, Kontingent), jede mit Quelle, Zeitpunkt und Gültigkeit
  - **Why:** V1
  - **Hypothesis:** Getrennte Angaben mit eigenem Zustand lassen keinen Fall mehr mit einem anderen verwechseln.
  - **Expected (before the test):** alle fünf Fälle unterscheidbar, kein Anbieter verschwindet bei Ausfall einer Quelle, „0 %“ steht nur bei der gemessenen Null
  - **Result:** 5 von 5 unterscheidbar; „0 %“ nur bei der gemessenen Null; mit ausgefallenen Quellen bleiben alle Anbieter stehen, keiner gilt als bereit. Ohne Hub-Verbindung ist keine Angabe mehr „aktuell“.
  - **Decision:** adopted
  - **Evidence:** apps/pwa/test/features/status/provider-facts.test.ts, e2e/specs/provider-status.spec.ts
