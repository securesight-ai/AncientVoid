# 0192: Die Planvorgabe kommt mit dem Hub: Plan vor Code, YAGNI und Werkzeugzuschnitt für jede Session

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Ergänzt:** [ADR-0190](0190-review-angebot-nach-programmieraufgaben.md) (gleiches Muster),
  [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md) (Wortlaut Fassung 8), [ADR-0187](0187-lernorte-liegen-ausserhalb-des-arbeitsbaums.md)

## Context

Die Skills `plan-vor-code`, `anti-over-engineering` und `standalone-tool-check` lagen nur in den Skill-Ordnern eines
Entwicklerrechners und als Kopien in zwei Projekt-Repos. Auf dem Rechner der anderen Entwicklerin bzw. des anderen
Entwicklers galt damit kein „Ohne Plan kein Code“, und jede Kopie veraltet, sobald sich ein Skill ändert. ADR-0190 hat für
`abschluss-review` gezeigt, wie es ohne Kopien geht.

## Decision

1. **Die drei Anleitungen liegen im Repo des Hubs** unter `.claude/skills/`. Sie gelten für jedes Projekt und setzen nichts
   aus diesem Repo voraus.
2. **Der Hub nennt jeder Arbeitssession den Pfad von `plan-vor-code`** und die beiden Prüfungen daneben, einmal je Kontext,
   unabhängig von `sessionRules.enabled`. Fehlt die Datei in einer Installation, steht das im Log, und es gibt keine
   Planvorgabe statt eines Verweises ins Leere.
3. **Die Chat-Fassade bekommt sie nicht:** Dort wird nicht programmiert.
4. Ausgenommen bleiben Loop-Adapter, technische Einmal-Sessions und Slash-Befehle (ADR-0180).

## Verworfen

- **Kopien je Projekt oder Rechner:** veralten und fehlen dort, wo niemand kopiert hat.
- **Die Planvorgabe in die abschaltbare Regelliste:** die ist ab Werk aus (T114.6); die Vorgabe soll immer gelten wie die
  To-do-Liste.

## Consequences

- Jede Arbeitssession bekommt je Kontext rund 0,5 KB mehr Text.
- Der Hub gibt vor, er erzwingt nichts: Ein Modell kann ohne Plan anfangen.
- Ob die Vorgabe die Abnahmequote ändert, ist nicht gemessen; der Vergleich nach P90 §3.6 steht aus, wie bei ADR-0190.
- Die Summe der Skill-Beschreibungen steigt von 5044 auf 5242 Zeichen (`descriptionBudgetTotal`).
