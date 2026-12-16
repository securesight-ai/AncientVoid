---
id: BUG-0402
slug: percent-kodierung-umgeht-token-redaktion
status: open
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
- [ ] `bugfix` oder offen lassen
