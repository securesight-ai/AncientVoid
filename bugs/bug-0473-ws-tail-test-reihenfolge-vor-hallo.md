---
id: BUG-0473
slug: ws-tail-test-reihenfolge-vor-hallo
status: open
severity: S3
area: server
instance: ci
commit: "0960dbe63f"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1770"
epic: ""
created: 2026-12-25
reporter: "CI-Lauf `verify` von PR #1763, 25.12.2026"
---

# BUG-0473 — Der WS-Tail-Test prüft eine Reihenfolge, die der Server vor dem Hallo nicht zusichert

## Gesehen

Auf der CI ist `verify` rot an einem Test: „WS tail: hello → events
flow with gapless seq deltas“ — `expected 4 to be 1`. Derselbe Test
bestand im Lauf davor auf demselben PR und fünfmal am Entwicklungsrechner.

## Erwartet

Der Test besteht, solange Server und Protokoll unverändert sind — oder er
misst nur, was der Server zusichert.

## Repro

Nicht gezielt ausgelöst; beobachtet im CI-Lauf von PR #1763
(GitHub-gehosteter Runner, `test:fast` unter Last).

1. PR #1763, Commit `0960dbe63f`, Workflow-Lauf 51773590635, Job `verify`.
2. In der Zusammenfassung von `test:fast` den einzigen Fehlschlag ansehen.

**Ergebnis nach Schritt 2:** 1 Test fehlgeschlagen, 4064 bestanden.

**Häufigkeit:** manchmal — der Test hängt am Zeitfenster zwischen dem
Verbindungsaufbau und der Bearbeitung des Hallo.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | CI (GitHub-gehosteter Runner), Job `verify` |
| Commit | `0960dbe63f` (PR #1763) |
| Node-Version | die des Runners |
| Adapter | dummy |
| Repro-Weg | CI-Log; lokal 5 von 5 Läufe grün |

## Logs

```text
FAIL  apps/hub/test/server-ws.test.ts > hub server — WS-Tail, hubctl tail, Diff
      > WS tail: hello → events flow with gapless seq deltas
AssertionError: expected 4 to be 1
 ❯ apps/hub/test/server-ws.test.ts:235:23
    235 |         expect(e.seq).toBe(prev + 1);
 Test Files  1 failed | 554 passed | 1 skipped (556)
      Tests  1 failed | 4064 passed | 31 skipped (4096)
```

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|
| Unit | `apps/hub/test/server-ws.test.ts`, „gapless seq deltas“ | grün, solange kein Live-Ereignis vor der Bearbeitung des Hallo ankommt |

Der Test nimmt an, der erste `events`-Stapel beginne bei Seq 1.

## Eingrenzung

`apps/hub/src/features/sessions/presentation/ws.ts:90–102` abonniert den
Strom beim Verbindungsaufbau und schickt gepufferte Live-Ereignisse mit
`flush()` sofort raus. `replaying` — das `flush()` anhält — wird erst in
`replay()` gesetzt (`ws.ts:111–112`), und das läuft erst bei der Bearbeitung
von `hello` (`ws.ts:147–153`). Kommt zwischen dem Abonnement und dem Hallo ein
Live-Ereignis (Seq 4), geht es vor den Nachhol-Seiten (1–4) heraus. Der Test
(`server-ws.test.ts:231–238`) verlangt über alle empfangenen Stapel in
Ankunftsreihenfolge `seq === prev + 1` und scheitert dann am ersten Stapel.

PR #1763 berührt diese Dateien nicht (`git diff --stat origin/main...HEAD`
für `ws.ts`, Infrastruktur, Präsentation und Composition der Sessions: leer).

## Offen

Ob der Server bis zum Hallo keine Live-Ereignisse schicken soll (ein
Verhalten) oder der Test nur die Reihenfolge nach der Grundlinie misst (nur
der Test), ist die Entscheidung der Behebung.

Betroffen ist ein Client, der mit `lastSeq: 0` an einer Session connected, die
schon Ereignisse hat und weiter meldet — der Fall des Tests. Der Client der
PWA nimmt nur Ereignisse nach seinem letzten Seq an
(`apps/pwa/src/shared/session/ws.ts:194–215`): Kommt bei `lastSeq: 0` erst
der Live-Stapel (4), sind die Seiten danach (1–4) für ihn nichts Neues, und er
meldet eine Lücke ab 1. Die PWA lädt den Verlauf einer Session vorher per REST
und verbindet sich mit dem letzten bekannten Seq; dort liegt die Seq 4 um
eins hinter ihrem Stand, und die Nachhol-Seite ist ein Duplikat, das sie
verwirft.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
