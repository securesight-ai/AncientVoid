# Stand

## Laufzeit und Last (28.12.2026)

| Was | vorher | nachher | Nachweis |
|---|---|---|---|
| Laufender Hub: Hauptthread beschäftigt, 60 s Profil | 58 % | 15 % | `sim/P0017` |
| PR nach main mit E2E: Wartezeit (Median) | 36 min | unter 3 min | `sim/P0007`, ADR-0169 |
| Architektur-Guards (`check:architektur`, `-note1`) | 11,2 s, 7,9 s | 7,6 s, 4,7 s | `sim/P0008` |
| Pre-Push (lint, typecheck) mit warmem Cache | 53 s | 13 s | `sim/P0009` |
| Test-Hub-Start je E2E-Test (Median, Platte) | 2,0 s | 1,35 s | `sim/P0012` |

Verworfen: `TMPDIR` im RAM für Vitest in CI (4 %, `sim/P0013`), Trace und Video im Nightly aus (`sim/P0014`),
Vorlage für die Testwelten der Dark-Loop-Tests (Aufbau höchstens 12 % der `git`-Aufrufe der größten Datei).
Mehr E2E-Worker im Nightly ist nicht gemessen.

## Offen

- PR #1889 (Entwurf): Startbündel der PWA −19 %, Start rund 7 % schneller, knapp unter der eigenen Schwelle
  (`sim/P0018` auf dem Zweig). Entscheidung beim Eigentümer.
- E2E läuft für main nur noch im Nightly. Ein Hänger in #1889 fiel erst im vollen E2E-Lauf auf, nicht in Unit-Tests.
  Ein roter Nightly braucht jemanden, der ihn liest.
- Im Hub-Profil bleiben `tmux list-sessions` und die `git`-Messung des Arbeitsstands die größten Posten, bei 15 % Last.
- `session-continuation.spec.ts:82` ist lokal unter Wiederholung gelegentlich rot. `proposal-dialog.test.tsx` wackelt
  unter Last.
- PRs nach main fahren nur `vitest --changed`; Ratchet-Brüche können so auf main landen. `ci-voll` fährt alles.

## Arbeitsplatz P128 (28.12.2026)

In Umsetzung, sechs Pakete laut EPIC-P128. Fertig sind Paket 1 bis 5: Öffnen im zuletzt gewählten Fenster mit Tausch, das
Sessions-Modal, die Vorgabe der Seitenleiste, der Würfel überall, der Hintergrund mit Schaltern, weitere Bildschirme
Kürzel lernen und Befehl sprechen sowie Terminal, Dateieditor und Notizen (`sim/P0002`, `sim/P0003`).
Als Nächstes Paket 6 (Provider und Automationen).
Offen am Gerät: T000.82 bis T000.85, darunter K2 mit drei Bildschirmen und K6 beim Befehl.
Entwürfe: `sim/P0015`, Kürzel: `sim/P0016`.
