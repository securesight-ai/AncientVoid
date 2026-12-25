---
id: BUG-0475
slug: pi-verdichtung-laeuft-ins-antwort-budget
status: done
severity: S2
area: adapter-pi
instance: dev
commit: "5cdb7dd8"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1781"
epic: ""
created: 2026-12-25
reporter: "Session-Verlauf und Ereignisprotokoll einer pi-Session am lokalen Modell, 25.12.2026"
---

# BUG-0475 — Pis Verdichtung scheitert dauerhaft, sobald die Zusammenfassung das Antwort-Budget überwächst

## Gesehen

Eine pi-Session am lokalen Modell mit 64k Fenster und 4096 Tokens Antwort je
Anfrage verdichtet nicht mehr: Ab 75 % Belegung endet jeder Versuch mit
„generation hit the token cap and the summary is incomplete“, der Kontext
bleibt unverändert. In zweieinhalb Stunden standen 21 Verdichtungsversuche im
Verlauf, keine war erfolgreich, der Kontext stieg auf 94 %. Am Ende antwortete
das Modell noch 174 Tokens mit `stopReason: length`.

## Erwartet

Die Verdichtung an der Schwelle (Fenster minus Reserve) ergibt eine
Zusammenfassung, die in das Antwort-Budget passt, der Kontext schrumpft und
die Session arbeitet weiter.

## Repro

pi 1.10.0 im One-shot-Betrieb (`pi -p --mode json`), Modell des lokalen Pools
mit 65.536 Fenster und 4096 Tokens Antwort. Die Session braucht mehrere
Züge, bis die vorige Zusammenfassung etwa 15.000 Zeichen misst.

1. Session über die PWA starten, länger arbeiten lassen, bis die erste
   Verdichtung steht.
2. Weiterarbeiten, bis zwei bis drei Verdichtungen erfolgt sind.
3. Nächste Nachricht senden, wenn der Kontext über 75 % liegt.

**Ergebnis nach Schritt 3:** `pi: verdichtet den Kontext (Kontext an der
Grenze)`, nach rund 110 s `pi: Verdichten fehlgeschlagen: die Zusammenfassung
lief ins Antwort-Budget — Kontext unverändert`. Jeder weitere Zug wiederholt
das; die Session kommt nicht mehr voran.

Ohne Modell reproduzierbar: Kopie der nativen Session-Datei mit
`pi -p --mode json --session <Kopie>` gegen einen Schein-Anbieter, der jede
Anfrage mit dem Systemprompt „context summarization“ in `max_completion_tokens`
enden lässt. Pi meldet dasselbe `compaction_end` mit der Fehlermeldung.

**Häufigkeit:** immer, sobald die vorige Zusammenfassung größer ist als das
Antwort-Budget.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `5cdb7dd8` |
| Node-Version | 26 |
| Adapter | pi 1.10.0, One-shot |
| Repro-Weg | PWA |

## Logs

Ereignisprotokoll der Session (UTC), Auszug:

```text
17:19:26  pi.compaction_end  Zusammenfassung  4.213 Zeichen
17:22:22  pi.compaction_end  Zusammenfassung  6.690 Zeichen
17:40:40  pi.compaction_end  Zusammenfassung  9.469 Zeichen
17:54:11  pi.compaction_end  Zusammenfassung 15.486 Zeichen — letzter Erfolg
18:12:18  pi.compaction_start reason=threshold
18:13:58  pi.compaction_end   errorMessage="Auto-compaction failed: Summarization failed:
                              generation hit the token cap and the summary is incomplete"
… 16 weitere Versuche bis 19:34:31, ebenso; der letzte mit reason=overflow
19:32:40  pi.usage            input=61255 output=174, stopReason=length
```

Mitschnitt der Zusammenfassungs-Anfrage von pi am Provider:

```text
POST /v1/chat/completions   max_completion_tokens: 4096   stream: true
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/adapters/pi/test/begrenzte-verdichtung.test.ts` | nicht vorhanden |
| Contract (`adapter-testkit`) | `packages/adapters/pi/test/rpc-adapter.test.ts` | grün — misst nur die frühe Verdichtung des Hubs, nicht die Zusammenfassung von pi |

## Eingrenzung

Zwei Ursachen greifen zusammen:

- `packages/adapters/pi/extensions` hatte keinen Haken für die Verdichtung:
  pi schreibt seine Zusammenfassung kumulativ („PRESERVE all existing
  information“). Sie wuchs in dieser Session um 59 %, 41 % und 64 % je
  Verdichtung.
- `scripts/evo/pi.mjs:29` meldet jedem Modell des Pools ohne eigenes Limit
  `maxTokens: 4096`; das Preset des Modells erlaubt ebenso 4096. Ab 15.486
  Zeichen (rund 4.700 Tokens) passte die vorige Zusammenfassung allein nicht
  mehr in eine Antwort.

In pi selbst gibt es dafür keine Einstellung. Der Haken `session_before_compact`
der Erweiterungen ersetzt die Zusammenfassung.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`: `packages/adapters/pi/extensions/compaction.ts`
