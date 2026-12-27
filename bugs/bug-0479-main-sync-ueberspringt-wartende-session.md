---
id: BUG-0479
slug: main-sync-ueberspringt-wartende-session
status: done
severity: S3
area: hub
instance: dev
commit: "9bd87fbeb"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1818"
epic: "EPIC-P67"
created: 2026-12-27
reporter: "Nutzerrückmeldung vom 26.12.2026 („Skipped (session-busy: Session ist idle …)“); Messung am laufenden Hub und in den Ereignisjournalen"
---

# BUG-0479 — Main-Sync überspringt jede wartende Session mit fortbestehendem Worker: „session-busy: Session ist idle“

## Gesehen

Eine Session wartet (Status `idle`) und hat einen fortbestehenden Worker (Adapter im RPC-
oder ACP-Modus). Der Main-Sync meldet für sie
`skipped (session-busy: Session ist idle — Merge nur auf wartender Session (AC-P67-6))`.
Die Meldung widerspricht sich: Der Status im Text ist der wartende, der Grund sagt
beschäftigt. `origin/main` wird nie eingemischt, egal wie lange die Session wartet.

## Erwartet

Wartend heißt: kein laufender Zug, kein Zug-Prozess im Abklingen, kein offener Nebenlauf
(EPIC-P67 §3.3). Ein Worker, der zwischen zwei Zügen weiterlebt, ist keine offene Arbeit —
auf einer wartenden Session wird gemischt. Ist die Session nicht wartend, nennt die Meldung,
was offen ist.

## Repro

Voraussetzung: Hub läuft; Session mit isoliertem Arbeitsordner und einem Adapter, dessen
Worker den Zug überlebt (`persistentWorker: true`: pi im RPC-Modus, claude, omp, opencode,
codex).

1. In der Session einen Zug beenden und warten, bis der Status `idle` ist.
2. `hubctl main-sync <sessionId> --apply` — oder den Scheduler laufen lassen.

**Ergebnis nach Schritt 2:** `skipped (session-busy: Session ist idle — Merge nur auf
wartender Session (AC-P67-6))`; Ereignis `workspace.main_sync_skipped`; `HEAD` des
Arbeitsordners unverändert.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `9bd87fbeb` (laufender Hub; die Prüfung ist seit T112.49 unverändert) |
| Node-Version | 26 |
| Adapter | jede Session mit fortbestehendem Worker |
| Repro-Weg | hubctl (`hubctl main-sync <sessionId> --apply`), PWA („Übersprungen“ im Verlauf) |

## Logs

Aus dem Ereignisjournal der meldenden Session, 2026-12-26T20:29:32Z:

```text
workspace.main_sync_skipped  reason: session-busy
  detail: Session ist idle — Merge nur auf wartender Session (AC-P67-6)
```

Am laufenden Hub gemessen (`GET /api/sessions`, lesendes Token, 2026-12-27 10:27 Uhr):
Acht nicht archivierte, lebende Sessions. Zwei davon (`claude`) sind `idle`, haben
`persistentWorker: true` und einen isolierten Arbeitsordner — beide galten als beschäftigt.
Am Vortag waren es zehn (omp, claude, opencode).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/workspace/main-sync-session-manager.test.ts` | „BUG-0479 — wartende Session mit fortbestehendem Worker“ rot: der Kandidat wartet nicht, Apply springt über |

## Eingrenzung

`apps/hub/src/features/sessions/application/session-main-sync.ts:40` —
`mainSyncSessionWaiting` zählte `Boolean(session.persistentWorker)` neben `activeWorkers`
und `activities` als offene Arbeit. Das betrifft nur Sessions mit fortbestehendem Worker;
Sessions mit einem Prozess je Zug sind nicht betroffen.

## Behebung

- Offene Arbeit ist nur noch, was zwischen zwei Zügen wirklich offen sein kann: ein
  Zug-Prozess im Abklingen (`activeWorkers`) oder ein Nebenlauf (`activities`). Ob ein Zug
  läuft, sagt der Status. Der fortbestehende Worker zählt nicht mehr.
- Die Meldung im Verlauf nennt, was offen ist, nicht nur den Status:
  „Session ist working, offen: 1 Zug-Prozess — Merge nur auf wartender Session (AC-P67-6)“.
- Unverändert: die Status-Liste (`idle`, `parked`, `interrupted`), `onlyWhenIdle`, der
  Archiv- und der Heartbeat-Pfad. ADR-0088 hat den Nachtrag, was „wartend“ heißt.
- Grenze: Der fortbestehende Worker hat Dateien, die er vor dem Merge gelesen hat, weiter
  im Kontext; er liest sie nicht neu ein. Das gilt für jede Session mit eigener Arbeit.
  [INFERENCE] Der echte Ablauf am laufenden Hub ist erst nach dem Rollout belegbar; hier
  steht der Test mit echtem Git-Arbeitsordner und überlebendem Worker.
