---
id: BUG-0389
slug: token-verify-schreibt-auf-dem-lespfad
status: done
severity: S2
area: identity
instance: dev
commit: "dcbbe38eb"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1288"
epic: "EPIC-P0"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0389 — Token-Verify schreibt auf dem Lesepfad

## Gesehen

16.12.2026, live Hub. `TokenService.verify` führt nach dem SELECT bei jedem
authentifizierten Request `UPDATE device_tokens SET last_used_at = ? …` aus.
`HubDatabase` öffnet SQLite ohne Sperrfrist (WAL). Hält ein zweiter Prozess die
Schreibsperre, wirft das UPDATE „database is locked" und der Request endet mit
HTTP 500 aus `TokenService.verify`.

Ausgelöst durch den dokumentierten Arbeitsablauf
`hubctl token revoke <label> --db <dataDir>/hub.db` gegen den laufenden Hub:
98 Aufrufe in 53 s führten zu 18 Requests mit Status 500 zwischen 11:07:27 und
11:08:13 (u. a. `GET /api/sessions/<id>/queue`,
`GET /api/approvals?status=pending`, `GET /api/sessions/<id>/draft`,
`GET /api/adapters/<id>/usage`); davor am selben Tag 0 solcher Fehler.

## Erwartet

`verify(token)` liefert `true` — die Auth-Entscheidung stammt aus dem SELECT,
`last_used_at` ist Telemetrie und darf keinen Request kosten. Betroffen ist
jeder authentifizierte Request, solange ein zweiter Schreiber aktiv ist.

## Repro

**Gesehen** über hubctl und API am live Hub (Zahlen oben). Deterministischer
Weg:

1. Temp-DB-Datei anlegen; Verbindung A legt mit `TokenService.issue` ein Token an.
2. Verbindung B öffnet dieselbe Datei und hält `BEGIN IMMEDIATE`.
3. `verify(token)` auf A.

**Ergebnis nach Schritt 3:** wirft „database is locked", erwartet `true`.

**Häufigkeit:** immer, solange ein zweiter Prozess die Schreibsperre hält

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | hubctl |

## Logs

```text
11:07:27–11:08:13  98× hubctl token revoke <label> --db <dataDir>/hub.db
                   18 Requests mit Status 500 aus TokenService.verify, u. a.:
                   GET /api/sessions/<id>/queue
                   GET /api/approvals?status=pending
                   GET /api/sessions/<id>/draft
                   GET /api/adapters/<id>/usage
Fehler: SqliteError: database is locked
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/identity/tokens.test.ts` | kein Fall „zweiter Schreiber hält die Sperre, `verify` bleibt `true`" |
| Unit | dieselbe Datei | nach dem Fix grün (7 Fälle); ohne Fix rot: „Error: database is locked“ |

## Eingrenzung

`apps/hub/src/features/identity/infrastructure/tokens.ts:53–61` — `verify`
setzt das UPDATE ohne Fehlerbehandlung auf dem Lesepfad. Dazu
`apps/hub/src/composition/db.ts:22,36` — `new DatabaseSync(path)` ohne
Sperrfrist (`timeout`), WAL.

## Fix

`verify` fängt um das eine `UPDATE device_tokens SET last_used_at` nur SQLITE_BUSY
(`errcode` 5, „database is locked“) ab; die Entscheidung stammt aus dem SELECT davor,
andere Fehler werden weitergeworfen. Bewusst keine Sperrfrist (`timeout`/`busy_timeout`)
an der Verbindung: `node:sqlite` ist synchron, der Hub single-threaded — jede Wartezeit
blockierte die Ereignisschleife, solange der zweite Schreiber die Sperre hält. Grenze:
während der Sperre bleibt `last_used_at` dieses Tokens zurück, der nächste Verify ohne
Sperre schreibt es wieder.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
