---
id: BUG-0391
slug: prompt-startet-archivierte-session-unsichtbar
status: open
severity: S2
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1309"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0391 — Prompt auf archivierter, gestoppter Session startet sie unsichtbar wieder

## Gesehen

Eine gestoppte und archivierte Session nimmt `POST /api/sessions/:id/steer` mit
`{kind:"prompt"}` mit `{"ok":true}` an und steht danach auf `working`, während
`archived` `true` bleibt. Die PWA-Übersicht überspringt archivierte Zeilen
(`apps/pwa/src/app/shell/status-summary.ts:17`): die Session arbeitet, ohne in
der Liste zu stehen.

## Erwartet

Entweder Ablehnung mit klarem Grund („archiviert — zuerst aus dem Archiv
holen“) oder das Archivieren wird zurückgenommen und sichtbar (`archived:false`
+ Ereignis).

## Repro

TestHub aus `e2e/support/hub.ts`, Adapter dummy.

1. Session anlegen.
2. Session stoppen (`POST /api/sessions/:id/stop`).
3. Session archivieren (`POST /api/sessions/:id/archive` mit `{archived:true}`).
4. `POST /api/sessions/:id/steer` mit `{kind:"prompt", text:"…"}`.
5. `GET /api/sessions/:id`.

**Ergebnis nach Schritt 5:** `status=working`, `archived=true`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (TestHub aus `e2e/support/hub.ts`, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | dummy |
| Repro-Weg | HTTP gegen den TestHub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
archived      200 archived=true
steer         200 {"ok":true}
after steer   status=working archived=true
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/features/sessions/steer-reopen.test.ts` | grün; deckt Steer auf archivierter Session nicht ab |

Kein Test deckt Steer auf archivierter Session ab. Ohne Fix rot müsste ein
Hub-Test neben dem bestehenden Reopen-Test in
`apps/hub/test/features/sessions/steer-reopen.test.ts` — „Prompt auf
archivierter gestoppter Session startet sie nicht still wieder“.

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/application/session-steer.ts:158`
(`openStopped` ohne Blick auf `archived`) und der Reopen-Zweig
`session-steer.ts:240-262`; `archived` wird nirgends geprüft oder zurückgesetzt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
