---
id: BUG-0299
slug: anhangsrevision-prueft-die-ids-der-code-leser
status: in-progress
severity: S2
area: server
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/519"
epic: EPIC-P92
created: 2026-11-29
reporter: agent
---

# BUG-0299 — Code-Leser lehnen die Anhangs-Revision (Id) mit 409 ab

## Gesehen

`GET /api/code/meta?attachment=<id>&path=<id>` nennt die Anhangs-Id als
`revision`. Ein `GET /api/code/range?...&rev=<id>` mit genau dieser Id antwortet
mit **409** (`revision_changed`) und meldet als "echte" Revision einen
FS-Hash (`sha1(size:mtime:ino)`), nicht die Id. Ohne `rev` funktioniert der
Lesezugriff — der von Meta angebotene Wert ist also unbenutzbar.
`/api/code/line` und `/api/code/find` waren für Anhänge gar nicht erst
erlaubt (`ATTACHMENT_ROUTES` ließ nur meta/range/raw/archive/office durch).

## Erwartet

Raw (`/api/code/raw`) macht es vor: bei einem Anhang ist die Id die Revision
(inhaltsadressiert, unveränderlich). Meta, Range, Line und Find müssen
dieselbe Id als `rev` akzeptieren und im 409-Fall ebenfalls die Id melden.

## Repro

Voraussetzung: Hub mit Confetti-Ring (Integrationstest-App genügt).

1. `POST /api/attachments` (Bytes, `application/octet-stream`, `x-filename=bericht.txt`) → 201, Id erhalten.
2. `GET /api/code/meta?attachment=<id>&path=<id>` → 200, `revision == id`.
3. `GET /api/code/range?attachment=<id>&path=<id>&as=text&offset=0&rev=<id>` → **409** statt 200.

**Ergebnis nach Schritt 3:** 409 mit FS-Hash als Revision.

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
(kein Server-Log nötig — Route antwortet deterministisch 409, siehe Test)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/modules/attachments/attachments-byte-paritaet.test.ts` → Fall "BUG-0299: Meta nennt die Id als Revision …" | rot (409 statt 200) |

Nach dem Fix grün; die Gegenprobe (fremde Revision → 409, Antwort nennt die Id)
bleht bestehen.

## Eingrenzung

`apps/hub/src/modules/code/code.routes.ts` — `range`/`line`/`find` prüfen
`rev` gegen den FS-Hash (`packages/core/src/modules/code/explorer.ts:382`),
nur `raw` (Zeile 237) vergleicht gegen `t.attachment?.id`. Fix: Id-Vergleich
in allen vier Lesewegen; `line` und `find` in `ATTACHMENT_ROUTES` aufnehmen.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
