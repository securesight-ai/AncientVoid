---
id: P0093
title: Tracker-Drift zwischen Akten und GitHub: 53 Funde in acht Klassen nach einem Monat paralleler Sessions
status: solved
area: ci
opened: 2027-01-01
updated: 2027-01-01
models: [GLM-5.4]
adr: []
skills: []
superseded_by:
---

# P0093: Tracker-Drift zwischen Akten und GitHub: 53 Funde in acht Klassen nach einem Monat paralleler Sessions

**Suspected cause:** Der Audit (EPIC-P94) meldet Drift, aber niemand arbeitet die Funde ab: Geschlossene
Issues bleiben an offenen Akten hängen, neue Akten kommen ohne Issue, alte ohne Forge-Link, und offene
Issues altern ohne Stand. Ein Fall war eine Zähl-Kollision: #1836 hieß BUG-0507, sein Rumpf trug die
schon vergebene Nummer BUG-0486 (BUG-0516).

## Attempts

- V1 2027-01-01
  - **Context:** GLM-5.4 in OpenCode, main `ed171cb2c`, gepinntes Drift-Issue #587 (Stand 17:19 UTC, 53 Funde, 7 Ausnahmen), Skript `scripts/issue-audit.mjs --dry-run`
  - **Change:** Je Fundklasse am Quellcode oder Tracker korrigiert statt pauschal Ausnahmen einzutragen: fünf Akten von `fixed` auf `done`; BUG-0487 und BUG-0445 mit Beleg auf `done` (Gerätebestätigung nach P000 T000.95); zwei Akten aus den Issue-Rümpfen gebildet (BUG-0485, BUG-0507) und #1925 auf BUG-0506 umtituliert; Issues für BUG-0516 und fünf offene Epics ab P71 angelegt und in die Statuszeilen eingetragen, P106 und P131 nachgetragen; 29 Ausnahmen für erledigte Akten und abgeschlossene Epics ohne Issue; Labels per `forge-labels.mjs bugs --apply`; zwölf datierte Stände an Issues ohne Aktualisierung.
  - **Why:** Der Nutzer bat, alles Offene abzuarbeiten; der Nutzerbericht listete die Drift als nächsten Block.
  - **Hypothesis:** Die Funde sind Buchführungsrest, nicht fehlende Prüfungen — sie lassen sich einzeln am SSOT oder Tracker auflösen, ohne eine Regel zu ändern.
  - **Expected (before the test):** Trockenlauf des Audits danach mit 0 Funden in allen acht Klassen und ohne veraltete Ausnahme.
  - **Result:** Bestätigt nach zwei Läufen: 3 Funde (BUG-0510, BUG-0529 ohne Issue; eine überflüssige Ausnahme), nach Korrektur 0 Funde bei 29 Ausnahmen — „#587 würde geschlossen“. Nebenbefund: Der Teillauf von P90 hatte 20 von 100 Läufen erfasst, die Kernserie keinen; beide Statuszeilen im Epic gesagt anderes und sind berichtigt.
  - **Decision:** Übernehmen. Ausnahmen nur für erledigte Akten und abgeschlossene Epics ohne Issue; offene Epics ab P71 bekommen ein Issue; Statuszeilen im Epic bleiben maßgeblich, der Kommentar nennt nur den Stand.
  - **Evidence:** `node scripts/issue-audit.mjs --dry-run` (3 → 0 Funde), docs/issues.md (Ausnahmetabelle), Issues #2139–#2144, Kommentare an #421, #437, #468, #479, #561, #569, #645, #797, #837, #863, #864, #1444
