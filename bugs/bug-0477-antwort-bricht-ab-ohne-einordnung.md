---
id: BUG-0477
slug: antwort-bricht-ab-ohne-einordnung
status: done
severity: S3
area: contracts
instance: dev
commit: "4d81b648b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1786"
epic: ""
created: 2026-12-26
reporter: "Hub-Events der Session e231bacb… am 26.12.2026, Nutzerrückmeldung „lokale Modelle arbeiten nicht sauber“"
---

# BUG-0477 — Eine mitten in der Antwort abgebrochene Modellantwort heißt „Fehler beim Provider“ mit englischem Satz

## Gesehen

Ein Modell bricht mitten in der Antwort ab. Im Chat steht zweimal „Fehler beim
Provider — Stream ended without finish_reason“, am Ende noch „Fehler beim Provider —
ohne Text“. Nichts sagt, dass die Antwort des Modells fehlt und ein erneutes Senden
hilft.

## Erwartet

Eine Meldung, die den Fall beim Namen nennt: Die Antwort des Modells brach ab. Mit
dem Hinweis, erneut zu senden — und sonst ein anderes Modell zu wählen.

## Repro

1. Session mit pi und einem Modell öffnen, das den Strom ohne `finish_reason` enden
   lässt (beobachtet am 26.12.2026 am lokalen Modell nach einem Grafikprozessor-Reset,
   siehe BUG-0476).
2. Einen Prompt senden.

**Ergebnis nach Schritt 2:** `provider.error` mit `category:"unknown"`, Titel
„Fehler beim Provider“, Detail „Stream ended without finish_reason“.

Am Code: `classifyProviderError("Stream ended without finish_reason")` gibt
`category: "unknown"` zurück.

**Häufigkeit:** immer bei einem Strom ohne Schluss

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Hub auf dem Arbeitsrechner, Modellpool auf dem Evo |
| Commit | `b8767b958` |
| Node-Version | 26 |
| Adapter | pi 1.10.0 |
| Repro-Weg | Hub-Events der Session |

## Logs

Hub-Events der Session, UTC:

```text
18:16:04 provider.error category=unknown title="Fehler beim Provider" raw="Stream ended without finish_reason"
18:16:12 provider.error category=unknown title="Fehler beim Provider" raw=""
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/contracts/test/harness/provider-error.test.ts` | rot ohne Fix |
| Integration | `apps/hub/test/features/sessions/interrupted-session-open-work.integration.test.ts` | rot ohne Fix (keine Fortsetzung von selbst) |

## Eingrenzung

`packages/contracts/src/harness/provider-error.ts` (`classifyProviderError`): Für den
Satz gibt es keine Regel, er fällt bis ganz nach unten durch.

## Behebung

Der Satz wird als `server` mit dem Titel „Antwort des Modells brach ab“ eingeordnet:
„Das Modell hat mitten in der Antwort aufgehört, ohne fertig zu werden. Erneut senden;
bricht es wieder ab, ein anderes Modell wählen.“ Die Regel trifft alle zehn Wortlaute,
mit denen pi-ai denselben Fall meldet (ohne `finish_reason`, „without a finish reason“,
„without a stop reason“, „without a terminal event“).

Die Kategorie trägt eine Wirkung (ADR-0076, im Review von #1787 gefunden): `server` zählt
zu den technischen Unterbrechungen. Ist der Abbruch die einzige Pleite des Zuges, steht
die Session auf `interrupted` und der Hub setzt von selbst fort — mit
Standardkonfiguration bis zu drei Anläufe, im Journal gezählt
(`session.interrupted`, `session.auto_resume_attempt`, `session.recovery_blocked`). Das
ist gewollt: Ein abgebrochener Strom ist wie ein gestörter Provider eine technische
Störung, kein Entscheidungsfall. Im beobachteten Ablauf von pi folgt dem Satz noch die
leere Meldung („ohne Text“, `unknown`) — dort bleibt die Session ehrlich auf `error`.

Die leere Meldung selbst bleibt unbekannt, pi sagt dort nichts.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
