---
id: BUG-0320
slug: geheimnisse-im-klartext-im-journal
status: done
severity: S1
area: server
instance: dev
commit: "3dffa501"
forge: "https://github.com/securesight-ai/AncientVoid/issues/607"
epic: ""
created: 2026-12-01
reporter: human
---

# BUG-0320 — Passwörter stehen im Klartext in den Ablagen des Hubs

## Gesehen

Ein in einer Nachricht genanntes Passwort stand unverändert im Ereignisverlauf,
in Blobs, im Suchindex und tausendfach im Terminal-Log des Workers.

## Erwartet

Der Harness bekommt die Nachricht wie getippt. Keine Datei, die der Hub
schreibt, behält ein Passwort oder einen Schlüssel im Klartext.

## Repro

1. Session starten, Auftrag: `Sudo pw ist temporär <erfundener Wert>`.
2. Den Agenten den Wert in einem Befehl verwenden lassen.
3. Im Datenordner nach dem Wert suchen.

**Ergebnis nach Schritt 3:** Treffer in `events.jsonl`, `hub.db` und
`workers/*.log`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `3dffa501` |
| Adapter | alle (Ablage ist gemeinsam) |
| Repro-Weg | Test `secrets-at-rest.test.ts` |

## Logs

Kein Auszug: der Befund ist das Geheimnis selbst.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/contracts/test/observability/secrets.test.ts` | nicht vorhanden |
| Integration | `packages/core/test/modules/sessions/secrets-at-rest.test.ts`, `packages/workers/test/tmux.test.ts` | rot |

## Eingrenzung

`packages/core/src/platform/eventstore.ts` (`append`, `writeBlob`) und
`packages/workers/src/tmux.ts` (`pipe-pane` in die Log-Datei) schrieben Inhalte
ungeprüft. Geschwärzt wurde allein der Übergabetext.

## Fix

Gemeinsame Erkennung in `@ancientvoid/contracts`, angewandt an jeder
Schreibstelle. Entscheidung und Grenzen: [ADR-0136](../docs/adr/0136-geheimnisse-nicht-ablegen.md).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
