# 0182: Swarm-Besetzung: Aufgabe vor Skill vor Phase vor Workflow, nur Menschen binden Skills

- **Status:** accepted
- **Date:** 2026-12-29
- **Evidence:** [P0055](../../sim/P0055-im-swarm-fehlt-eine-feste.md)

## Context

Ein Swarm soll für einzelne Phasen (Plan, Arbeit, Prüfung, Lieferung), Skills und Aufgaben einen
festen Harness und ein festes Modell bekommen, etwa für den Learning-Loop-Ablauf aus ADR-0176. Bisher
sendete das Formular immer `plan: null`, und der Koordinator entschied auch über bekannte
Arbeitsschritte. Ein Skill-Name im Prompt löste außerdem keine Skill-Kette auf (ADR-0100). P0055
V1–V2 zeigen: Der vorhandene Planvertrag trägt die Zuordnung, wenn er um `phase` und `skill`
erweitert wird.

## Decision

1. Die PWA löst die Besetzung vor dem Start auf: Aufgabe vor Skill vor Phase vor Workflow-Standard.
   Der Hub bekommt einen fertigen Plan mit `adapter`/`model` je Aufgabe. Der Rahmen gibt nur die
   tatsächlich verwendeten Harnesses und Modelle frei.
2. Aufgaben derselben Phase dürfen parallel laufen. Jede Phase hängt von allen Aufgaben der
   vorigen Phase ab.
3. `skill` setzt nur ein menschlicher Plan. Einen Koordinator-Plan mit `skill` weist `parsePlan` ab.
   Der Worker startet mit `args.skill` und `requireSkill`: Fehlt der Projekt-Skill, scheitert der
   Start vor dem Spawn, statt still ohne Skill zu laufen.
4. Ein Harness ohne Modellwahl (`modelChoice: none`) bekommt im Formular kein Modell.

## Consequences

Festgelegte Abläufe bleiben beim gewählten Harness und lassen sich als Automation wiederholen
(der Planvertrag trägt `phase` und `skill` mit). Die Besetzungslogik liegt in der PWA
(`features/swarm/domain/workflow.ts`). Ein anderer Client muss sie selbst nachbauen oder einen fertigen
Plan senden. Neu prüfen, wenn Workflows serverseitig gespeichert werden oder ein Koordinator Skills
vorschlagen soll. Dann braucht es eine Freigabe durch den Menschen.
