---
id: P0043
title: epics-Ordner mit 137 Dateien unstrukturiert: Status nur implizit, Referenzen hartkodiert auf epics/*.md
status: solved
area: docs
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0043: epics-Ordner mit 137 Dateien unstrukturiert: Status nur implizit, Referenzen hartkodiert auf epics/*.md

**Suspected cause:** Status liegt nur implizit in der `**Status:**`-Zeile (kein Frontmatter, nur 13/137 Dateien mit `---`), und alle Werkzeuge scannen hartkodiert nur `epics/*.md` (flach) — Unterordner würden Epics unsichtbar machen.

## Attempts

- V1 2026-12-29
  - **Context:** muse-glimmer-1.5-30b-uncensored, pi, Arbeitsbaum fb299fa9; nur Recherche, keine Verschiebung
  - **Change:** Inventar + Referenzsuche (`grep -rn "epics/"`, Script-/Skill-/CI-Prüfung), Planungs-Epic P130 angelegt
  - **Why:** Unterordner ohne vollständige Referenzkarte würden Checks und Links brechen
  - **Hypothesis:** Wenn Status nur in der Statuszeile liegt und Scans flach sind, braucht die Migration rekursive Globs + Ordner↔Status-Check, sonst werden Epics still übersehen
  - **Expected (before the test):** 137 Dateien, 0 Frontmatter-Status, ≥3 hartkodierte flache Scans (epic-status, check-ids, finish-gate)
  - **Result:** 137 Dateien (135 EPIC-* + PRD + README); Status nur `**Status:**`-Zeile, 13 Dateien mit `---` (kein Status-Frontmatter); 457 Treffer `epics/`; flache Scans bestätigt: `scripts/epic-status.mjs` (`readdirSync(epicsDir)`), `scripts/check-ids.mjs` (`mdFiles(epics)`), `scripts/finish-gate.mjs` (`epicFile` flach), `scripts/check-context.mjs` (LINK_ROOTS `epics/README.md`, Zeilenlimit 523); `epics/README.md` ist das einzige Inventar (125 Tabellenzeilen); P30/P31 `On hold` in Statuszeile; EPIC-000 `permanent`
  - **Decision:** adopted — Planungs-Epic P130 mit Zielstruktur `active/ planned/ on-hold/ done/` + EPIC-000/PRD/README im Root, Statuszeile bleibt SSOT, neue Regel K5 (Ordner↔Status) in `check:epics`; Migration erst nach Planungs-PR
  - **Evidence:** `epics/EPIC-P130-epics-ordner-entzaerren.md`, Recherche-Ausgaben dieser Session

- V2 2026-12-29
  - **Context:** muse-glimmer-1.5-30b-uncensored, pi, Worktree fb299fa9; typecheck-Fehler war Worktree-Artefakt (kein node_modules, Auflösung über Haupt-Checkout)
  - **Change:** `npm install` im Worktree; rekursive Scans + K5 in epic-status/check-ids/finish-gate; 135 Epics per `git mv` nach Status; P130 abgeschlossen
  - **Why:** Planungs-PR allein löst das Problem nicht; typecheck-Blockade war Umgebungsartefakt, kein Codefehler
  - **Hypothesis:** Wenn Scans rekursiv sind und K5 Ordner↔Status erzwingt, bleibt der Bestand nach Migration gate-grün
  - **Expected (before the test):** check:epics/check:ids/check:context/lint/typecheck grün, 76 Script-Tests grün
  - **Result:** Alle Gates grün (check:epics OK, check:ids 135 Epics, check:context OK, lint OK, typecheck OK, 76 Tests passed); done=102, active=25, on-hold=6, planned=2
  - **Decision:** adopted — Migration durchgeführt, P130 abgeschlossen
  - **Evidence:** Commit auf Branch epic-p130-epics-ordner-entzaerren
