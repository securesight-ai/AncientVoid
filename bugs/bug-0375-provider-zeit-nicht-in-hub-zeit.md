---
id: BUG-0375
slug: provider-zeit-nicht-in-hub-zeit
status: done
severity: S3
area: contracts, pwa
instance: live
commit: "0a15dd93"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1036"
epic: ""
created: 2026-12-11
reporter: "Nutzerbericht (10.12.2026)"
---

# BUG-0375 — Freigabezeit des Providers steht nicht in der Hub-Zeit: „06:04:18 (Provider-Zeit)“ waren 23:04:18

## Gesehen

Der Banner einer Session, die eine Entscheidung braucht, meldete: „Der Provider ist wieder
frei ab 2026-12-11 06:04:18 (Provider-Zeit). Danach mit „Weiter“ fortsetzen oder die Arbeit
an eine andere Session übergeben.“ Daneben stand „Verbindung zum Adapter verloren ·
10.12.2026, 22:50:56“. Ob 06:04 in Hub-Zeit schon vorbei war oder Stunden entfernt, war nicht
erkennbar.

## Erwartet

Jede Zeit, die der Hub zeigt, steht in der Zone des Hubs. Steht da „06:04“, ist es 06:04 am Hub.

## Repro

Voraussetzung: Ein Adapter meldet z.ais Kontingent im englischen Wortlaut, ohne den Code 1308.

1. `classifyProviderError('Internal error: Usage limit reached for 5 hour. Your limit will reset at 2026-12-11 06:04:18: {"service":"session","errorName":"provider.quota","status":429}')`
2. `detail` lesen.

**Ergebnis nach Schritt 2:** „… wieder frei ab 2026-12-11 06:04:18 (Provider-Zeit).“
**Häufigkeit:** immer für diesen Wortlaut.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | live (Hub-Zeit Europe/Berlin) |
| Commit | `0a15dd93` |
| Node-Version | 26.13.1 |
| Adapter | opencode, Provider z.ai |
| Repro-Weg | PWA (Banner, Toast), Unit-Test |

## Logs

```text
2026-12-10T21:51:00Z  provider.error  quota  5 h  resetAt 2026-12-11 06:04:18
   raw: Internal error: Usage limit reached for 5 hour. Your limit will reset at 2026-12-11 06:04:18: {"service":"session","errorName":"provider.quota","status":429}
Banner:  Der Provider ist wieder frei ab 2026-12-11 06:04:18 (Provider-Zeit). Danach mit „Weiter“ fortsetzen …
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (Vertrag) | `packages/contracts/test/harness/provider-error.test.ts` | `providerQuotaResetTime` liefert `null` für den englischen Wortlaut; `detail` nennt nur die Zeit des Providers |
| Unit (PWA) | `apps/pwa/test/features/session/run-progress.test.ts` | die Kontingentzeile zeigt die rohe Uhrzeit ohne Zonenangabe |
| E2E | `e2e/specs/notifications.spec.ts` | hielt den alten Wortlaut fest („wieder frei ab 2026-09-23 15:00:00“) |

## Eingrenzung

Zwei Lücken, beide in `packages/contracts/src/harness/provider-error.ts`:

1. `providerQuotaResetTime` (Zeile 28) erkannte Pekinger Zeit nur an der chinesischen Meldung
   oder am Code 1308. Der englische Wortlaut derselben Meldung blieb „Zone unbekannt“. z.ai
   nennt die Reset-Zeit aber in Pekinger Zeit: 06:04:18 sind 22:04:18 UTC. Das Fünf-Stunden-Fenster
   hatte dann um 17:04 UTC begonnen, 4 h 47 min vor dem Fehler — in jeder anderen Zone läge der
   Beginn in der Zukunft.
2. `quotaInfo` (Zeile 39–51) schrieb die Uhrzeit, wie der Provider sie nannte, in den Text — auch
   bei bekannter Zone („… (UTC+8)“). Umgerechnet hatte bislang nur die Kontingentzeile der PWA
   (BUG-0241), und nur bei bekannter Zone.

## Fix

- Der englische Wortlaut z.ais gilt ebenfalls als Pekinger Zeit.
- Der Klartext nennt die Hub-Zeit mit Zonenkürzel und daneben, was der Provider schrieb:
  „Der Provider ist wieder frei am 10.12.2026, 23:04:18 MEZ (Hub-Zeit; der Provider nannte
  2026-12-11 06:04:18 UTC+8).“ Die Zone des Hubs ist die des Hub-Prozesses; Tests und E2E geben
  sie vor.
- Ist die Zone des Providers unbekannt, steht das da („in der Zeitzone des Providers — der Hub
  kennt sie nicht und rechnet nicht um“) statt einer nackten Uhrzeit. Ein reines Datum ohne
  Uhrzeit bleibt, wie es ist.
- Beim Anzeigen wird der Klartext aus der Rohmeldung neu gebildet — auch vor dem Fix gespeicherte
  Ereignisse zeigen so die Hub-Zeit.
- Die Kontingentzeile der PWA kennzeichnet eine Uhrzeit ohne Zone.

## Grenzen

- Die Kontingentzeile der PWA rechnet in die Zone des Geräts (BUG-0241), wie jede andere Zeit der
  PWA. Sie gleicht der Hub-Zeit nur, solange Gerät und Hub in einer Zone stehen.
- Dass dieser Wortlaut von z.ai stammt, ist aus der Meldung selbst geschlossen — an ihrem
  Aufbau („for 5 hour“), am Provider des gemeldeten Falls und an der Fenster-Rechnung oben. Ein
  anderer Provider mit demselben Satz und einer anderen Zone fiele falsch.
