---
id: P0051
title: Im Swarm fehlt eine feste Besetzung je Workflow und Arbeitsschritt
status: solved
area: swarm
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: [0181]
skills: []
superseded_by:
---

# P0051: Im Swarm fehlt eine feste Besetzung je Workflow und Arbeitsschritt

**Suspected cause:** Das Formular sendet stets plan=null. Damit entscheidet der Koordinator auch bei vorab bekannten Arbeitsschritten.

## Attempts

- V1 2026-12-29
  - **Context:** Codex, Vitest, Chromium, echter Test-Hub, ADR-0176 und P0031.
  - **Change:** Manuellen Plan mit Lernphasen, Skill und Besetzung auflösen, im Startdialog prüfen und senden. Aktivität animieren.
  - **Why:** Ein festgelegter Arbeitsschritt soll beim gewählten Harness bleiben.
  - **Hypothesis:** Der bestehende Planvertrag genügt für Zuweisung und Wiederholung als Automation.
  - **Expected (before the test):** Zuerst fehlt der Plan. Danach Vorrang Aufgabe vor Skill vor Phase vor Workflow, nur verwendete Modelle im Rahmen, zwei Aufgaben derselben Phase parallel möglich, nächste Phase wartet. Browser zeigt Modell und echte Auslieferung ohne Koordinator, kein horizontaler Überlauf.
  - **Result:** Hook sendete zunächst null, nach Änderung 12/12 grün (ein Aufruf aus apps fand keine Tests). Erster Browserversuch stoppte am Gate, da der Dummy keine Modellwahl kennt. Typprüfung grün. Lint und i18n beanstandeten Inline-Import, Übersetzungsalias und Harness-Label.
  - **Decision:** Planbildung übernehmen, Modellfähigkeit prüfen und strukturierte Skill-Zustellung ergänzen.
  - **Evidence:** workflow.test.ts, swarm-hooks.test.ts, swarm.spec.ts, Session-Gate refuseSpec.
- V2 2026-12-29
  - **Context:** Codex, ADR-0100, SessionStart, Skillkatalog des Testprojekts alpha.
  - **Change:** Skill als geprüftes Feld am menschlichen Plan, Projektauswahl, Modellfähigkeit und Dummy mit Modellwahl.
  - **Why:** Ein Namenshinweis im Prompt löst keine Skill-Kette auf.
  - **Hypothesis:** Mit args.skill nutzt jeder Worker die existierende Auflösung.
  - **Expected (before the test):** Vorher geht der Skill verloren, danach bleibt neon am Task und erscheint als session.skill_chain. Koordinator kann keinen Skill setzen. Vier Lieferungen im Test-Hub.
  - **Result:** Nach der Übergabe an Claude in Arbeitsbaum 7fc24115 nachgeprüft. `skill-injection-single.test.ts` mit neuem Pflicht-Skill-Fall 7/7 grün: Ein fehlender Projekt-Skill bricht vor dem Spawn ab, `neon` kommt als Kette an. Der Koordinator-Plan mit Skill wird abgewiesen (`swarm-coordinator.test.ts`). `swarm.spec.ts` 20/20 (desktop, mobile), darunter der Learning-Loop-Fall mit `session.skill_chain` und vier Lieferungen. Ein Fall war zunächst rot: Der Locator `getByLabel("Koordinator")` traf auch die neue Auswahl „Planung“. Den Locator geschärft. Typprüfung, Lint, i18n, knip, Architektur- und CSS-Ratsche grün, nachdem zwei Ratschenfunde behoben waren (`font-size: 1.2em` und `min-width: 1024px` bzw. `no-preference` als Medienausdruck).
  - **Decision:** adopted. Regel als ADR-0181.
  - **Evidence:** apps/hub/test/features/sessions/skill-injection-single.test.ts, e2e/specs/swarm.spec.ts, apps/pwa/test/css-tokens.test.ts
- V3 2026-12-29
  - **Context:** Claude Opus 5.5, Chromium (desktop, mobile), echter Test-Hub, Wegwerf-Spec mit sechs Aufgaben in vier Phasen.
  - **Change:** Sternkarte ordnet Aufgaben mit Phase in Bahnen Plan → Arbeit → Prüfung → Lieferung mit Zähler, Skill als eigene Zeile. Animationen: Radar-Schwenk über `@property --sweep`, Lichtlauf bei laufenden, Atmen bei wartenden, einmaliges Aufleuchten bei fertigen, kurzes Zucken bei fehlgeschlagenen Knoten. Bei reduzierter Bewegung ist alles aus.
  - **Why:** Wunsch nach sichtbarer Zuordnung je Phase und stärkeren Animationen.
  - **Hypothesis:** Bahnen aus `task.phase` genügen ohne neue Daten. Animationen gehen ohne z-index und Farbliterale.
  - **Expected (before the test):** Sechs Knoten in vier Bahnen, kein horizontaler Überlauf am Handy, CSS-Ratsche bleibt bei 0.
  - **Result:** Erster Entwurf: Radar mit `z-index: -1` verletzte die z-Leiter (Ratsche rot). Bahnen in Spalten liefen im schmalen Detail in einen Querscroll, Prüfung und Lieferung waren unsichtbar. Danach `auto-fit`-Raster (bricht um) und Radar als Hintergrundschicht: Ratsche 14/14, Handy zeigt vier Bahnen untereinander ohne Überlauf, Desktop zwei Spalten.
  - **Decision:** adopted.
  - **Evidence:** Screenshots /tmp/sw-shots (nicht eingecheckt), apps/pwa/src/app/styles/34-swarms.css, Constellation.tsx
