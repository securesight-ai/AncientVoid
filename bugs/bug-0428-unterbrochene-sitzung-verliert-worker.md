---
id: BUG-0428
slug: unterbrochene-sitzung-verliert-worker
status: done
severity: S2
area: hub
instance: dev
commit: "8d6443f56"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1533"
epic: ""
created: 2026-12-21
reporter: "Hub-Rollout vom 20.12.2026 (Agent)"
---

# BUG-0428 — Neustart entfernt den lebenden Worker einer unterbrochenen Sitzung

## Gesehen

Eine Sitzung, deren Zug am Provider-Limit endete, steht auf `interrupted`; ihr
persistenter Worker (tmux) läuft weiter. Nach einem Hub-Neustart ist der Worker weg: Der
Wiederanlauf hat ihn nicht übernommen, und der Aufräumschritt am Ende von `recoverAll()`
hat ihn entfernt. Die Sitzung bleibt `interrupted` und steuerbar — beim nächsten Prompt
startet ein neuer Prozess und setzt nativ fort.

## Erwartet

Der Worker überlebt den Neustart (ADR-0014, ADR-0050 Regel 2: ein persistenter Worker
wird beim Start übernommen). Der Wiederanlauf nimmt ihn an, der Aufräumschritt lässt ihn
in Ruhe, und die Sitzung ist danach steuerbar wie vor dem Neustart. Das native Fortsetzen
(„Weiter“, Wiederaufnahme) startet dabei wie ohne Neustart einen neuen Prozess.

## Repro

Integrationstest am `SessionManager` — committet, er ist zugleich der Fix-Test:

```bash
npx vitest run apps/hub/test/features/sessions/interrupted-worker-recovery.integration.test.ts
```

**Ergebnis ohne Fix:** „recoverAll() nimmt ihn an, und der Aufräumschritt lässt ihn in
Ruhe“ ist rot — `expected [ 'ancientvoid-<id>' ] to deeply equal []` (`result.reaped`).

Am laufenden Hub nicht ausgelöst (das wäre ein Neustart mit Folgen für andere Sitzungen).
Beobachtet ist der Ausgangszustand: eine codex-Sitzung steht seit dem 20.12.2026, 00:48 Uhr,
auf `interrupted` (`provider_limit`), ihr app-server lebt in tmux weiter,
`persistent_worker = 1`.

**Häufigkeit:** immer, wenn eine unterbrochene Sitzung mit lebendem persistenten Worker
vom Neustart angetroffen wird.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `5d8b041ab` |
| Node-Version | v26.13.1 |
| Adapter | betroffen: jeder mit persistentem Worker (codex app-server, omp, claude) |
| Repro-Weg | Integrationstest |

## Logs

Hub-Protokoll des letzten Neustarts (20.12.2026, 15:53 Uhr), Auszug:

```text
{"level":"warn","msg":"recovery exceeded K7 budget","component":"sessions","elapsedMs":17356,"budgetMs":3000}
{"level":"info","msg":"recovery finished","service":"ancientvoid-hub","recovered":15,"failed":0,"reaped":2}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/sessions/interrupted-worker-recovery.integration.test.ts` | nicht vorhanden; der erste Fall ist ohne Fix rot |
| Integration | `limit-auto-resume.test.ts`, `stopping-recovery.integration.test.ts`, `interrupted-session*.test.ts`, `recovery-*.test.ts` | grün |

## Eingrenzung

`apps/hub/src/features/sessions/application/session-recover-one.ts`, Zweig
`record.status === "interrupted"`: Er ruft `interruption.repair()`, plant die Wiederaufnahme
und kehrt zurück — vor `adapter.recover()`. Die Sitzung landet damit nicht in `keepWorkers`,
und `reapOrphans(keepWorkers)` in `session-recover.ts` entfernt ihren Worker.

**Behoben mit [PR #1534](https://github.com/securesight-ai/AncientVoid/pull/1534):** Führt die
unterbrochene Sitzung einen persistenten Worker und lebt er noch, nimmt ihn der Adapter beim
Start an. Ohne Worker bleibt es beim bisherigen Weg; scheitert die Übernahme, bleibt die Sitzung
steuerbar, und `session.recovery_failed` steht im Journal. Grenze: Das native Fortsetzen
(„Weiter“) startet danach wie ohne Neustart einen neuen Prozess — der Fix hält den Worker über
den Neustart, nicht darüber hinaus.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
