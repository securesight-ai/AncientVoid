# EPIC-P119 — Session-Oberfläche: Platz, Reiter, Browser und Pläne

**Status:** Abgeschlossen (20.12.2026; Menschen-Abnahme nach P000 verschoben, T000.66; Nutzerauftrag 19.12.2026; Tracker [#1480](https://github.com/securesight-ai/AncientVoid/issues/1480)). Die Aufgaben waren je ein PR gegen `main`. · **Phase:** P119 · **Dauer:** 2–3 Karten
**Abhängigkeit:** fachlich keine offene. P119 baut auf gelieferten Teilen auf: Reiter und „Mehr“ ([P43](EPIC-P43-ux-next-level.md)), Modus und Modell über der Eingabe ([P15](EPIC-P15-session-steuerung.md)), Run-Leiste ([P20](EPIC-P20-oberflaeche-feinschliff.md)), Browser-Arbeitsplatz ([P39](EPIC-P39-browser-testarbeitsplatz.md)), Führung ([P117](EPIC-P117-multi-modell-sessions.md)). [P118](EPIC-P118-lokale-modelle-zustand.md) ist ein unabhängiger Entwurf.

Startcheck am 19.12.2026 auf origin/main `df3995f0b`:
- Offen gegen main: [#1478](https://github.com/securesight-ai/AncientVoid/pull/1478) (BUG-0426, Vorarbeit dieses Auftrags: ein Link auf eine gelöschte Session meldet sich), #1461 (T112.126, nur Hub-Dateien), #1468 (Entwurf, Hub-Test). Keine Überschneidung mit den Dateien dieses Epics.
- Sessions und Worktrees: die Arbeit läuft in einem Session-Worktree; `refactor/pwa-frames-batch2` ist sauber, der Evo-Worktree schreibt nur eine Messlauf-Datei. Niemand sonst bearbeitet `features/session`, `features/overview` oder `features/browser`.
- Vorher-Messung am Handy (390 × 844, Test-Hub): Steuerung über dem Eingabefeld 188 px hoch, Sprung „neu seit deinem letzten Besuch“ eine eigene Zeile (29 px), Reiter als Text „Chat · Befehle · Mehr“.

## 1. Ziel

Die Session-Ansicht nutzt ihren Platz: Die fünf häufigen Ansichten stehen immer
in der Reiterleiste, über dem Eingabefeld steht eine Zeile statt drei, und der
Browser gehört zu dem Befehl, der einen Dienst startet. Die Karten der Übersicht
zeigen die Kachel-Nummer dort, wo das Auge sie sucht. Und ein Plan des Modells
ist sichtbar, egal welches Harness ihn führt.

Erfolg im [PRD §9](2026-09-12-PRD-Unified-AI-Agent-Command-Center.md) misst sich
an flüssigem Verlauf (K2), sichtbarem Grund statt stillem Versagen (K9) und
Anzeige ohne Netz (K10).

## 2. Scope (In / Out)

| Absicht | Umsetzung | Grenze |
|---|---|---|
| Reiter immer sichtbar | Chat, Änderungen, Git, Suche, Befehle und „Mehr“ in einer Leiste; am Handy Icon-Knöpfe | Bezeichnung bleibt im DOM für Name, Tooltip und E2E |
| „Datei“ heißt „Befehle“ | Der Menüeintrag „Datei“ entfällt; der Dateibaum öffnet aus der Ansicht „Befehle“ | Der Datei-Reiter bleibt für Links und Sprünge erreichbar |
| Eine Zeile über der Eingabe | Modus, Modell, Einmalwahl und Verlauf in einer Zeile; Beschriftung als Zugangsname | Am PC bleiben Beschriftungen, wo sie Platz haben |
| Sprung rechts vom Kontext | „Neu seit deinem letzten Besuch“ steht rechts in der Run-Leiste | Ohne Run-Leiste bleibt der Sprung allein stehen |
| Kachel-Nummer in die Ecke | Nummer der offenen Kachel rechts oben auf der Karte, vor dem Status | Zahl und Tooltip unverändert |
| Browser aus Befehlen | Lautet eine Loopback-Adresse in der Ausgabe eines laufenden Befehls, öffnet der Browser dort; „Im Browser öffnen“ an jedem laufenden Befehl | Kein Eintrag mehr im Menü „Mehr“; kein Öffnen für fremde Adressen |
| Browser als Fenster | Der Browser trägt `…/browser` in der Adresse; am Handy legt ⧉ ihn als eigenes Fenster ab | Am PC unverändert Kachel und ⧉ |
| Führung nur bei Führung | Banner nur für „Hier weiterarbeiten“-Ketten | Einfache Übergabe: nur das ↪ im Kopf |
| Pläne für jedes Plan-Werkzeug | Erkennung auch für op-basierte ToDo-Werkzeuge (pi, omp `todo`); eine pi-Extension meldet `todowrite` | Kein Plan ohne Werkzeug — die Oberfläche erfindet keinen Fortschritt (ADR-0032) |

Nicht Teil: neue Ansichten, Änderung des Verhaltens von Befehlen am Hub, ein
allgemeines Öffnen externer Links im Browser-Arbeitsplatz.

## 3. Design-Details

### 3.1 Reiterleiste

`SessionTabButtons` führt fünf Haupteinträge: Chat (Chat, Verlauf), Änderungen
(diff, bericht; immer sichtbar, ohne Diff mit der Leerzeile „noch nichts
geändert“), Git, Suche und Befehle (code, datei) mit dem Terminal-Symbol statt
des Datei-Symbols. „Mehr“ führt Bericht, Graph, GitLab, Geräte und — wie bisher
— Umgebung nur bei Workspace oder am PC geöffneter Session. Unter 480 px zeigt
die Leiste Icons mit für Bildschirmleser sichtbarer Beschriftung und die Zahl der
geänderten Dateien als Zeichen; ab 480 px und in der Kachel bleibt es beim
heutigen Verhältnis von Icon und Kurzzeichen.

### 3.2 Eine Zeile über dem Eingabefeld

`SessionConfigure` schreibt die Beschriftung jedes Auswahlfelds in `aria-label`
und `title`; die Felder teilen sich die Zeile mit `flex: 1 1 0; min-width: 0`.
Der Verlauf der Eingaben (`ComposerHistory`) rückt als Knopf ans rechte Ende
derselben Zeile. Ab 700 px bleibt die beschriftete Form.

### 3.3 Sprung und Run-Leiste

`SessionRunStrip` setzt den Sprung-Chip rechts neben die Zusammenfassung der
Run-Leiste (`margin-left: auto`, `flex: none`); die Leiste selbst darf schrumpfen
(`min-width: 0`, Ausgabe mit Auslassung). Hat die Run-Leiste keinen Inhalt,
bleibt der Sprung allein in seiner Zeile.

### 3.4 Kachel-Nummer

`SessionRow` setzt `card-tile-no` in die Titelzeile der Karte, vor dem Status.
Der Tooltip nennt weiter „Fenster n — Session ist rechts in dieser Kachel offen“.

### 3.5 Führung

`leadOf` unterscheidet, ob die Session Führungs-Ereignisse trägt oder nur aus
einer Übergabe hervorging (`handoverFrom`). Das Banner zeigt nur eine Kette; die
einfache Übergabe zeigt das ↪ im Kopf. Ein ↪ auf eine gelöschte Session meldet
sich seit [#1478](https://github.com/securesight-ai/AncientVoid/pull/1478).

### 3.6 Browser aus Befehlen

`ActionsPanel` liest die Ausgabe jedes laufenden Befehls (sie wird je Sekunde
neu geladen) nach `http://` oder `https://` auf `localhost`, `127.0.0.1`,
`0.0.0.0` oder `[::1]` mit Port. Der erste Treffer öffnet den Browser genau
einmal je Befehlslauf bei dieser Adresse; `0.0.0.0` wird zu `localhost`. Kein
automatisches Öffnen, während das Antwortfeld einen Entwurf trägt. „Im Browser
öffnen“ steht an jedem laufenden Befehl und öffnet den Browser mit der
gefundenen Adresse, sonst mit leerer Adresse. Der Eintrag „Browser“ im Menü
„Mehr“ entfällt. Sessions eines anderen Rechners haben keinen Browser-Arbeitsplatz
und keinen Knopf.

### 3.7 Browser als Fenster am Handy

Die Adresse `#/sessions/<id>/browser` existiert (`browserHash`). Das Handy folgt
ihr: sie öffnet den Browser-Layer; Schließen nimmt das Suffix zurück. Das
Fenster-Subjekt der Adresse zählt das Suffix, damit ⧉ den Browser statt der
Session ablegt; die Fensterkarte zeigt Symbol und Art „Browser“.

### 3.8 Pläne

`run-progress` liest den Stand heute aus `input.todos` des Aufrufs. Für Werkzeuge
mit Einzelschritten (`todo` in pi und omp: `op`/`action` mit einem Schritt) steht
der ganze Stand im Ergebnis des Aufrufs (`details.todos` oder die gelesene Liste).
Die Faltung nimmt den letzten lesbaren Stand; ein abgeschnittenes Ergebnis zählt
als unlesbar und lässt den vorherigen Stand stehen. Die pi-Extension
`todowrite` meldet die Batch-Form `{ todos: [{ content, status }] }` und wird wie
`ancientvoid-evo` aus dem Repo installiert.

## 4. Aufgaben (Checkliste T119.m)

- [x] **T119.1** Reiterleiste (K2, AC1/AC8). Fünf Haupteinträge, „Datei“ ohne Menüeintrag, Icon-Knöpfe am Handy; `e2e/support/fixtures.ts`, `funktionsinventar.spec.ts`, `layout*.spec.ts` und `docs/funktionsinventar.md` im selben PR. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1488 @11a4427492c1e932ac19c51f5552529148e01176
- [x] **T119.2** Eine Zeile über dem Eingabefeld (K2, AC1). `SessionConfigure`, Verlaufsknopf, CSS; Geometrie in einer Spec für 390 × 844 und 1440 × 900. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1484 @b69958255720e0feaf74f4ef38734d999e2cff25
- [x] **T119.3** Sprung rechts vom Kontext (K2, AC2). `SessionRunStrip`, CSS; `qol.spec.ts` und Geometrie. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1483 @d31586c6c211383398a727b3642cc564fad676e2
- [x] **T119.4** Kachel-Nummer in die Ecke (K9, AC9). `SessionRow`, Geometrie in der Spec zu Kachel-Nummern. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1486 @75c995460d5310c34e182048f2ac7a7e23111a3d
- [x] **T119.5** Führung nur bei Führungskette (K9, AC6). `lead.ts`, `LeadBanner`; Unit-Test und Spec. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1485 @f6720d73b30e228a1d98c2427f736c3bf27699cb
- [x] **T119.6** Browser aus Befehlen (K2/K9, AC3/AC4/AC8). Menüeintrag weg, Adress-Erkennung als reine Funktion mit Test, automatisches Öffnen, Knopf am laufenden Befehl; Spec mit einem Stand-in-Befehl, der eine Adresse ausgibt. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1492 @aed441aee4741e16d395795ac19779f3c8858f86
- [x] **T119.7** Browser als Fenster am Handy (K9, AC5). Route, Fenster-Subjekt, Fensterkarte; `fenster.spec.ts`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1499 @3513f2ea1cd36665c787beb502f99f119502b370
- [x] **T119.8** Pläne für op-basierte Werkzeuge (K9, AC7). Faltung in `run-progress`, Unit-Tests mit pi- und omp-Formen. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1505 @a3e9b72e2ccfbb2679631035ae6d409187f90329
- [x] **T119.9** pi-Extension `todowrite` (Erreichbarkeit, AC7). Extension im Adapter-Paket, Installation wie `ancientvoid-evo`, Eintrag in der Adapter-Matrix. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1505 @a3e9b72e2ccfbb2679631035ae6d409187f90329
- [ ] **T119.10** Menschen-Abnahme am eigenen Gerät (K2). → nach P000 verschoben (T000.66).

Reihenfolge: T119.1–T119.5 sind voneinander unabhängig. T119.6 vor T119.7.
T119.8 und T119.9 sind ein eigener PR nach dem Rest.

## 5. Acceptance Criteria (AC-P119-k)

- **AC-P119-1:** Wenn am Handy (390 × 844) Modus, Modell, Einmalwahl und Verlauf vorhanden sind, dann müssen alle in einer Zeile über dem Eingabefeld stehen und jedes bedienbar bleiben. (← PM119-1) Beweis: Geometrie in `e2e/specs/composer-kopfzeile.spec.ts`.
- **AC-P119-2:** Wenn seit dem letzten Besuch neue Nachrichten da sind und die Run-Leiste Inhalt hat, dann muss der Sprung rechts in derselben Zeile stehen wie die Zusammenfassung. Beweis: `e2e/specs/qol.spec.ts`, Geometrie in derselben Spec.
- **AC-P119-3:** Wenn ein laufender Befehl eine Loopback-Adresse ausgibt, dann muss der Browser genau einmal bei dieser Adresse öffnen; eine andere Adresse öffnet nichts. (← PM119-3) Beweis: reine Funktion in `features/code/test`, Spec mit Stand-in.
- **AC-P119-4:** Wenn das Antwortfeld einen Entwurf trägt, dann darf der Browser nicht von selbst aufgehen; „Im Browser öffnen“ bleibt der Weg. (← PM119-2) Beweis: Spec.
- **AC-P119-5:** Wenn am Handy der Browser offen ist und ⧉ gedrückt wird, dann muss ein eigenes Fenster „Browser“ entstehen, und Schließen des Browsers führt zur Session zurück. (← PM119-4) Beweis: `e2e/specs/fenster.spec.ts`.
- **AC-P119-6:** Wenn eine Session aus einer einfachen Übergabe hervorging und keine Führungs-Ereignisse trägt, dann darf kein Führungsbanner stehen. Beweis: `apps/pwa/test/features/session/lead.test.ts`, `e2e/specs/uebergabe-modal.spec.ts`.
- **AC-P119-7:** Wenn ein Harness seinen Plan über ein op-basiertes ToDo-Werkzeug führt, dann müssen Einträge und Fortschritt erscheinen; ein unlesbares Ergebnis darf keinen Fortschritt vortäuschen. (← PM119-5) Beweis: `apps/pwa/test/features/session/run-progress.test.ts`.
- **AC-P119-8:** Wenn die Reiterleiste einer Session sichtbar ist, dann müssen Chat, Änderungen, Git, Suche und Befehle ohne Menü erreichbar sein, und „Datei“ und „Browser“ dürfen keinen Menüeintrag haben. Beweis: `e2e/specs/funktionsinventar.spec.ts`.
- **AC-P119-9:** Wenn eine Session in einer Kachel offen ist, dann muss ihre Karte die Kachel-Nummer rechts oben in der Titelzeile zeigen. Beweis: Geometrie in der Spec zu Kachel-Nummern.

## 6. Premortem

1. **PM119-1 Quetsche:** Sechs Reiter und drei Auswahlfelder drücken am Handy Tippziele unter die Mindestgröße oder schneiden Text ab. ⇒ Icon-Knöpfe mit Name im DOM, Auswahlen ohne sichtbares Label, `min-width: 0`; Tippflächen in der Spec gemessen, nicht geschätzt. Siehe AC-P119-1.
2. **PM119-2 Überrumpelung:** Der Browser springt auf, während jemand liest oder schreibt. ⇒ Öffnen nur einmal je Befehlslauf und nie bei einem Entwurf im Antwortfeld; am Handy ein Layer mit einem Tipp zu. Siehe AC-P119-4.
3. **PM119-3 Falsche Adresse:** Ein Befehl gibt einen Dokumentations- oder Fehlerlink aus, und der Browser öffnet ihn. ⇒ Nur Loopback-Adressen mit Port aus der Ausgabe des laufenden Befehls. Siehe AC-P119-3.
4. **PM119-4 Fenster ohne Inhalt:** Am Handy legt ⧉ die Session statt des Browsers ab, oder das Fenster bleibt nach dem Schließen leer. ⇒ Der Browser steht in der Adresse, das Fenster-Subjekt zählt das Suffix, Schließen nimmt es zurück. Siehe AC-P119-5.
5. **PM119-5 Erfundener Fortschritt:** Ein op-basiertes Werkzeug meldet einen Schritt, das Ergebnis fehlt oder ist abgeschnitten, und die Leiste zählt trotzdem hoch. ⇒ Stand nur aus dem letzten lesbaren Ergebnis, sonst der vorige Stand. Siehe AC-P119-7.
6. **PM119-6 Modell plant nicht:** Ob ein pi-Modell `todowrite` aufruft, entscheidet das Modell. Planungsunsicherheit, kein Störfall — die Extension beschreibt das Werkzeug so, wie omp es tut; ein Messvergleich gehört zu P84.

## 7. Definition of Done

Jeder PR: gezielte Tests für die geänderte Verhaltensweise rot-dann-grün, Lint
und Typecheck grün, PWA-Bau grün; jede neue Fläche oder jeder neue Ablauf hat
eine Spec in `e2e/specs` (`docs/testing-e2e.md`). Das Epic: `npm run gate`
grün, die CI-Läufe `verify` und `e2e-pr` auf dem letzten PR grün, rote Läufe
allein wegen der Umgebung benannt und nie als Pass gezählt. `check:i18n`,
`check:context`, `check:epics` grün; Texte in de und en aus dem Katalog.
Menschen-Abnahmen liegen in [P000](EPIC-000-testsuite-fuer-menschen.md).

## Retro (20.12.2026)

46 Commits vom 19. bis 20.12.2026, neun Aufgaben mit Code in je einem PR gegen
`main`. Die Menschen-Abnahme am eigenen Gerät liegt in
[P000](EPIC-000-testsuite-fuer-menschen.md) (T000.66).

| AC | Beleg |
|---|---|
| AC-P119-1 — eine Zeile über dem Eingabefeld | `e2e/specs/composer-kopfzeile.spec.ts`, [#1484](https://github.com/securesight-ai/AncientVoid/pull/1484) |
| AC-P119-2 — Sprung rechts vom Kontext | `e2e/specs/qol.spec.ts` („EPIC-P119 T119.3: …“), [#1483](https://github.com/securesight-ai/AncientVoid/pull/1483) |
| AC-P119-3 — Browser öffnet genau einmal bei Loopback | `apps/pwa/test/features/code/loopback.test.ts`, `e2e/specs/browser-aus-befehlen.spec.ts`, [#1492](https://github.com/securesight-ai/AncientVoid/pull/1492) |
| AC-P119-4 — ein Entwurf hält den Browser zurück | `e2e/specs/browser-aus-befehlen.spec.ts` („ein Antwortentwurf hält das automatische Öffnen zurück“), [#1492](https://github.com/securesight-ai/AncientVoid/pull/1492) |
| AC-P119-5 — Browser als eigenes Fenster am Handy | `e2e/specs/fenster.spec.ts` (AC-P119-5), `apps/pwa/test/app/windows/phone-windows.test.ts`, [#1499](https://github.com/securesight-ai/AncientVoid/pull/1499) |
| AC-P119-6 — Führungsbanner nur bei Führungskette | `apps/pwa/test/features/session/lead.test.ts` (T119.5), `e2e/specs/uebergabe-modal.spec.ts`, [#1485](https://github.com/securesight-ai/AncientVoid/pull/1485) |
| AC-P119-7 — Pläne aus op-basierten Werkzeugen | `apps/pwa/test/features/session/run-progress.test.ts` (vier Tests T119.8), [#1505](https://github.com/securesight-ai/AncientVoid/pull/1505) |
| AC-P119-8 — fünf Ansichten ohne Menü | `e2e/specs/funktionsinventar.spec.ts`, `e2e/specs/kleinkram.spec.ts` (T119.1), [#1488](https://github.com/securesight-ai/AncientVoid/pull/1488) |
| AC-P119-9 — Kachel-Nummer rechts oben | `e2e/specs/workspace-tiles.spec.ts` (Geometrie ab Zeile 55), [#1486](https://github.com/securesight-ai/AncientVoid/pull/1486) |

Alle Specs liefen grün in `e2e-pr` auf dem letzten Code-PR
([Lauf 50643901126](https://github.com/securesight-ai/AncientVoid/actions/runs/50643901126)),
dort auch `verify` mit `check:i18n`, `check:context` und `check:epics`. Das
lokale `npm run gate` lief nicht (breite Läufe nur auf Auftrag, 16.11.2026);
die volle Suite fährt `nightly` auf `ci/full-suite`.

**Premortem:** PM119-2, PM119-3, PM119-4 und PM119-5 traten nicht ein — ihre
Belege stehen oben. PM119-1 ist an den Tippflächen der Specs gemessen und wird
am eigenen Gerät erst mit T000.66 entschieden. PM119-6 ist
Planungsunsicherheit: Ob ein pi-Modell `todowrite` aufruft, hat hier niemand
gemessen.

**Erkenntnisse:**

1. Eine Beigabe aus einem Provider-Ergebnis kann fremde Ereignisse über K5
   heben. Der Adapter reichte `details` für jedes Werkzeug mit; `edit` meldet
   dort Diff und Patch. Von 1737 `edit`-Ergebnissen aus 164 lokalen
   pi-Sitzungen (60 Tage) wären 369 ausgelagert worden — sichtbar erst an
   echten Sitzungsdateien, nicht an den Test-Daten des PR. Beleg: `7b23f82ea`
   und die drei Tests „… bleibt unter K5“ in `packages/adapters/pi/test` und
   `packages/adapters/acp/test/normalize.test.ts`; die Regel steht seitdem in
   [`docs/adapters.md`](../docs/adapters.md).
2. Den Browser-Popout prüft nur das Desktop-Projekt: Am Handy legt ⧉ den
   Browser als App-Fenster ab, nicht als zweites Page. Beleg: `ec1b59448`,
   Handy-Seite in `e2e/specs/fenster.spec.ts`.

**Action Items:**

- AI-P119-1: Aufrufquote von `todowrite` im pi-Arm auswerten (PM119-6) —
  zurück als: Auswertung der Laufdiagnose je Lauf in
  [P84](EPIC-P84-ai-arbeit-evaluation-benchmark.md) (T84.9) an der Kernserie
  T84.6, sobald die Extension auf dem Bench-Rechner liegt.
