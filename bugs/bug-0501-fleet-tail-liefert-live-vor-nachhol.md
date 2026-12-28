---
id: BUG-0501
slug: fleet-tail-liefert-live-vor-nachhol
status: done
severity: S3
area: hub
instance: dev
commit: "39a753e4b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1930"
epic: ""
created: 2026-12-28
reporter: "Agent (EPIC-P110 T110.7, lokaler Testlauf nach Merge von main)"
---

# BUG-0501 — Der Ereignis-Strom einer Session über den Home-Hub zeigte unter Last ein Live-Ereignis vor dem Nachhol-Auftrag

## Gesehen

Im lokalen Lauf über 96 Testdateien war
`apps/hub/test/features/fleet/fleet-routing.test.ts > fleet routing (T6.4, ADR-0017) > streams a remote session's events through the home hub`
rot:

```text
AssertionError: expected [ 4, 1, 2, 3, 4 ] to deeply equal [ 1, 2, 3, 4, 5 ]
 ❯ apps/hub/test/features/fleet/fleet-routing.test.ts:151:30
```

Der Test öffnet den Schwanz einer Session auf dem Peer über den Home-Hub
(`/api/hosts/home-server/events/<id>/tail`), grüßt mit `lastSeq: 0` und sammelt die
Folgenummern der ersten fünf Ereignisse. Empfangen wurden `4, 1, 2, 3, 4`: ein
Live-Ereignis stand vor dem Nachhol-Auftrag, und die 4 kam zweimal.

Der Lauf gehörte zu keinem dieser Bereiche: Der Zweig änderte `features/netz`, die
Testdatei ist auf `main` unverändert.

## Erwartet

Nach `hello` mit `lastSeq: 0` kommen die Ereignisse in Folgenummer: `1, 2, 3, 4, 5`.

Offen ist, was der Ausfall zeigt: ein Nachhol-Rennen im Hub oder nur den Test, der
den Zeitpunkt des Live-Ereignisses nicht steuert. Beides wäre zu beheben — das eine
im Strom, das andere im Test.

## Repro

**Nicht über PWA oder `hubctl` bestätigt.** Gesehen nur als Testausfall unter Last:

1. `npx vitest run apps/hub/test/features/netz apps/hub/test/features/fleet apps/hub/test/composition apps/hub/test/route-inventory.test.ts packages/contracts/test scripts/check-context.test.mjs` — 96 Dateien, direkt nach einem Typecheck auf derselben Maschine.
2. Ergebnis: `Tests 1 failed | 839 passed (840)`; einzige rote Datei `fleet-routing.test.ts`, einziger roter Fall der oben genannte.
3. `npx vitest run apps/hub/test/features/fleet/fleet-routing.test.ts` allein, unmittelbar danach: `Tests 8 passed (8)`.

**Häufigkeit:** einmalig — derselbe Test lief in einem früheren weiten Lauf an demselben Tag grün (81 Dateien, 710 Fälle, mit `apps/hub/test/features/fleet`).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hubs im Prozess) |
| Commit | `39a753e4b` (Sitzungszweig; `fleet-routing.test.ts` identisch zu `main` `7202f731d`) |
| Node-Version | v26.13.1 |
| Adapter | dummy |
| Repro-Weg | keiner — nur Test |

## Logs

Die Hub-Instanzen der Testdatei zeichnen nur reguläre Requests; kein Fehler im Log.
Der einzige Beleg ist die Assertion (oben).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/fleet/fleet-routing.test.ts` | allein grün, unter Last einmal rot |

Der Test sieht den Fall, aber er unterscheidet nicht zwischen Strom und Test: Er
löst das Live-Ereignis nicht zu einem gewählten Zeitpunkt aus. Für die Unterscheidung
braucht es einen Fall, der das Live-Ereignis erst auslöst, nachdem der Client die
nachgeholten Rahmen empfangen hat — oder bewusst dazwischen.

## Eingrenzung

Offen. Nicht geprüft: Der Schwanz abonniert Live-Ereignisse, bevor der Nachhol-Auftrag
abgeschickt ist.

Verwandt: [BUG-0473](bug-0473-ws-tail-test-reihenfolge-vor-hallo.md) — ein anderer
WS-Tail-Test erwartete eine Reihenfolge, die der Server vor dem Hallo nicht zusichert.
Hier grüßt der Test erst nach `open`; ob die 4 vor der Verarbeitung des Hallo ankam,
zeigt der Ausfall nicht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`

## Ursache und Fix (28.12.2026)

Es war der Strom, nicht der Test: `presentation/ws.ts` abonnierte beim Verbinden und sendete Live-Ereignisse
sofort, also auch vor dem `hello`. Ein Client, der mit `lastSeq: N` wiederkommt, verwirft danach alles bis zur
Folgenummer des Live-Ereignisses und verliert die Lücke. Live-Ereignisse warten jetzt bis zur Historie.
Wächter: `apps/hub/test/features/sessions/ws-before-hello.test.ts` (ohne Fix rot: `[4,1,2,3,4]`, `[4,3,4]`).
