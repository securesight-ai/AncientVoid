---
id: BUG-0401
slug: main-sync-tick-ablehnung-beendet-hub
status: done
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

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/features/workspace/application/main-sync-scheduler.ts` —
`tick()` hängt an `runDueProjects()` nur `.finally`, kein `.catch`, während Timer
und Hub-Start `void tick()` aufrufen: jede Ablehnung aus dem Takt wird auf
Prozessebene unbehandelt. Geschützt war nichts: `settingsFor` (ungeschützt je
Projekt), `candidates()`, und `apply` im auto-merge-Pfad — das echte
`mainSyncApply` wirft „Session nicht gefunden oder nicht live“ für eine Session,
die seit `candidates()` beendet wurde.

**Änderung:**

- `tick()` verspricht „leistet nie eine Ablehnung“: was aus dem Takt durchschlägt,
  wird über `deps.warn` gemeldet (`main-sync: Takt abgebrochen` mit Fehlertext),
  Takt und Timer laufen weiter.
- `settingsFor` je Projekt abgefangen: Projekt wird übersprungen (bleibt fällig),
  Warnung mit `projectPath` und Fehler; die anderen Projekte laufen weiter.
- `apply` im auto-merge-Pfad: Ablehnung für eine nicht mehr live Session (nicht
  mehr in `candidates()`) ist ein veralteter Kandidat — keine Meldung, kein Fehler
  (`gone`). Für eine weiter lebende Session: eine `failed`-Meldung mit Session,
  Projekt und Fehlertext, entprellt über den vorhandenen BUG-0224-Mechanismus.
- `warn` als Dep; Production verkabelt den Hub-Logger
  (`composition/main-sync.ts`, `boot-services.ts`).

**Test** (`apps/hub/test/features/workspace/main-sync-scheduler-rejection.test.ts`, Listener
auf `process.unhandledRejection`): a `settingsFor` wirft; b echtes
`SessionMainSync.apply` für eine zwischen Fetch und Apply beendete Session;
`candidates()` wirft; `apply` wirft für eine lebende Session. Alle vier ohne Fix
rot (`expected [ Error: … ] to have a length of +0 but got 1`, u. a. `Error:
Session nicht gefunden oder nicht live`), mit Fix grün. Eigene Datei wegen der
Zeilengrenze (`check:max-lines`, 400 für `.ts`); der gemeinsam genutzte
Kandidat-Helfer liegt in `main-sync-scheduler.support.ts`.

**Gates:** `npx vitest run apps/hub/test/features/workspace` 22 Dateien / 192
Tests grün (vorher mit `features/sessions`: 81 Dateien / 515 Tests); `npm run
lint`, `npm run typecheck`, `npm run check:max-lines` und `npm run check:ids` grün.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1348 (`616ef7667`)
