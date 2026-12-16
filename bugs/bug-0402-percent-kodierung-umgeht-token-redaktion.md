---
id: BUG-0402
slug: percent-kodierung-umgeht-token-redaktion
status: done
severity: S3
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1325"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0402 — Percent-kodierter Query-Schlüssel umgeht die Token-Redaktion im Request-Log

## Gesehen

`GET /api/sessions?%74oken=<gültiges Geräte-Token>` meldet das Gerät an (200)
und das Token steht im Klartext im Request-Log: Der Query-Parser entschlüsselt
`%74` zu `t`, `redactUrl` sieht nur den Rohtext. Die normale Schreibweise
`?token=` wird korrekt zu `[redacted]`.

## Erwartet

Steht das Geräte-Token in der URL — in welcher Kodierung auch immer —, steht es
nie im Klartext im Log.

## Repro

Wegwerf-Hub mit gültigem Gerätetoken; Request mit percent-kodiertem Schlüssel;
Request-Log auswerten.

1. Hub-App aufsetzen (wie in `apps/hub/test/composition/log-redaction.test.ts`) mit Logger-Spy auf das Request-Log und einem gültigen Gerätetoken.
2. Kontrolle: `GET /api/sessions?token=<gültiges Geräte-Token>` senden.
3. `GET /api/sessions?%74oken=<dasselbe Token>` senden.
4. Status beider Requests und das `url`-Feld im Request-Log auswerten.

**Ergebnis nach Schritt 4:** beide 200; Kontrolle
`"url":"/api/sessions?token=[redacted]"`, percent-kodiert
`"url":"/api/sessions?%74oken=avt_[Token im Klartext]"`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Hub, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | HTTP gegen den Wegwerf-Hub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe), Token als Platzhalter:

```text
GET /api/sessions?%74oken=<gültig> → 200 []
"url":"/api/sessions?token=[redacted]"  …  "url":"/api/sessions?%74oken=avt_[Token im Klartext]"
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/composition/log-redaction.test.ts` | grün; deckt nur die klare Schreibweise `?token=` |

Ohne Fix rot müsste: `apps/hub/test/composition/log-redaction.test.ts` — „ein
percent-kodierter Schlüssel meldet ein Gerät an — und steht nicht im Log“.
Verwandt: BUG-0028 (done; Redaktion der klaren Schreibweise).

## Eingrenzung

`apps/hub`, `apps/hub/src/composition/app.ts:24-26` und `:39` (`redactUrl` auf
dem rohen URL-Text); Anmeldung über
`apps/hub/src/shared/session/auth.ts:69-70` (`extractToken` liest den
dekodierten `req.query.token`).

**Nicht Teil dieser Akte (Design-Frage, keine Akte):** Dass `?token=` auf allen
`/api`-Routen als Anmeldung gilt, ist durch BUG-0028 so entschieden worden.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` erledigt (Fix-PR folgt unten)

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/composition/app.ts:24-26` — `redactUrl` lief ein
Regex über den rohen URL-Text und erkannte nur die klare Schreibweise
`token=`/`access_token=`/`ticket=`. Der Query-Parser dekodiert Schlüssel und
Wert, bevor `extractToken` (`apps/hub/src/shared/session/auth.ts:69-70`) sie
liest: `%74oken=` meldet an, bleibt im Log aber unmaskiert.

**Änderung:** `redactUrl` zerlegt die Query in `&`-Teile (Trenner wie der
Parser), dekodiert jeden Schlüssel und vergleicht mit der bestehenden Liste
`token`, `access_token`, `ticket` (Groß-/Kleinschreibung wie bisher egal);
bei Treffer wird nur der Wert durch `[redacted]` ersetzt, Schlüssel, übrige
Parameter und Fragment bleiben im Wortlaut. Fail closed: ein Schlüssel, oder
der Wert eines sensiblen Schlüssels, der sich nicht sicher dekodieren lässt,
kostet die ganze Query (nur der Pfad wird geloggt). Form der Logzeile und
pino-Redaction der Header unverändert. Nicht geändert: die Auth-Regel, dass
`?token=` auf `/api`-Routen anmeldet (BUG-0028).

**Test:** `apps/hub/test/composition/log-redaction.test.ts` — neu: Unitfälle
für kodierten Schlüssel/Wert/beides, Fragment unverändert, Fail-closed; im
HTTP-Test `?%74oken=` und `?token=<kodiert>` melden das Gerät (200) und das
Log enthält nur `[redacted]`. Rot ohne Fix (3 von 4:
`expected '/api/sessions?%74oken=s3cr3t' to be '/api/sessions?%74oken=[redacted]'`),
grün mit Fix.

**Gates:** `npx vitest run apps/hub/test/composition/log-redaction.test.ts`
(4/4), `server.test.ts`, `shared/logging-redact.test.ts`,
`features/sessions/tail-access.test.ts` (21/21), `npm run lint`, `npm run
typecheck` grün.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1339 (`Fixes #1325`).
