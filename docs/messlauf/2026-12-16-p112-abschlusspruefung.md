# P112 · Abschlussprüfung nach §7 am 16.12.2026

Prüfstand `main` 92827680b (letzter Beleg des Epics: #1306). Die danach
gemergten PRs gehören zu P113 und sind nicht Teil des Gate-Laufs; der
Nachprüfungsblock weiter unten steht auf dem späteren `main` 27c002536.
Maßstab: [P112 §1 und §7](../../epics/EPIC-P112-architektur-note-1.md),
Messregeln nach Skill `messlauf`.

Prüfstand omarchy, Ryzen 7 5800X (8 Kerne, 16 Threads), Arch Linux,
Kernel 7.2.15-1-omarchy, Node 26.13.1, Playwright 1.65.2 mit
Chrome for Testing 159.0.8154.6. Wegwerf-Worktree von demselben Commit,
frisch mit `npm ci` installiert.

## Erster Lauf — abgebrochen, zählt nicht

15:53 bis 16:36 MEZ, Worktree im tmpfs `/tmp`. Die Gate-Kette und `npm test`
waren grün (702 Dateien, 5591 Tests, 11 übersprungen). Im E2E endete der Lauf
bei Fall 537 mitten in der Zeile: Das Benutzerkonto hatte sein Quota auf dem
tmpfs überschritten. Beleg: `test-failed-1.png` des letzten Falls ist 0 Bytes
groß, die Logdatei bricht innerhalb einer Zeile ab. Das ist ein Fehler der
Prüfumgebung, kein Produktbefund. Der Lauf wird nicht als Pass gezählt.

## Zweiter Lauf — `npm run gate`

Start 15:39:24 UTC, Ende 17:15:27 UTC (1 h 36 min), Worktree auf der Platte
unter `/var/tmp`, Commit 92827680b. Load (1 Minute) beim Start 2,89
(5 Minuten 6,57, 15 Minuten 7,97), am Ende 5,72 (6,08; 7,78).

| Schritt | Ergebnis |
|---|---|
| `check:*`, Typecheck, Lint (22 Skripte der Gate-Kette) | grün |
| `npm test` (Tier A und B) | 702 Dateien bestanden, 1 übersprungen; 5591 Tests bestanden, 11 übersprungen |
| `npm run test:e2e` (mobile, tablet, desktop) | 1086 bestanden, 24 übersprungen, 3 erst im Wiederholungslauf bestanden (1,6 h) |
| `npm run gate` gesamt | Exit 0 |

Erst im Wiederholungslauf bestanden (im ersten Versuch jeweils fehlgeschlagen,
bei Load 5 bis 8):

- [mobile] `e2e/specs/progress.spec.ts:166` › Handy: mit Plan trägt die Zeile
  Balken und Zähler, Antippen öffnet die Liste des Agenten
- [mobile] `e2e/specs/voice-local.spec.ts:165` › Bei schon verborgenem Dokument
  ist das Mikrofon-Signal maßgeblich (BUG-0177)
- [desktop] `e2e/specs/herausloesen.spec.ts:120` › AC-P43-7: Scrollposition
  einer herausgelösten Ansicht überlebt das Öffnen des Fensters

`check:architektur -- --status` auf demselben Commit: N1–N20 am Ziel,
N18 650 Dateien, 4444 Tests, 13707 Erwartungen.

## K8 — `npm run loadtest`

Abnahmezahl: 596 Ereignisse/s ohne Verlust, Ruhelauf auf EVO
([Messbericht 16.12.](2026-12-16-p112-k2-k7.md)). Im Gate ist der Lasttest
als Testdatei enthalten (bestanden). Ein dritter Ruhelauf wurde nicht
gefahren; die drei Läufe im nächsten Block sind eine Funktionsprobe.

## Nachprüfung auf `main` 27c002536

Stand 19:25 UTC, nach den an diesem Tag gemergten P113-PRs (#1269, #1304,
#1315 bis #1341). Gleicher Rechner, Load um 10.

- `check:architektur -- --status`: N1–N20 am Ziel; N18 651 Dateien, 4462
  Tests, 13767 Erwartungen.
- `check:di` (N10 = 0), `check:feature-cycles` (Hub: größter Zyklus 0),
  `check:arch-ratchet` (keine Baseline-Datei), `check:max-lines` (0
  Ausnahmen), `check:knip`, `check:workspace-links`: grün.
- K8, drei Läufe von `node scripts/loadtest.mjs` bei Load 14,7 (fünf
  gleichzeitige Testläufe anderer Aufgaben): alle bestanden, keine Session
  hat Ereignisse verloren; 219, 206 und 174 Ereignisse/s über alle 20
  Sessions, RSS 285 bis 306 MB.

## Gehostete Läufe auf demselben Commit

[Nightly-Lauf 49825806926](https://github.com/securesight-ai/AncientVoid/actions/runs/49825806926)
(per Hand ausgelöst, `main` 92827680b, 14:55 UTC):

| Job | Ergebnis |
|---|---|
| `prepare` | grün |
| `k8` | grün |
| `e2e-shards (1)` bis `(4)`, `e2e` | grün |
| `vitest-full` | rot: 1 Test, siehe unten |

Rot ist `apps/hub/test/features/sessions/activity-register-restart.test.ts` ›
„BUG-0209: ein beim Zugende offener Werkzeugaufruf hält die Session nicht auf
working“ (Lauf-Ticket [#1270](https://github.com/securesight-ai/AncientVoid/issues/1270)).
Einordnung: Testfehler, nicht Produkt. Der Test wartete auf den Status
`idle` und las das Journal einmalig; `session.turn_end` folgt auf den Status,
unter I/O-Last fehlte es dann. Lokal mit acht fsync-Schreibern auf derselben
Platte 4 von 30 Läufe rot, nach der Korrektur 30 von 30 grün. Akte:
[BUG-0406](../../bugs/bug-0406-activity-register-liest-journal-nach-status.md),
behoben in #1341.

## Was das nicht sagt

- Die drei K8-Läufe auf 27c002536 sind keine Abnahmemessung: 174 bis 219
  Ereignisse/s liegen unter dem Barwert von 500, weil der Rechner mit Load
  14,7 belastet war. Über die Ruheleistung sagt das nichts; die gilt nur für
  den EVO-Prüfstand aus dem Messbericht.
- Das Gate lief nicht auf einem ruhigen Rechner: Bis zu sieben feste
  Testläufe anderer Sitzungen liefen gleichzeitig. Die drei Fälle oben
  bestanden erst im Wiederholungslauf; ob sie bei Ruhe im ersten Versuch
  bestehen, ist nicht gemessen. Langsame Fälle sind deshalb nicht belastbar,
  bestandene Fälle schon.
- Der gehostete Lauf lief auf Node 24, der lokale auf Node 26.
- Ein grüner Gate belegt, was die Gates messen: Compiler, Typen, Tests. Er
  bewertet nicht die Angemessenheit der Architektur; das ist die
  [Bewertung](../2026-12-16_architektur-bewertung.md).

## Nachprüfung auf `main` ef28a42ec (17.12.2026)

Frischer `npm ci`, Node 26.12, 16 Kerne, Gate ohne Eingriff in Regeln oder Grenzen.

- Alle Schritte bis `npm test` grün, darunter `check:architektur`, `check:architektur-note1`, `check:di`,
  `check:core-migration`, `check:max-lines`, `check:feature-cycles`, `typecheck` und `lint`.
- `npm test` war auf `main` nicht stabil grün: drei Läufe, drei verschiedene rote Dateien (Teardown-Wettlauf
  `ENOTEMPTY`, ein zu knappes Startlimit). Behoben in [BUG-0415](../../bugs/bug-0415-gate-teardown-enotempty-hubtests.md);
  danach 712 Dateien, 5658 Tests grün.
- `npm run test:e2e`: 1124 grün, 51 übersprungen, 2 rot. `repo-galaxie.spec.ts:115` besteht allein (2 von 2);
  `terminal.spec.ts:394` scheitert auf diesem Rechner wegen der `~/.bashrc` und besteht mit leerem `HOME`.
  Beides steht in BUG-0415; ein grüner `e2e`-Lauf im gehosteten CI bleibt der Beleg für die DoD.
- Die Note bleibt offen beim Eigentümer (T000.59).
