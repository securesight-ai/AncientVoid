---
id: BUG-0370
slug: tutorial-teardown-enotempty
status: done
severity: S3
area: hub
instance: ci
commit: "bd8f9bd2"
forge: ""
epic: "P106"
created: 2026-12-09
reporter: Agent (Gate von PR #957)
---

# BUG-0370 — Tutorial-Teardown scheitert an ENOTEMPTY im eigenen Temp-Ordner

Status: **Behoben** — Fix in PR #960 (gemergt).
Gefunden: 09.12.2026, PR #957 (`^ F core: Code-Flaeche in ihre eigene Schicht`),
Workflow `ci.yml`, Job `verify` (Lauf 48353280221, Branch `feat/p106-t106-57-code`).
Betroffen: `apps/hub/test/tutorial-schritte.test.ts` (Tier A, PR-Gate).

## Symptom

Im PR-Gate fällt genau eine Datei von 5080 Fällen; der Rest von `test:fast` ist
grün. Im JUnit-Bericht des Laufs (Artifact `vitest-junit`):

```
DATEI: apps/hub/test/tutorial-schritte.test.ts | failures: 1
FALL: Tutorial erste Schritte — ausführbare Blöcke
ENOTEMPTY: directory not empty, rmdir '/tmp/ancientvoid-tutorial-RbhyXQ/sessions/01c5518d-1eae-4311-ad85-2bad49882b20'
```

Die PR selbst hat die Tutorial-Datei nicht berührt; das Gleiche passierte auf
einem frischen Unterbau (`main` 2a5c58f4), also unabhängig vom Inhalt des PRs.

## Was der Test tut

`beforeAll` legt ein eigenes Temp-Verzeichnis an (`mkdtemp(tmpdir/ancientvoid-
tutorial-)`), der Fall fährt den Tutorial-Ablauf durch den Hub und schreibt dabei
Session-Verzeichnisse (`sessions/<uuid>/…`). `afterAll` schliesst die App und
löscht den Ordner:

```ts
await app.close().catch(() => undefined);
await rm(dir, { recursive: true, force: true });
```

## Warum es kippt

`app.close()` ist zurück, aber nicht jede Nacharbeit ist beendet: Flush von
Event-Store/Snapshot und das Anlegen von Session-Ordnern laufen asynchron weiter.
Unter der Parallelität von `test:fast` (Fork-Pool, 5080 Fälle, Runner-IO) trifft
das rekursive Löschen auf einen Ordner, der gerade erst wieder beschrieben wird →
`ENOTEMPTY`. Das ist ein Wettlauf im **Teardown**, nicht im Prüfschritt: derselbe
Fall läuft lokal dreimal von dreimal grün.

Beleg, dass es nicht an diesem PR liegt:
- lokal, dreimal direkt nach einander: `Tests 2 passed (2)` jeweils;
- im Lauf 48350693913 (gleicher Branch, anderer Stand) verschwand die Datei im
  Abbruch des Laufs, im Folge lauf tritt sie wieder auf — nicht reproduzierbar am
  Inhalt.

## Fix

Im Teardown dem Löschen die in Node eingebauten Wiederholungen geben
(`maxRetries`/`retryDelay` greifen genau bei `ENOTEMPTY`/`EBUSY`), damit der
Rest-Flush abklingt, bevor der Ordner verschwindet. Ein Test, der beim Aufräumen
verliert, darf kein Gate-Blocker sein; ein echter Close-Fehler bleibt sichtbar,
weil nur das Löschen wiederholt wird.

## Nach der Korrektur zu prüfen

Ausgeführt: derselbe Wettlauf nachgebaut (Temp-Ordner, rekursives Löschen gegen
fortlaufende Schreibungen in `sessions/`), je zwölf Versuche —
**ohne** Wiederholung 12/12 `ENOTEMPTY`, **mit** `maxRetries: 10, retryDelay: 100`
12/12 durchgelaufen. Der Fall selbst bleibt unberührt und läuft danach dreimal von
dreimal grün (`Tests 2 passed (2)` je Lauf); `typecheck` 0, `lint` leer.
Der Retry wirkt nur im Aufräumen — ein fehlerhafter Prüfschritt bleibt rot.

## Gleiche Stelle im Rest des Testschatzes (nicht Teil dieses Fixes)

Das Muster `rm(dir, { recursive: true, force: true })` ohne Wiederholung steht in
**91 Testdateien** unter `apps/hub/test/`. Geflankt ist bisher eine davon. Sammel-
Fix (eigentliche Aufräum-Helfer) als eigene Aufgabe, damit nicht 91 Dateien in
einem PR bewegen.

## Wie dieser Fix verloren ging (und wieder da ist)

Der Commit `6172cc84` (in #957 gemergt) kündigt in seinem Text Teständerung **und**
diese Akte an, enthält aber nur `PROGRESS.md`. Die beiden Dateien waren in einem
anderen Arbeitsbaum gelandet — derselbe Sitzungszusammenhang hat in `git worktree`s
gearbeitet, und ein Pfad war verwechselt. Beim Nachbau fiel außerdem auf: die
kopierte Testdatei stammte von einem alten Stand (`e7bee5a9`) und hätte die
Sessions-Flächen-Bindung von main zurückgedreht. Der Fix sitzt jetzt sauber auf dem
Stand von main: **4 eingefügte, 1 gelöschte Zeile** in
`apps/hub/test/tutorial-schritte.test.ts`, danach dreimal `Tests 2 passed (2)`.

## Behoben

Behoben durch PR #960 (`^ F hub: Tutorial-Teardown haelt dem Wettlauf stand`), weitergeführt mit dem Test-Teardown in #1379 (BUG-0415). Akte nachgezogen (EPIC-P112, Stand 18.12.2026).
