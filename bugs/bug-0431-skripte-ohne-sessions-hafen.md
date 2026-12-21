---
id: BUG-0431
slug: skripte-ohne-sessions-hafen
status: done
severity: S3
area: hub
instance: dev
commit: "a9962d4d2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1558"
epic: "EPIC-P112"
created: 2026-12-21
reporter: "Architekturbewertung vom 21.12.2026 (Agent)"
---

# BUG-0431 — K1-Messlauf, `messlauf:hubctl-latency` und `demo:seed` starten nicht: dem Sessions-Kern fehlt ein Hafen

## Gesehen

`npm run messlauf:approve-latency` (K1), `npm run messlauf:hubctl-latency` und `npm run demo:seed` brechen
beim Start ab: `Error: SessionsOptions.notifications fehlt — wireSessions / createSessionManager setzen
createSqliteNotifications`. `messlauf-desktop.mjs` und `k2-windows.mjs` bauen den Kern genauso zusammen; sie
brauchen Sway beziehungsweise einen eigenen Playwright-Pfad und wurden nicht ausgeführt.

## Erwartet

Die Skripte starten. Fehlt dem Kern eine Bindung, fällt das vor dem Merge auf.

## Repro

1. `git checkout a9962d4d2 && npm ci`
2. `node scripts/demo-seed.ts`

**Ergebnis nach Schritt 2:** Abbruch mit der Meldung oben. **Häufigkeit:** immer, seit #1455 (18.12.2026).

## Umgebung

| Feld | Wert |
|---|---|
| Commit | `a9962d4d2` |
| Node-Version | v24.18.0, Linux |
| Adapter | dummy |
| Repro-Weg | Kommandozeile |

## Ursache

`SessionsOptions` (`apps/hub/src/features/sessions/application/sessions-options.ts`) wies neun Häfen als optional
aus, ohne die der Kern nicht startet: `repo`, `notifications`, `queue`, `pathExists`, `purgeSessionFiles`,
`terminateSessionProcesses`, `readNativeIdFromWorkerLog`, `sha256Hex` und `sessionInputs`. Geprüft wurde erst
zur Laufzeit. #1455 machte `notifications` nötig und zog `wireSessions` und die Test-Hilfe nach, die fünf Skripte
mit eigener Bindung nicht. `tsc` blieb grün, auch für `demo-seed.ts`. `demo-seed.test.mjs` prüft `seedDemoHub`
über die Test-Hilfe und kommt an der Bindung des Skripts nicht vorbei. Dieselbe Klasse: BUG-0361, BUG-0371.

## Fix

- Die neun Häfen sind Pflichtfelder, die Laufzeitprüfungen entfallen.
- `scripts/bare-sessions.ts` bindet den Kern für Skripte einmal und typgeprüft; die fünf Skripte nutzen es.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/bare-sessions.test.mjs` startet den Kern mit den Häfen eines Skripts | rot |
| Unit | dieselbe Datei: kein anderes Skript ruft `createSessionsService` | rot (fünf Skripte) |
| Typecheck | `npm run typecheck`: ein weggelassener Hafen in `bare-sessions.ts` ist ein Fehler | grün |

Nach dem Fix unter Linux ausgeführt: K1 mit 20 Freigaben p95 11 ms, `messlauf:hubctl-latency` PASS, der Demo-Hub startet.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
