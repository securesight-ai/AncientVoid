# EPIC-P132 — Projektgedächtnis: Lernorte außerhalb des Arbeitsbaums, eine Seite, eine Zeile

**Status:** abgeschlossen 2026-12-29 (Code + automatisierte Tests grün, #2048; Menschen-Abnahme → P000 T000.91) · **Phase:** P132 · **Dauer:** ca. 4 Agenten-Tage (geschätzt, ohne Messgrundlage) · **Abhängigkeit:** P130 abgeschlossen; fachlich baut es auf ADR-0153, ADR-0176 und ADR-0180 auf. Messlatte: K7 (kein neuer Hub-Zustand ohne Recovery-Pfad), K10 (die Seite nennt, wann sie gelesen hat; ohne Hub gibt es keine Zeile und keinen Rest).

## 1. Ziel

Ein Agent findet die vier Lernorte jedes Projekts, ohne ins Repo zu schreiben, und der Mensch sieht auf dem Handy, was ein
Projekt gelernt hat: eine Seite mit vier Abschnitten und eine Zeile auf der Projektkarte, die nur erscheint, wenn es Neues gibt.

## 2. Scope

### In
- **M1 Lernorte:** Fehlt einem Projekt ein Ort im Repo, legt der Hub ihn im verwalteten Bereich an und nennt dem Agenten die Pfade.
- **M2 Leser:** Der Hub liest Stand, Versuche, Entscheidungen und Anleitungen beim Aufruf und liefert Zahlen, Alter und Lücken.
- **M3 Seite „Projektgedächtnis“:** vier Abschnitte untereinander: Wo stehen wir · Was wurde geprüft · Was ist entschieden ·
  Wie machen wir es wieder; dazu Lücken. Sie öffnet als Blatt aus der Zeile, ohne eigene Adresse: Eine Seiten-Kennung steckt
  in rund 18 Dateien, und der einzige Einstieg ist die Zeile. Folge: Ohne Neues ist die Seite bis zur nächsten Akte nicht
  erreichbar (offen benannt, Entscheidung beim Menschen).
- **M4 Zeile auf der Projektkarte:** Anzahl Entscheidungen, Anzahl geprüfter Ergebnisse, Alter der Statusseite; nur bei Neuem
  und nur auf Karten mit Sitzungen (wie die Skill-Vorschläge; sonst liest die Übersicht jedes Projekt, ~80 ms je Projekt).

### Out (Nutzerentscheid 29.12.2026, Prüfung `anti-over-engineering`: kein belegter Fall)
- **Frage beim ersten Start:** Die Anzeige schreibt nichts, braucht also keine Zustimmung. Für das Schreiben ins Repo gibt es
  die Fortschrittsdatei je Projekt (ADR-0153); ein zweiter Projektschalter wäre doppelt.
- **„neu ziehen“:** Die Seite liest die Dateien direkt, es gibt nichts zu ziehen.
- **Eigener Index im Hub:** wäre eine zweite Wahrheit neben `sim/INDEX.md`. Der Hub liest beim Aufruf (§3.4).
- **Wächter, der dem Agenten Lücken aufträgt:** störte fremde Arbeit und kostet Tokens (ADR-0181: ~200 je Erinnerung). Die Seite
  zeigt die Lücken; nach zwei Wochen Betrieb wird anhand der Zahlen neu entschieden.
- **Reiter:** die vier Abschnitte stehen untereinander (ein Daumen-Scroll, kein Zustand).
- **Anleitungen im verwalteten Bereich:** Harnesse laden Skills nur aus `.claude/skills`/`.agents/skills` im Projekt oder global
  (`skill-dirs.ts`); dort abgelegte Skills lädt niemand.
- Verschieben vorhandener Orte aus dem Repo; Änderungen an To-do-Liste, `plan-guard.ts`, Arbeitsort-Auswahl und Dirty-Prüfung.

`standalone-tool-check`: Anzeigen passt in den Kern des Hubs („Coding-Agenten vom Handy überwachen“). Schreiben und Indexbau
bleiben beim vorhandenen Werkzeug `sim_index.py`; kein neues Tool.

## 3. Design-Details

### 3.1 Befund (29.12.2026)

- Die Lernorte werden angelegt, aber **im Repo und von den Agenten**: 17 Repos unter `~/repos` haben eine `PROGRESS.md`, 6 einen
  `sim/`. Ursache sind die Texte (`docs/learning-loop-global.md`, die Projektvorlage, `install.py` aus learning-agents, der Skill
  `plan-vor-code`). Ohne geänderte Texte bliebe ein verwalteter Ort ungenutzt.
- `ensure()` legt Vorlagen nur an, wenn sie fehlen. Die installierte `global.md` (Fassung 1) weicht schon von
  `docs/learning-loop-global.md` ab; Regeländerungen erreichen keinen Rechner.
- Der Schlüssel des Projekts ist schon heute das Projekt, nicht der Arbeitsbaum (`session.record.project`).

### 3.2 Wo die Orte liegen

Verwalteter Bereich je Projekt: `~/.agents/learning-loop/projekte/<name>-<kennung>/`, neben der Projektdatei und mit derselben
Kennung. Er spiegelt das Repo, damit `sim_index.py` unverändert läuft (es sucht ADRs im Elternordner von `sim/`):

| Ort | im Repo (hat Vorrang) | sonst verwaltet |
|---|---|---|
| Stand | `PROGRESS.md`, `docs/PROGRESS.md` oder die Fortschrittsdatei des Projekts (ADR-0153) | `<bereich>/PROGRESS.md` |
| Versuche | `sim/` | `<bereich>/sim/` |
| Entscheidungen | `docs/adr/` (und die Ordner, die `sim_index.py` kennt) | `<bereich>/docs/adr/` |
| Anleitungen | `.claude/skills`, `.agents/skills` | — (nur zählen, nichts anlegen) |

Vorrang gilt je Ort. Vorhandenes wird nie verschoben oder überschrieben. Eine `docs/learning-loop.md` im Projekt gewinnt wie bisher.
Arbeitsbäume: Akten, die ein Agent im Arbeitsbaum ins Repo schreibt, sieht die Seite erst nach dem Merge; verwaltete Orte gelten
sofort für alle Arbeitsbäume.

### 3.3 Fassung der globalen Datei

`docs/learning-loop-global.md` trägt `**Fassung:** N`. Der Hub ersetzt `global.md` nur, wenn sie wörtlich einer früheren
Fassung entspricht (Hash-Liste im Code); sonst meldet er einmal ins Log, dass sie abweicht. Damit erreichen Regeländerungen
jeden Rechner, und eigene Änderungen bleiben unangetastet.

### 3.4 Datenvertrag

- **geprüft:** ein Versuch (`- V<n>`) in `sim/P*.md`, dessen Felder Ergebnis und Beleg ausgefüllt und kein `TODO` sind.
  Deutsche und englische Feldnamen gelten (`Ergebnis`/`Result`, `Beleg`/`Evidence`).
- **entschieden:** eine Datei `NNNN-*.md` im Entscheidungsordner; Status aus `Status:` oder `- **Status:**`.
- **Anleitungen:** Anzahl der Skill-Ordner aus `SKILL_DIRS`. Eine letzte Nutzung wird nur gezeigt, wenn eine Quelle dafür im Hub
  belegt ist; sonst nur die Anzahl.
- **Alter:** bei eingecheckten Dateien das Datum des letzten Commits, sonst `mtime` (ein Checkout setzt `mtime` neu).
- **alt:** die Statusseite ist älter als die neueste Akte oder Entscheidung.
- **Lücken:** Versuch ohne Ergebnis oder Beleg · Akte `open` ohne Versuch · `sim/INDEX.md` älter als die neueste Akte ·
  Statusseite älter als die neueste Akte.
- **neu seit dem letzten Hinschauen:** Zeitpunkt je Gerät und Projekt im Browser (localStorage), gesetzt beim Öffnen der Seite.
  Kein Hub-Zustand, also kein Recovery-Pfad nötig (K7).
- Gelesen wird beim Aufruf, ohne gespeicherten Index. Erwartung vor der Messung: AncientVoid (67 Akten, 185 ADRs) unter 50 ms; gemessen 63–111 ms, weil `git log` allein ~60 ms braucht (sim/P0066).

### 3.5 Bausteine

- `apps/hub/src/features/project-memory/domain/` — Auflösung der Orte (§3.2) und Lesen der Dateien (§3.4), reine Funktionen.
- `apps/hub/src/composition/learning-loop.ts` — `createLearningLoop` legt fehlende verwaltete Orte an (`ensure()`, write-once)
  und ersetzt `global.md` nach §3.3.
- `packages/contracts/src/sessions/session-rules.ts` — `LearningLoopState` bekommt die Orte; `sessionRulesText` nennt sie;
  `SESSION_RULES_VERSION` steigt, damit laufende Sessions den neuen Text bekommen.
- `packages/contracts` — Vertrag `ProjectMemoryView` und Pfad der Route; Hub-Route nur lesend, nur für bekannte Projekte.
- `apps/pwa/src/features/project-memory/` — Zeile und Seite (Blatt); `apps/pwa/src/features/overview/presentation/ProjectsView.tsx`
  — Slot `renderProjectMemory` nach dem Öffnen-Knopf der Karte (wie `renderSkillSuggestions`, kein Knopf im Knopf). Texte
  deutsch und englisch; Spec `e2e/specs/project-memory.spec.ts`.

## 4. Aufgaben

- [x] **T132.1** Planung: dieses Epic, ADR-0187, Vorlagen ohne feste Repo-Pfade, AGENTS.md-Widerspruch zur `PROGRESS.md`,
  Planprüfung in `epic-creation`/`concept-phase`. (← PM132-1)
- [x] **T132.2** M1: verwaltete Orte, Fassung der globalen Datei, Agententext. (← PM132-2, PM132-3)
- [x] **T132.3** M2: Leser, Vertrag, Route; Laufzeit an AncientVoid gemessen. (← PM132-4)
- [x] **T132.4** M3: Seite mit vier Abschnitten und Lücken, deutsch/englisch.
- [x] **T132.5** M4: Zeile auf der Projektkarte, nur bei Neuem, Schalter „aus“.

## 5. Acceptance Criteria

- **AC-P132-1:** If ein Projekt ohne Lernorte zum ersten Mal eine Session bekommt, then liegen Stand, `sim/` und `docs/adr/` im
  verwalteten Bereich, und `git status --porcelain` des Projekts ist leer. Beweis: Unit-Test mit temporärem HOME und Repo.
- **AC-P132-2:** If dasselbe Projekt erneut geöffnet wird, then ändert sich keine Datei (gleiche `mtime` und gleicher Inhalt). Beweis: Unit-Test.
- **AC-P132-3:** If ein Projekt einen Ort schon im Repo führt, then nennt der Hub diesen Ort und legt dafür nichts im
  verwalteten Bereich an. Beweis: Unit-Test.
- **AC-P132-4:** If das Schreiben im verwalteten Bereich scheitert, then startet die Session trotzdem, das Log meldet es einmal, und
  der Agent bekommt den Auftrag, die Datei anzulegen. Beweis: Unit-Test mit schreibgeschütztem HOME.
- **AC-P132-5:** If `global.md` wörtlich einer früheren Fassung entspricht, then ersetzt der Hub sie; weicht sie ab, bleibt sie und
  das Log meldet es einmal. Beweis: Unit-Test.
- **AC-P132-6:** If seit dem letzten Hinschauen nichts Neues dazukam, then fehlt die Zeile auf der Projektkarte ersatzlos; ist sie
  ausgeschaltet, gibt es weder Zeile noch Rest. Beweis: Komponententest.
- **AC-P132-7:** If die Seite geöffnet wird, then zeigt sie die Zahlen aus §3.4, und eine Lücke erscheint genau dann, wenn ihre
  Bedingung zutrifft. Beweis: Unit-Test des Lesers mit Beispielakten in beiden Sprachen.

## 6. Premortem

1. **PM132-1 Agenten schreiben weiter ins Repo:** Die Texte nennen noch `PROGRESS.md`/`sim/` im Repo. ⇒ T132.1 ändert alle
   Quellen der Texte zuerst; T132.2 nennt dem Agenten konkrete Pfade.
2. **PM132-2 Der Hub überschreibt eigene Änderungen an `global.md`:** ⇒ Ersetzen nur bei wörtlicher Übereinstimmung mit einer
   früheren Fassung (AC-P132-5).
3. **PM132-3 Session-Start hängt am Dateisystem:** ⇒ Muster `ensure()`/`warn()`: Fehler einmal ins Log, Betrieb läuft (AC-P132-4).
4. **PM132-4 Die Seite liest fremde Ordner:** Die Route bekäme einen beliebigen Pfad. ⇒ Nur Projekte, die der Hub kennt; Pfade
   außerhalb werden abgewiesen (Route-Test).
5. **PM132-5 Die Zeile dupliziert die Aufgabenzeile:** ⇒ Sie zeigt nur die drei Zahlen aus §2, nie offene oder laufende Punkte.

## 7. Definition of Done

- [x] AC-P132-1 bis -7 belegt; `lint`, `typecheck` und die betroffenen Testdateien grün; CI `verify` grün.
- [x] Statuszeile und `epics/README.md` synchron. Menschen-Abnahme (Seite und Zeile am Handy) → nach P000 verschoben (T000.91).
- [x] Nicht gemessen und offen benannt: ob die geänderten Texte die Abnahmequote ändern (Vergleich nach P90 §3.6 steht aus,
  wie bei ADR-0180).

## Nachtrag 29.12.2026: Abschluss

PR #2048. Der erste `verify`-Lauf war rot: `apps/hub/test/route-inventory.test.ts` kannte die neue Route nicht. Behoben
mit dem Eintrag in `apps/hub/test/fixtures/route-inventory.txt` (ee3b79620). Ausgerollt: Der Hub nennt Sessions die Lernorte,
`~/.agents/learning-loop/global.md` steht auf Fassung 2.
