---
id: BUG-0494
slug: befehle-ueberleben-hub-und-session
status: done
severity: S2
area: server
instance: dev
commit: "d1330b956"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1909"
epic: ""
created: 2026-12-28
reporter: "Nutzer, 28.12.2026 (viele übrig gebliebene Testprozesse)"
---

# BUG-0494 — Laufende Befehle überleben den Hub und das Löschen ihrer Session

## Gesehen

Ein aus dem Befehle-Tab oder mit `!` gestarteter Befehl läuft weiter, wenn der Hub stoppt oder neu startet, und
auch nach dem Löschen seiner Session. Danach lässt er sich in der Oberfläche nicht mehr stoppen.

## Erwartet

Mit dem Hub und mit einer archivierten oder gelöschten Session enden auch ihre Befehle. Das Anhalten einer Session
lässt sie laufen.

## Repro

Voraussetzung: Hub mit dummy-Adapter, ein Projekt mit einem Skript, das nicht von selbst endet.

1. Session anlegen und das Skript im Befehle-Tab starten.
2. Den Hub mit `SIGTERM` stoppen (oder die Session löschen).
3. Die Prozessliste ansehen.

**Ergebnis nach Schritt 3:** Der Befehl und seine Kinder laufen weiter.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Test-Hubs (E2E und Vitest) |
| Commit | d1330b956 |
| Node-Version | 26 |
| Adapter | dummy |
| Repro-Weg | PWA (`e2e/specs/browser-aus-befehlen.spec.ts`) |

## Logs

```text
Nach einem Lauf der Spec: 9× npm run …, 9× node -e …  (Elternprozess systemd --user, Arbeitsordner gelöscht)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/composition-shutdown.test.ts`, `apps/hub/test/features/code/shell-befehle.test.ts` | rot |

## Eingrenzung

`apps/hub/src/features/code/infrastructure/actions.ts`: `ActionRunner` startet jeden Befehl als eigene
Prozessgruppe; weder die Stopp-Liste des Hubs noch Archivieren und Löschen kannten ihn.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
