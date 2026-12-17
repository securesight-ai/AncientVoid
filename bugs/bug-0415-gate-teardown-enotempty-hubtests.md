---
id: BUG-0415
slug: gate-teardown-enotempty-hubtests
status: done
severity: S3
area: hub
instance: dev
commit: "ef28a42ec"
forge: ""
epic: "EPIC-P112"
created: 2026-12-17
reporter: "Abschluss-Verifikation P112 (Agent)"
---

# BUG-0415 — `npm run gate` auf main wechselt zwischen roten Hub-Tests (Teardown-Wettlauf)

## Gesehen

`npm run gate` auf `main` ef28a42ec (frischer `npm ci`, 16 Kerne) brach beim Schritt `npm test` ab, dreimal an
einer anderen Datei: `server-ws.test.ts` (`ENOTEMPTY … rmdir …/sessions/<id>`), danach
`swarm.integration.test.ts` (gleicher Fehler), danach ein Zeitlimit in `server-ws.test.ts` beim Start von
`hubctl tail -f`. Jede Datei allein: grün (`server-ws` 6 von 6).

## Ursache

Dasselbe Muster wie [BUG-0370](bug-0370-tutorial-teardown-enotempty.md): `app.close()` kehrt zurück, bevor der
letzte Flush der Session-Ordner endet; das rekursive Löschen trifft einen Ordner, der noch beschrieben wird.
BUG-0370 sicherte eine von 91 Dateien und kündigte den Sammel-Fix an. Zählung heute: 418 Stellen in 233
Testdateien ohne Wiederholung. Das Zeitlimit: `hubctl` startet als frischer Prozess, allein 2,3 s für den
ganzen Fall, das Limit für die erste Ausgabe war 5 s.

## Fix

- `rm`/`rmSync` mit `{ recursive: true, force: true }` in `apps/hub/test` bekommen `maxRetries: 10, retryDelay: 100`
  (wirkt nur beim Löschen; `force` bleibt, ein Prüfschritt wird nicht berührt).
- Ausgenommen sind 47 Dateien, deren Abdruck `check:core-migration` (Regel 6) einfriert. Sie bleiben unverändert,
  weil das Inventar keine Prüfung aufweichen darf; ihr Teardown bleibt anfällig, bis ein Mensch `testChanges`
  freigibt.
- `server-ws.test.ts`: Wartegrenze auf die erste `hubctl`-Ausgabe 5 s → 15 s.

## Nachweis

Gate auf dem Stand mit Fix: alle Schritte vor `test:e2e` grün, `npm test` 712 Dateien / 5658 Tests grün.

## Weitere Befunde aus demselben Lauf (nicht Teil dieses Fixes)

- `e2e/specs/terminal.spec.ts:394` scheitert auf diesem Host allein reproduzierbar (2 von 2), mit leerem `HOME`
  grün (2,5 s): das Terminal des Tests startet eine interaktive Shell und liest die `~/.bashrc` des Rechners;
  deren Prompt-Ausgabe scrollt die Ansicht nach unten. Das E2E-Terminal braucht eine isolierte Shell-Umgebung.
- `e2e/specs/repo-galaxie.spec.ts:115` lief im vollen Lauf in das 30-s-Limit, allein 2 von 2 grün (2,6 s):
  lastabhängig, Ursache nicht untersucht.
- `apps/hub/test/features/fleet/fleet-routing.test.ts` („streams a remote session's events through the home hub“)
  lieferte einmal im vollen Lauf `[4, 1, 2, 3, 4]` statt `[1, 2, 3, 4, 5]`: ein Live-Ereignis überholt den Replay
  im Fleet-Tail. Einmal in fünf vollen Läufen, allein 3 von 3 grün. Möglicher Reihenfolgefehler im Produktcode
  (Replay gegen Live-Push), nicht untersucht, nicht als Flake belegt.
