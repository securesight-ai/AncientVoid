---
id: BUG-0401
slug: main-sync-tick-ablehnung-beendet-hub
status: open
severity: S2
area: workspace
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1324"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0401 — Main-Abgleich-Scheduler: unbehandelte Ablehnung beendet den Hub

## Gesehen

`void this.tick()` ohne `catch`. (a) Ein werfendes `settingsFor` führt zu
`unhandledRejection` auf Prozessebene; ohne Handler endet der Prozess mit
Exit 1. (b) Realistisch: das echte `mainSyncApply` für eine Session, die
zwischen `candidates()` und `apply()` nicht mehr live ist, wirft „Session nicht
gefunden oder nicht live“ — ebenfalls unbehandelt. Beim Start des Hubs wird der
Takt nachgeholt (`boot-lifecycle.ts:37`): eine dauerhafte Ursache wird zur
Neustartschleife.

## Erwartet

Ein ablehnender Takt wird gemeldet (Warnung mit Session-ID und Grund) und
beendet den Hub nicht.

## Repro

Einheit am Scheduler; ein Listener auf `process.unhandledRejection` zählt.

1. Scheduler-Einheit aufsetzen (wie `main-sync-scheduler.test.ts`) und einen Listener auf `process.unhandledRejection` hängen.
2. Fall a: `settingsFor` so ersetzen, dass es mit `Error("boom: settingsFor")` ablehnt; einen fälligen Takt auslösen.
3. Fall b: das echte `mainSyncApply` verwenden und die Session zwischen `candidates()` und `apply()` nicht mehr live machen; Takt auslösen.
4. Unbehandelte Ablehnungen je Fall zählen.

**Ergebnis nach Schritt 4:** Fall a: eine unbehandelte Ablehnung
`Error: boom: settingsFor`. Fall b: eine unbehandelte Ablehnung
`Error: Session nicht gefunden oder nicht live`.

**Häufigkeit:** immer, sobald eine der beiden Ablehnungen auftritt

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Einheitstest, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Einheit (Scheduler) |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
[H6 a] unhandledRejection ×1: Error: boom: settingsFor
[H6 b] unhandledRejection ×1: Error: Session nicht gefunden oder nicht live; fetch=1
```

**Grenze:** Der Absturz eines echten Hubs nicht Ende-zu-Ende gefahren; belegt
sind Einheitstest und Nodes Voreinstellung (Exit 1).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/features/workspace/main-sync-scheduler.test.ts` | grün; kein Fall „Takt lehnt ab“ |

Ohne Fix rot müsste ein Test neben den Scheduler-Tests
(`apps/hub/test/features/workspace/main-sync-scheduler.test.ts`) — beide Fälle
„keine unbehandelte Ablehnung“. Verwandt: BUG-0224 (Meldungsflut).

## Eingrenzung

`apps/hub`, `apps/hub/src/features/workspace/application/main-sync-scheduler.ts:91`
und `:103` (`void this.tick()` und `.finally` ohne `catch`), `:119`
(`settingsFor` ungeschützt), `:211` (`apply` ungeschützt); ausgelöst von
`apps/hub/src/features/sessions/application/session-main-sync.ts:27` und `:109`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
