# EPIC-P130 — Epics-Ordner entzerren: Unterordner nach Status

**Status:** abgeschlossen 2026-12-29 (Code + automatisierte Tests grün; Migration in diesem PR) · **Phase:** P130 · **Dauer:** 1 Agenten-Woche · **Abhängigkeit:** keine fachliche; P129 abgeschlossen (Code + Tests grün, Menschen-Abnahme → P000). Epic-Gating fachlich nicht anwendbar: reines Repo-Struktur-Epic ohne Produktverhalten.

> **Planungs-PR zuerst:** Dieses Epic wird zuerst als Planungs-PR gegen `main` eingereicht (nur diese Datei + `epics/README.md`-Zeile). **Keine Verschiebung bestehender Epics, bis der Planungs-PR gemergt ist.** P30/P31 bleiben on hold (Nutzerentscheid 15.11.2026) — sie wandern nur in `on-hold/`, ihre Sperrung bleibt unverändert.

## 1. Ziel

`epics/` (137 Dateien: 135 Epic-Dateien + PRD + README) ist flach und unstrukturiert. Ziel: Unterordner nach Status, ohne dass ein Epic durch die Umstellung unsichtbar, doppelt gezählt oder falsch verlinkt wird. Die Statuszeile bleibt die einzige Quelle der Wahrheit; der Ordner ist abgeleitete, geprüfte Ansicht.

## 2. Scope

### In
- Zielstruktur, Status-Mapping und Konsistenzregel (K5) festlegen.
- Werkzeuge auf rekursive Suche umstellen: `scripts/epic-status.mjs`, `scripts/check-ids.mjs`, `scripts/finish-gate.mjs`, `scripts/check-context.mjs`, `scripts/issue-audit.mjs` (nur lesen, wo nötig).
- Migration aller 135 Epic-Dateien per `git mv` in einem eigenen PR, Link-/Referenz-Updates in Docs, Skills, Tests, `AGENTS.md`.
- `epics/README.md` als generierter/prüfbarer Index mit Pfaden in Unterordnern.

### Out
- Keine inhaltlichen Epic-Änderungen, keine Status-Änderungen (außer K5-Notwendigem), keine Frontmatter-Einführung (bewusst verworfen, s. §3.3).
- Keine Änderung an `bugs/`, keine neue CI-Infrastruktur, keine PWA-/Hub-Funktion.
- P30/P31 nicht wieder aufnehmen; EPIC-000 nicht verschieben.

## 3. Design-Details

### 3.1 Recherche-Befund (Stand 2026-12-29, `sim/P0043` V1)

- **Inventar:** 137 Dateien in `epics/`: 135 `EPIC-P*.md`/`EPIC-000-*` (IDs P0–P129 inkl. Dezimalen wie P1.5, P4.5), 1 PRD (`2026-09-12-PRD-…`), 1 `README.md`. Kein Unterordner, kein Index außer `epics/README.md` (125 Tabellenzeilen, Zeilenlimit 523 in `check-context.mjs`).
- **Status-Quelle:** ausschließlich die `**Status:**`-Zeile (Zeile 3, erstes Segment bis ` · `), ausgewertet von `scripts/epic-status.mjs` (Vokabular S1/S2, Regeln K1–K4). Kein Frontmatter-Status: nur 13/137 Dateien beginnen mit `---`, keines davon trägt ein Status-Feld. Dateiname trägt keine Status-Information.
- **Sonderfälle:** `EPIC-000-testsuite-fuer-menschen.md` — `permanent`, öffnet nie, bleibt im Root. P30/P31 — `On hold (Nutzerentscheid 15.11.2026)`, gesperrt bis ausdrücklicher Wiederaufnahme. PRD und `README.md` bleiben im Root.
- **Referenzen:** 457 Treffer `epics/` im Repo. Hartkodiert/flach (kritisch): `epic-status.mjs` (`readdirSync(epicsDir)`, EPIC-000-Suche flach), `check-ids.mjs` (`mdFiles(epics)`, `readme.includes(name)`), `finish-gate.mjs` (`epicFile` flach, `git show …:epics/EPIC-P9-test.md` in Tests), `check-context.mjs` (`LINK_ROOTS` mit `epics/README.md`, Drift-Area `epics/`). Globs/Prosa: Skills `.claude/skills/epic-creation`, `gates`, Agent `epic-planner`, `AGENTS.md`, `CONTRIBUTING.md`, `docs/*` (historische Berichte — nicht umschreiben, nur lebende Doku), Tests `graph.test.ts`/`loop-targets.test.ts` (Fixture-Pfade, nur anpassen wenn Pfad-Semantik sich ändert).

### 3.2 Zielstruktur

```text
epics/
  README.md                              # Index, Pfade mit Unterordner
  2026-09-12-PRD-Unified-AI-Agent-Command-Center.md
  EPIC-000-testsuite-fuer-menschen.md    # permanent, Root
  active/    # in Umsetzung / offen mit laufender Arbeit (Status: offen, in Umsetzung, teilweise, bis auf …)
  planned/   # Planungsentwürfe, noch nicht gestartet (Status: offen/Planung, keine offenen Checkboxen mit Arbeit)
  on-hold/   # On hold / gesperrt / vertagt (P30, P31, …)
  done/      # abgeschlossen (Status beginnt mit Abschluss-Vokabular: abgeschlossen, umgesetzt, exit grün, …)
```

### 3.3 Status als Quelle der Wahrheit

- Die `**Status:**`-Zeile bleibt SSOT (kein Frontmatter, kein zweites Feld — `check:epics` K1/K2 bleibt maßgeblich).
- Ordner ↔ Status wird durch neue Regel **K5** in `scripts/epic-status.mjs --check` erzwungen: `done/` nur bei Abschluss-Vokabular, `on-hold/` nur bei On-hold/Sperr-Vokabular, `active/`/`planned/` nur bei offenem Status; EPIC-000 und Nicht-Epic-Dateien nur im Root. Widerspruch = Gate-Fehler mit Datei + erwartetem Ordner.
- Abgrenzung `active/` vs. `planned/`: `active/` = mindestens eine offene Checkbox mit Arbeit oder Status `in Umsetzung`/`in arbeit`; `planned/` = reine Planungsentwürfe ohne gestartete Arbeit. Bei Unsicherheit gilt `planned/` (konservativ, wie S2).
- Alternative verworfen: nur Status-Feld + generierter Index ohne Verschieben — löst das Auffindbarkeitsproblem nicht (137 Dateien bleiben flach), und der Index existiert bereits (`epics/README.md`). Alternative verworfen: Frontmatter-Status — 135 Dateien müssten angefasst werden, zweites Feld = Drift-Risiko gegen K1/K2.

### 3.4 Werkzeug-Umstellung (rekursive Globs)

- `epic-status.mjs`: rekursiver Walk unter `epics/` (Tiefe 1), `file` als relativer Pfad inkl. Unterordner; K5-Prüfung; EPIC-000-Suche rekursiv (Root erwartet, K5 meldet Abweichung).
- `check-ids.mjs`: rekursives Sammeln, `EPIC_README`-Prüfung gegen relativen Pfad (Dateiname allein reicht nicht mehr), `EPIC_DUP` unverändert.
- `finish-gate.mjs`: `epicFile` rekursiv suchen, Pfad in `git show`/`git diff` relativ übernehmen.
- `check-context.mjs`: `LINK_ROOTS` unverändert (`epics/README.md` bleibt Root); Drift-Area `epics/` bleibt (rekursiv lesen, falls nötig); Zeilenlimit nur bei tatsächlichem README-Wachstum anpassen.
- `issue-audit.mjs`: Pfad-Ausgabe `epics/${epic.file}` → relativer Pfad übernehmen.
- Tests: `epic-status.test.mjs`, `check-ids.test.mjs`, `finish-gate.test.mjs` um Unterordner-Fälle erweitern (rot-dann-grün je Regel).

### 3.5 Migrationsschritte

1. Planungs-PR (dieses Epic) mergen.
2. Werkzeug-PR: rekursive Suche + K5 + Tests, **ohne** Verschiebung — `check:epics`/`check:ids` grün am unveränderten Bestand (Root-Dateien gelten als Übergang: K5 warnt nur, bis Schritt 3; oder K5 erst in Schritt 3 aktivieren — Entscheidung im Werkzeug-PR, dokumentiert).
3. Migrations-PR: alle 135 Dateien per `git mv` nach §3.2, `epics/README.md`-Links aktualisiert, lebende Referenzen (Skills, `AGENTS.md`, `docs/epic-status.md`, `docs/issues.md`) nachgezogen; historische Berichte (`docs/2026-*`) unverändert.
4. Gate: `npm run check:epics`, `check:ids`, `check:context`, `lint`, `typecheck`, betroffene Script-Tests; `npm run gate` vor Epic-Abschluss.

## 4. Aufgaben

- [x] **T130.1** Planungs-PR mit diesem Epic + README-Zeile mergen (keine Verschiebung). (← PM130-1)
- [x] **T130.2** `epic-status.mjs` rekursiv + K5 (Ordner↔Status) mit Tests rot-dann-grün. (← PM130-2)
- [x] **T130.3** `check-ids.mjs` + `finish-gate.mjs` + `issue-audit.mjs` rekursiv, Tests nachgezogen. (← PM130-3)
- [x] **T130.4** Migration per `git mv` nach §3.2, README-Links und lebende Referenzen aktualisiert. (← PM130-4)
- [x] **T130.5** `check-context.mjs` prüfen/anpassen, `npm run gate` grün, Statuszeile + README synchron.

## 5. Acceptance Criteria

- **AC-P130-1:** If ein Epic in `done/` liegt, then beginnt seine Statuszeile mit Abschluss-Vokabular — sonst schlägt `check:epics` (K5) fehl. (← PM130-2) Beweis: `epic-status.test.mjs` K5-Fälle.
- **AC-P130-2:** If ein Epic verschoben wird, then `check:ids`, `finish-gate` und `epics:status` finden es unter dem neuen Pfad genau einmal. (← PM130-3) Beweis: Script-Tests + `npm run check:ids` am migrierten Bestand.
- **AC-P130-3:** If P30/P31 migriert werden, then liegen sie in `on-hold/` mit unveränderter Statuszeile und Sperrvermerk. (← PM130-4) Beweis: Diff-Sichtung, `git log --follow`.
- **AC-P130-4:** If EPIC-000 oder die PRD verschoben werden, then schlägt K5 fehl — sie bleiben im Root. (← PM130-4) Beweis: K5-Testfall.
- **AC-P130-5:** If der Planungs-PR gemergt ist, then ist noch keine Datei verschoben (nur Plan + Epic-Datei). (← PM130-1) Beweis: `git diff --name-status` des Planungs-PR.

## 6. Premortem

1. **PM130-1 Planungs-PR verschiebt doch:** Der Planungs-PR enthält versehentlich `git mv`-Änderungen und bricht `check:epics` auf `main`. ⇒ AC-P130-5 als Diff-Prüfung vor dem PR; Migrations-PR ist strikt getrennt (T130.4).
2. **PM130-2 Ordner und Status driften:** Ein Epic wird in `done/` gelegt, Statuszeile sagt aber „offen“ — oder umgekehrt. ⇒ K5 in `check:epics` (T130.2), Statuszeile bleibt SSOT, Ordner nur geprüfte Ansicht.
3. **PM130-3 Werkzeug findet Epics nicht mehr:** Flache `readdirSync`-Scans übersehen Unterordner still; `finish-gate` findet keine Epic-Datei. ⇒ Rekursive Suche zuerst, Tests mit Unterordner-Fixtures rot-dann-grün (T130.2/T130.3), erst dann Migration.
4. **PM130-4 On-hold/P000 werden mitverschoben:** P30/P31 landen in `planned/` oder EPIC-000 in `active/`, Sperrung/Permament-Status geht verloren. ⇒ K5-Sonderregeln + AC-P130-3/4; P30/P31-Statuszeilen unverändert lassen.
5. **PM130-5 Links brechen still:** 457 `epics/`-Treffer, historische Berichte verlinken alte Pfade. ⇒ Nur lebende Doku/Skills/Tests nachziehen; historische `docs/2026-*`-Berichte sind eingefroren und bleiben (check-context prüft nur LINK_ROOTS). Planungsunsicherheit, kein Störfall: ob `check-context` Unterordner-Links in README prüft, entscheidet T130.5 nach Sichtung.

## 7. Definition of Done

- [x] Alle 7 Abschnitte vorhanden, Premortem mit IDs, AC mit Rückreferenz und Beweis.
- [x] Planungs-PR gemergt (nur Plan + Epic-Datei, AC-P130-5 belegt).
- [x] Nach Migration: `npm run check:epics`, `check:ids`, `check:context`, `lint`, `typecheck` grün; betroffene Script-Tests grün; vor Epic-Abschluss `npm run gate` grün.
- [x] Statuszeile und `epics/README.md` synchron; keine Menschen-Abnahme nötig (reine Repo-Struktur, automatisiert belegt) — kein P000-Eintrag erforderlich.
