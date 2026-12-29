# 0187: Lernorte liegen außerhalb des Arbeitsbaums, wenn das Projekt sie nicht selbst führt

- **Status:** angenommen (Nutzerauftrag 29.12.2026), mit dem Merge
- **Date:** 2026-12-29
- **Bezug:** [EPIC-P132](../../epics/active/EPIC-P132-projektgedaechtnis.md)
- **Ergänzt:** [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md), [ADR-0176](0176-learning-loop-zugang-wird-fuer-jedes-projekt.md),
  [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md)

## Context

Die Learning-Loop nennt vier Lernorte: Stand, Versuche, Entscheidungen, Anleitungen. Ihre Texte schickten Agenten dafür ins Repo
(`PROGRESS.md`, `sim/`, `docs/adr/`). Das widerspricht ADR-0153 und ADR-0180: Der Hub ändert fremde Repos nicht ungefragt, und
neue Dateien im Arbeitsbaum halten Direktstart und Main-Sync auf. 17 Repos auf dem Entwicklungsrechner hatten so eine
`PROGRESS.md`. Außerdem erreichte eine geänderte globale Datei keinen Rechner, weil der Hub Vorhandenes nie ersetzt.

## Decision

1. **Vorrang je Ort:** Führt das Projekt einen Ort im Repo, gilt der. Sonst liegt er unter
   `~/.agents/learning-loop/projekte/<name>-<kennung>/` mit demselben Aufbau wie im Repo (`PROGRESS.md`, `sim/`, `docs/adr/`).
2. **Der Hub legt fehlende verwaltete Orte an**, write-once wie bisher. Anleitungen legt er nicht an: Skills lädt ein Harness nur
   aus dem Projekt oder global.
3. **Der Agent bekommt die konkreten Pfade** im Text der Learning-Loop. Die Vorlagen nennen keine festen Repo-Pfade mehr.
4. **Die globale Datei hat eine Fassung.** Der Hub ersetzt sie nur, wenn sie wörtlich einer früheren Fassung entspricht; sonst
   meldet er die Abweichung einmal.
5. **Die Seite „Projektgedächtnis“ liest genau diese Orte beim Aufruf** und speichert nichts. „Zuletzt angesehen“ liegt im Browser.

## Verworfen

- **Alles in den verwalteten Bereich verschieben:** Projekte mit eingecheckten Akten (AncientVoid: 67) verlören ihre Geschichte.
- **Ein Index im Hub:** zweite Wahrheit neben `sim/INDEX.md`.
- **Ein Wächter, der Lücken dem Agenten aufträgt:** ohne Beleg, dass Lücken schaden; stört fremde Arbeit. Neu prüfen, wenn die
  Seite zwei Wochen Zahlen geliefert hat.

## Consequences

- Neue Projekte bleiben sauber; der Stand gilt sofort für alle Arbeitsbäume eines Projekts.
- Was ein Agent im Arbeitsbaum ins Repo schreibt, sieht die Seite erst nach dem Merge.
- Der verwaltete Bereich ist nicht versioniert. Wer ihn sichern will, braucht ein Backup des Home-Ordners.
- Ob die geänderten Texte die Abnahmequote ändern, ist nicht gemessen (Vergleich nach P90 §3.6 steht aus).
