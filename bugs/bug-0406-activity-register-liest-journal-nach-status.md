---
id: BUG-0406
slug: activity-register-liest-journal-nach-status
status: done
severity: S3
area: tests
instance: ci
commit: "92827680b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1340"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Nightly-Lauf-Ticket #1270 (EPIC-P113, Agent)"
---

# BUG-0406 — Aktivitätsregister-Test liest das Journal, sobald der Status `idle` ist: unter I/O-Last fehlt `turn_end`

## Gesehen

Im Nightly ist `vitest-full` rot, genau ein Test in
`apps/hub/test/features/sessions/activity-register-restart.test.ts`:
„BUG-0209: ein beim Zugende offener Werkzeugaufruf hält die Session nicht auf
working“. Erster roter Lauf: 49825806926 auf `main` 92827680b (16.12.2026,
14:55 UTC). Der nächste geplante Lauf 49835048182 auf dae27917d hatte
`vitest-full` ebenfalls rot; den Testnamen dieses Laufs hat das Ticket nicht
mehr gezeigt, weil es der danach gestartete Lauf 49837197658 überschrieb
(der scheiterte in `prepare`, siehe BUG-0393).

Lokal reproduziert: Temp-Verzeichnis auf der Platte (btrfs) und acht
gleichzeitige Schreiber mit `fsync` auf derselben Platte. 30 Läufe der Datei,
4 rot, alle mit derselben Zusicherung:

```text
AssertionError: expected [ …(8) ] to include 'session.turn_end'
```

Ohne Last und mit Temp auf tmpfs: 62 Läufe grün (davon 12 mit einem geteilten
Prozessorkern).

## Erwartet

Der Test ist auf einer ausgelasteten Platte grün, mit denselben Zusicherungen.

## Repro

Voraussetzung: `npm ci`, Ausführung im Repo. Temp auf einem Dateisystem mit
echtem `fsync` (nicht tmpfs).

1. `export TMPDIR=/var/tmp/av-io; mkdir -p "$TMPDIR"`.
2. Acht Schreiber starten: `while :; do dd if=/dev/zero of=$TMPDIR/s<i> bs=1M count=8 conv=fsync; rm -f $TMPDIR/s<i>; done`.
3. `CI=true AV_HOSTED_RUNNER=1 npx vitest run apps/hub/test/features/sessions/activity-register-restart.test.ts` etwa 30-mal wiederholen.

**Ergebnis nach Schritt 3:** vor dem Fix etwa jeder siebte Lauf rot mit der
Zusicherung oben. **Häufigkeit:** manchmal (4 von 30 unter I/O-Last, sonst nie)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-Actions-Runner `ubuntu-latest` (Nightly `vitest-full`) und lokal |
| Commit | `92827680b` (CI), `d92a8f62e` (lokale Repro) |
| Node-Version | 24 (CI), 26.13.1 (lokal) |
| Adapter | dummy (Test-Adapter `endsWithOpenActivity`) |
| Repro-Weg | `npm test` im Nightly; vitest-Einzeldatei lokal |

## Logs

Auszug aus dem roten Nightly-Lauf 49825806926 (Lauf-Ticket #1270, gelesen
am 16.12.2026 um 16:05 UTC):

```text
| vitest-full | failure | 1 | 1 |
| `apps/hub/test/features/sessions/activity-register-restart.test.ts` | 1 | 0 | 0 |
- … › BUG-0209: ein beim Zugende offener Werkzeugaufruf hält die Session nicht auf working
```

Auszug aus dem lokalen Repro (4 von 30 Läufen, Wortlaut gleich):

```text
× BUG-0209: ein beim Zugende offener Werkzeugaufruf hält die Session nicht auf working 443ms
AssertionError: expected [ …(8) ] to include 'session.turn_end'
```

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/sessions/activity-register-restart.test.ts:104` | unter I/O-Last zeitweise rot |

## Eingrenzung

Kein Produkttreffer, eine Zeitrenne im Test. `apps/hub/src/features/sessions/application/session-turn.ts:120-121`
setzt den Status `idle` und journalisiert erst danach `session.turn_end`. Der
Test wartete auf den Status und las das Journal einmalig; unter I/O-Last war
`turn_end` dann noch nicht geschrieben. Gleiche Klasse wie
[BUG-0217](bug-0217-aktivitaetsregister-zeitkritisch-auf-hosted-runner.md),
behoben am 23.11.2026 für den Nachbarfall in derselben Datei.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`

## Fix (16.12.2026)

**Ursache:** `activity-register-restart.test.ts:104` wartete auf den Status
`idle` und las danach das Journal einmalig.

**Änderung:** Der Test wartet auf das Ereignis, das er zusichert
(`session.turn_end` im Journal, asynchrone Prüfung in `waitFor`), und prüft
zusätzlich den Status `idle`. Die drei Zusicherungen zu `activity_end`,
`turn_end` und `activity_pending` sind unverändert. Kein Produktcode.

**Tests:** `npx vitest run apps/hub/test/features/sessions/activity-register-restart.test.ts`
7/7 grün. Unter derselben I/O-Last wie im Repro 30 von 30 Läufen grün (vorher
4 rot). Die vier anderen Stellen der Datei, die auf `idle` warten, lesen danach
kein Journal und bleiben unverändert.

**Grenzen:** Die Reihenfolge Status-vor-Ereignis im Hub bleibt. Ein Leser, der
nach dem Status das Journal liest, kann `turn_end` noch vermissen; die PWA
liest den Strom, nicht den Status.
