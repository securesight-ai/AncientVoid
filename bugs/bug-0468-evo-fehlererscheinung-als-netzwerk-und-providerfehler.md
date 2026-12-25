---
id: BUG-0468
slug: evo-fehlererscheinung-als-netzwerk-und-providerfehler
status: done
severity: S3
area: contracts,pwa
instance: dev
commit: "f29454891"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1767"
epic: ""
created: 2026-12-25
reporter: "Nutzerrückmeldung vom 25.12.2026, Hub-Events der Session"
---

# BUG-0468 — Fehler des Evo-Pools erscheinen als Netzwerk- und Providerfehler, Pi wiederholt viermal

## Gesehen

Ein lokales Evo-Modell lädt nicht. Im Chat stehen fünf Systemmeldungen: zweimal
„Keine Verbindung zum Provider — Netzwerk oder DNS des Hubs prüfen“, dann „Serverfehler
beim Provider — Der Provider ist gestört oder überlastet“, in der zweiten Runde noch
ein „Fehler beim Provider“. Kein Wort von Grafikspeicher.

## Erwartet

Eine Meldung mit der Ursache. Netzwerk und Provider sind in Ordnung, und erneutes
Senden ändert nichts.

## Repro

Voraussetzung wie BUG-0466.

1. Session mit `av-evo/qwen4-35b` öffnen und „Test“ senden.
2. Die Systemmeldungen des Zugs zählen.

**Ergebnis nach Schritt 2:** fünf Fehlermeldungen in 45 s, jeder weitere Versuch startet
das Modell neu (je 18 s Laden).

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner |
| Commit | `52604020a` |
| Node-Version | 22 |
| Adapter | pi 1.10.0 |
| Repro-Weg | Hub-Events der Session (`GET /api/sessions/<id>/events`) |

## Logs

Session `a34ce1f5…`, 25.12.2026:

```text
08:45:54 provider.error category=network raw="503: {\"message\":\"fetch failed\"}"
08:45:54 provider.error category=network raw="503: {\"message\":\"fetch failed\"}"
08:45:56 provider.error category=server raw="503: {\"message\":\"model is unavailable; inspect /v1/status\",\"type\":\"loom_route_error\"}"
08:45:56 provider.error category=server raw="… loom_route_error …"
08:46:22 provider.error category=network raw="503: {\"message\":\"fetch failed\"}"
```

Pi wiederholt 5xx-Antworten (gemessen mit einer Attrappe: 4 Anfragen in 14,5 s). Bei 507
bleibt es bei einer.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/contracts/test/harness/provider-error.test.ts` | rot ohne Fix |

## Eingrenzung

`packages/contracts/src/harness/provider-error.ts` (`classifyProviderError`: „fetch failed“
und `5xx` ohne Kenntnis des Pools), `scripts/evo/server.mjs` (503 für eigene Fehler).

## Behebung

Der Pool antwortet auf alles, was er selbst ablehnt, mit 507 und einem Satz ab „Evo: “.
`classifyProviderError` zeigt diesen Satz als „Modell auf dem Evo nicht verfügbar“.
In der Startanzeige steht der Grund mit „Erneut starten“ statt des Fortschrittsbalkens.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
