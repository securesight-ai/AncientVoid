# Stand

## Laufzeit von Tests und CI (27.12.2026)

| Was | vorher | nachher | Nachweis |
|---|---|---|---|
| PR nach main mit E2E: Wartezeit (Median) | 36 min | unter 3 min (2 PRs) | `sim/P0007`, ADR-0169 |
| Architektur-Guards (`check:architektur`, `-note1`) | 11,2 s, 7,9 s | 7,6 s, 4,7 s | `sim/P0008` |
| Pre-Push (lint, typecheck) mit warmem Cache | 53 s | 13 s | `sim/P0009` |
| Test-Hub-Start je E2E-Test (Median, Platte) | 2,0 s | 1,35 s | `sim/P0012` |

Verworfen: `TMPDIR` im RAM für Vitest in CI (4 %, `sim/P0013`), Trace und Video im Nightly aus (`sim/P0014`).
Mehr E2E-Worker im Nightly ist nicht gemessen; der Nightly ist der einzige E2E-Lauf für main, deshalb nicht angefasst.

## Offen

- E2E läuft für main nur noch im Nightly (zweimal täglich). Ein roter Nightly braucht jemanden, der ihn liest.
- Wackelige Specs, lokal unter Wiederholung meist rot, mit altem wie neuem Aufbau: `querformat.spec.ts:119`,
  `session.spec.ts:133`; seltener `session-continuation.spec.ts:82`.
- PRs nach main fahren nur `vitest --changed`; Ratchet-Brüche können so auf main landen (27.12.: #1859).
  Das Label `ci-voll` fährt die volle schnelle Suite.

## Arbeitsplatz P128 (28.12.2026)

Varianten und Kürzel sind gewählt (EPIC-P128, „Entschieden“). Neu im Plan: die ganze Übersicht auf mehreren Bildschirmen
(T128.16 bis T128.19). Entwürfe: `sim/P0015`, Kürzel: `sim/P0016`. Code ist nicht geändert. Umsetzung in sechs Paketen,
als Nächstes Paket 1 (T128.1, T128.9, T128.3, T128.2).
