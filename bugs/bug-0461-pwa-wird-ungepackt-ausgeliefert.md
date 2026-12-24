---
id: BUG-0461
slug: pwa-wird-ungepackt-ausgeliefert
status: done
severity: S3
area: server
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1725"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0461 — Der Hub liefert die App ungepackt und ohne Haltbarkeit aus

## Gesehen

Beim Start lädt das Gerät das Bundle mit 1,6 MB ungepackt und fragt auch unveränderliche Dateien jedes Mal neu an.

## Erwartet

Textantworten ab 2 KB kommen gepackt. Dateien mit Inhalts-Hash im Namen darf der Browser dauerhaft behalten.

## Repro

1. App im Browser öffnen, Netzwerkansicht offen.
2. Antwortköpfe von `/assets/index-*.js` ansehen.

**Ergebnis:** kein `content-encoding`, `cache-control: public, max-age=0`.

**Häufigkeit:** immer

## Logs

```text
Bundle: 1,6 MB ungepackt
```

## Tests

`apps/hub/test/app-compression.test.ts`, `apps/hub/test/server-discovery.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/hub/src/composition/app-static.ts`

## Behebung

Neue `app-compression.ts` (gzip, nur Text; keine Ereignisströme, Teilabrufe oder HEAD) und `immutable` für Dateien mit Hash.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
