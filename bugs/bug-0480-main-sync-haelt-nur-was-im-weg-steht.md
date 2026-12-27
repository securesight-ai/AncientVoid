---
id: BUG-0480
slug: main-sync-haelt-nur-was-im-weg-steht
status: done
severity: S3
area: hub
instance: dev
commit: "9bd87fbeb"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1819"
epic: "EPIC-P67"
created: 2026-12-27
reporter: "Messung an den Ereignisjournalen des laufenden Hubs (27.12.2026); Repro mit echtem Git-Arbeitsordner im Unit-Test"
---

# BUG-0480 — Main-Sync hält auf jede ungesicherte Datei, auch wenn der Merge sie nicht berührt

## Gesehen

Der Main-Sync überspringt jede Session, deren Arbeitsordner nicht sauber ist. Auch eine
unvertrackte Ablage (`?? output/`) oder der Hook-Wrapper-Stand des Starter-Werkzeugs
(` M .githooks/commit-msg`, ` M .githooks/pre-push`, Maschinenzustand nach `docs/entire.md`)
hält den Merge auf, obwohl `origin/main` diese Pfade nicht mitbringt:
`skipped (dirty-worktree: ?? output/)`. `origin/main` kommt in solchen Sessions nur an, wenn
von Hand aufgeräumt wird.

## Erwartet

EPIC-P67 §3.3: Der Arbeitsordner ist sauber **oder** der Merge berührt nachweislich keine
ungesicherte Datei. Was der Merge nicht anfasst, bleibt liegen und hält ihn nicht auf. Was er
anfasst, hält ihn weiter auf — der Arbeitsordner bleibt dann unverändert.

## Repro

Voraussetzung: Hub läuft; Session mit isoliertem Arbeitsordner, wartend; `origin/main` hat
einen neuen Commit an einer anderen Datei.

1. Im Arbeitsordner der Session eine Datei ablegen, die `origin/main` nicht kennt
   (`mkdir -p output; echo x > output/notiz.txt`).
2. `hubctl main-sync <sessionId> --apply` — oder den Scheduler laufen lassen.

**Ergebnis nach Schritt 2:** `skipped (dirty-worktree: ?? output/)`; Ereignis
`workspace.main_sync_skipped`; `HEAD` des Arbeitsordners unverändert.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `9bd87fbeb` (laufender Hub; die Prüfung ist seit T106.41 unverändert) |
| Node-Version | 26 |
| Adapter | egal |
| Repro-Weg | hubctl (`hubctl main-sync <sessionId> --apply`), Unit-Test mit echtem Git |

## Logs

Aus den Ereignisjournalen, Zeitraum 2026-12-24T00:49Z bis 2026-12-27T08:25Z (Stand 27.12.,
10:25 Uhr): 464 Übersprünge mit `dirty-worktree` in acht Sessions, 31 erfolgreiche Merges im
selben Zeitraum.

```text
124  ?? output/
149   M .githooks/commit-msg, M .githooks/pre-push
191  ungesicherte Änderungen an Quelltext (dort kommt es darauf an, ob der Merge dieselben Dateien mitbringt)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/workspace/main-sync-engine.test.ts` | sieben von sieben Tests rot: vier, die der Merge nicht berührt (übersprungen bzw. geworfen statt angewendet), drei haltende (die Meldung nannte die Zeile von `git status` statt des Pfads) |

## Eingrenzung

`apps/hub/src/features/workspace/application/main-sync-engine.ts:117-120` (`apply`): Jede
Zeile von `git status --porcelain` führte zum Überspringen — ohne zu fragen, ob der Merge
diese Pfade mitbringt.

## Behebung

- Vor dem Merge steht fest, was er nicht durchlässt (`unsavedInMergePath`):
  - Vorgemerkte Änderungen halten jeden echten Merge auf, welchen Pfad sie betreffen (git
    verweigert ihn sonst). Ein Fast-Forward lässt sie liegen wie jede ungemerkte Änderung
    (Review auf #1822, Befund 1).
  - Ungemerkte und unvertrackte Pfade halten nur auf, wenn der Merge sie mitbringt — das
    sind die Pfade, die sich zwischen Zusammenführungsbasis und Ziel geändert haben.
- Alles andere bleibt unverändert liegen, bei Fast-Forward und bei echtem Merge.
- Die Überspring-Meldung nennt die Pfade, die im Weg sind.
- Die Prüfung liest Listen mit jeder unvertrackten Datei einzeln. Ab rund 21 000 Dateien
  überschritt die Liste den Node-Standard von 1 MiB und die Prüfung warf; die zwei Listen lesen
  jetzt mit 64 MiB Puffer (Review auf #1822, Befund 2).
- Was git trotzdem verweigert (etwa eine unvertrackte Datei dort, wo der Merge ein
  Verzeichnis anlegt), bricht `apply` wie bisher ab; der Arbeitsordner steht dann wieder auf
  dem alten Stand.
- `measure().clean` bleibt die rohe Messung: „nicht sauber“ heißt dort weiter „irgendetwas
  ungesichert“. Geändert hat sich nur das Anwenden. Die Option `allowDirty` der Maschine
  hatte keinen Aufrufer und ist entfernt.
- ADR-0088 hat den Nachtrag, was „sauber“ heißt. [INFERENCE] Der echte Ablauf am laufenden
  Hub ist erst nach dem Rollout belegbar.
