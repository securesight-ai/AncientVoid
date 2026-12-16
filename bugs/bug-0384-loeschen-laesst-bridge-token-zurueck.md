---
id: BUG-0384
slug: loeschen-laesst-bridge-token-zurueck
status: done
severity: S3
area: identity
instance: dev
commit: "52bfbe310"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1282"
epic: "EPIC-P29"
created: 2026-12-16
reporter: "Agent (Audit 16.12.2026)"
---

# BUG-0384 — Session löschen lässt Bridge-Token zurück

## Gesehen

16.12.2026, live Hub. 82 Zeilen `bridge:<sessionId>` in `device_tokens`
gehörten zu gelöschten Sessions (alle ohne `last_used_at`). Nach dem Löschen
einer archivierten Session, deren tmux-Pane nicht mehr erreichbar war, blieb
`bridge:<id>`; zwei andere Löschungen am selben Tag räumten ihres ab.

## Erwartet

Löschen widerruft `bridge:<sessionId>` immer — auch wenn die Permission-Bridge
der Session nicht mehr erreichbar ist.

## Repro

**Repro nicht bestätigt.** Welcher Schaltzugang die Bridge nicht abbaut, ist
nicht belegt. Der Befund (Restzeilen) ist gesehen:

1. `SELECT count(*) FROM device_tokens WHERE id LIKE 'bridge:%' AND <session_id> nicht in sessions;`
2. Archivierte Session löschen (`DELETE /api/sessions/<id>`), deren tmux-Pane nicht mehr antwortet.
3. `SELECT count(*) FROM device_tokens WHERE id = 'bridge:<id>';`

**Ergebnis:** Schritt 1 → 82. Schritt 3 einmal als 1 beobachtet (Pane tot),
in zwei anderen Fällen 0.

**Häufigkeit:** manchmal

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `81b1246f2` |
| Node-Version | 26.13.1 |
| Adapter | claude (tmux) |
| Repro-Weg | API |

## Logs

```text
SELECT count(*) FROM device_tokens WHERE id LIKE 'bridge:%' AND last_used_at IS NULL;
-- 82 Restzeilen zu gelöschten Sessions
DELETE /api/sessions/<id>   → 200   (Pane nicht mehr erreichbar)
SELECT count(*) FROM device_tokens WHERE id = 'bridge:<id>';   -- 1
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/hub/test/features/approvals/approvals.test.ts` | kein Fall „Session löschen bei unerreichbarer Bridge entfernt `bridge:<id>`" |
| Integration | `npx vitest run apps/hub/test/features/attachments/delete-session.integration.test.ts` | nach dem Fix grün (3 Fälle); ohne Fix rot: „expected [ …(2) ] to not include 'bridge:…'“ |

## Eingrenzung

Die Revocation hängt allein am Abbau der Permission-Bridge
(`apps/hub/src/features/approvals/presentation/permission-bridge.ts`);
`purgeSessionSidecars` (`archive-session.ts:185`) kennt `device_tokens`
nicht. Erreicht der Abbau die Pane nicht, bleibt der Token.

## Fix

`SessionArchive.deleteNow` (`archive-session.ts`) widerruft `bridge:<sessionId>`
jetzt in jedem Fall über `deps.revokeToken`; der Hafen `TokenWiderruf` liegt in
`sessions/application/ports.ts` (sessions importiert identity nicht), gebunden über
`SessionsOptions.tokens` ← `wireSessions({ tokens })` ← `bootSessions` (`identity.tokens`).
Das Label baut `deleteNow` aus `BRIDGE_TOKEN_PREFIX` (contracts), derselbe Wert wie in
`createPermissionBridge`. Ein Fehler beim Widerruf wird weitergeworfen. Grenze: der Test
legt das Token ohne Bridge-Aufbau an — welcher Schaltzugang die Bridge nicht abbaut,
bleibt wie in der Akte unbelegt; der Löschpfad hängt davon nicht mehr ab.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
