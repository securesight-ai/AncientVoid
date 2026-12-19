---
id: BUG-0422
slug: codex-writer
status: fixed
severity: S2
area: server
instance: dev
commit: "2f9da8681"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1462"
epic: "EPIC-P27"
created: 2026-12-19
reporter: "Nutzer"
---

# BUG-0422 — Codex blockiert das Fortsetzen

## Gesehen

19.12.2026 10:47 MEZ, nach Zug 3 meldet das Banner „already has an active writer“.
Ein alter Codex mit eigener Worker-FIFO hält den exklusiven FLOCK im alten
tmux-Server. Nach gezieltem SIGTERM war die Sperre frei.

## Repro

Während eines Codex-Zugs die Verbindung zum tmux-Server verlieren und
dieselbe native ID unter einem neuen Server fortsetzen. Nach dem Fehlstart
blendet InterruptedBanner bei error die Fortsetzung aus. SessionResume
akzeptiert bisher nur interrupted und versucht nach Fehlern einen zweiten Start.

## Erwartet

Nur auf ausdrückliche Entscheidung die alte Generation prüfen und die native
Bindung erhalten. Fremde, aktuelle oder kürzlich aktive Worker schützen.

## Prüfung

Der Handy-Test in `interrupted-session.spec.ts` provoziert den Writer-Fehler,
prüft die Bestätigung und die Ablehnung für einen anderen Adapter.
`codex-writer.test.ts` prüft die Abgrenzung der Worker-Generationen.
