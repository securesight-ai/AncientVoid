---
id: BUG-0300
slug: upload-mit-gebauten-content-type-parsern-wird-400
status: done
severity: S2
area: server
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/521"   # GitHub-Issue- oder PR-URL
epic: EPIC-P92
created: 2026-11-29
reporter: agent
---

# BUG-0300 — Upload mit text/plain (oder JSON/Form) wird mit 400 „Leere Datei." abgewiesen

## Gesehen

`POST /api/attachments` mit `content-type: text/plain` und Nicht-Leer-Body
antwortet **400 `Leere Datei.`**. Die Route registriert einen
Wildcard-Parser (`*`, `parseAs: buffer`) — aber Fastifys **eingebaute**
Parser für `application/json`, `application/x-www-form-urlencoded` und
`text/plain` gewinnen gegen den Wildcard: der Body kommt als String (bzw.
Object) an und `Buffer.isBuffer(body)` scheitert. Die PWA sendet beim Upload
den echten MIME-Typ der Datei (`api.ts → uploadAttachment`), ein `.txt`-File
vom Handy trifft also genau diesen Pfad.

## Erwartet

Jede Content-Type der Upload-Route (auch die drei von Fastify vorbelegten)
wird als Roh-Bytes angenommen; ein `.txt`-Upload wird 201 und ist über
`/api/attachments/:id/content` byte-identisch zurücklesbar.

## Repro

Voraussetzung: Hub mit Confetti-Ring oder Integrationstest-App.

1. `POST /api/attachments`, `content-type: text/plain`, Body `hallo welt`, Header `x-filename=notiz.txt` → **400** (`Leere Datei.`).
2. Gleiches mit `application/octet-stream` → 201 (der bisherige Testpfad).

**Ergebnis nach Schritt 1:** 400 statt 201.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Integrationstest (`createHubApp`) |
| Commit | `9e614890` (main) |
| Node-Version | Node 24 |
| Adapter | dummy |
| Repro-Weg | vitest |

## Logs

```text
(kein Server-Log nötig — Route antwortet deterministisch 400, siehe Test)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/modules/attachments/attachments-byte-paritaet.test.ts` → Fall "BUG-0300: …" | vor dem Fix rot (400 statt 201), nach dem Fix grün (11/11) |

## Eingrenzung

`apps/hub/src/modules/attachments/attachments.routes.ts` —
`scope.addContentTypeParser("*", …)`: die drei eingebauten Fastify-Parser
(json, form, text/plain) lassen den Wildcard nicht greifen. Fix: diese drei
explizit im Scope als Buffer-Parser registrieren.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
