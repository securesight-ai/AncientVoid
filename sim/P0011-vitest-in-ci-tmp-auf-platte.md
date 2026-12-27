---
id: P0011
title: Vitest in CI schreibt Temporäres auf die Platte und wartet auf fsync
status: open
area: ci
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0011: Vitest in CI schreibt Temporäres auf die Platte und wartet auf fsync

**Suspected cause:** `TMPDIR` liegt auf dem Runner auf der Platte; Tests legen viele SQLite-Datenbanken und Git-Repos an und warten auf fsync.

## Attempts

- V1 2026-12-27
  - **Context:** GitHub-Runner `ubuntu-latest`, Job `verify`, volle schnelle Suite (`ci-voll`), je 3 Läufe; lokal gemessen: auf btrfs 141,7 s, auf tmpfs 101,9 s
  - **Change:** `TMPDIR=/dev/shm/av-test` nur für den Testbefehl
  - **Why:** billigste Änderung mit großem lokalem Effekt
  - **Hypothesis:** fsync und Plattenschreiben kosten auch auf dem Runner spürbar Zeit
  - **Expected (before the test):** Vitest-Dauer im Median mindestens 10 % kürzer, gleiche Testzahl, keine neuen Fehler; sonst verwerfen
  - **Result:** offen
  - **Decision:** open
  - **Evidence:** offen
