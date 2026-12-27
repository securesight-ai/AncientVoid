---
id: P0009
title: Pre-Push dauert eine Minute: lint und typecheck rechnen jedes Mal alles neu
status: solved
area: scripts
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0009: Pre-Push dauert eine Minute: lint und typecheck rechnen jedes Mal alles neu

**Suspected cause:** `eslint` und `tsc` laufen ohne Cache über das ganze Repo.

## Attempts

- V1 2026-12-27
  - **Context:** Node 26, lokal, Median aus 5 Läufen; vorher `lint` 42,6 s (unter Last; ruhig 27,8 s), `typecheck` 30,8 s, Pre-Push 53,3 s
  - **Change:** `eslint --cache --cache-strategy content` und `tsc --incremental` (Wurzel und PWA), Cache unter `.cache/` (nicht versioniert, in CI leer)
  - **Why:** beide Schritte sind bei jedem Push Pflicht
  - **Hypothesis:** fast die ganze Zeit ist Neuberechnung unveränderter Dateien
  - **Expected (before the test):** Pre-Push warm höchstens 20 s; kalt höchstens 10 % langsamer; eingebaute Typ- und Lint-Fehler werden weiter gefunden
  - **Result:** 5 Runden im Wechsel: `lint` 22,5 → 2,3 s warm (kalt 22,7), `typecheck` 25,2 → 5,2 s warm (kalt 25,5), Pre-Push warm 12,9 s (vorher 53,3). Mit warmem Cache gefunden: unbenutzte Variable, `debugger`, Grenzverletzung domain → infrastructure, Typfehler (Wurzel und PWA), geänderte Signatur beim unveränderten Importeur
  - **Decision:** adopted
  - **Evidence:** `package.json`, `apps/pwa/package.json`; CI bleibt ohne Cache (frischer Checkout, `.cache/` wird dort nicht gesichert)
