---
name: learning-loop-project
description: Lies globale und projektindividuelle Learning-Loop vor jeder Verbesserung und Debugging.
---

# Learning-Loop in jedem Projekt anwenden

Evidence: [P0031](../../../sim/P0031-learning-loop-wird-je-nach.md)

## Steps

1. Lies die globale Loop. Standard: `~/.agents/learning-loop/global.md`.
2. Lies `docs/learning-loop.md` im Projekt. Diese Datei ergänzt nur die projektspezifischen
   Orte, Bereiche, Fehlerbilder und Prüfwerkzeuge.
3. Fehlt die Projektdatei, führe im AncientVoid-Repository `npm run learning:install -- <pfad>`
   aus oder lege sie aus `docs/learning-loop-projekt-vorlage.md` an.
4. Lies vor einer neuen Diagnose `PROGRESS.md` und den Problemindex. Suche die passende Akte
   oder öffne eine neue.
5. Schreibe die vermutete Ursache und das erwartete Ergebnis vor dem Test auf. Nach dem Test
   das tatsächliche Ergebnis und die Entscheidung dokumentieren; Fehlschläge bleiben erhalten.
6. Am Ende `PROGRESS.md` aktualisieren. Eine neue dauerhafte Entscheidung braucht ein ADR;
   ein wiederkehrender Ablauf braucht einen Skill.

## How to check the result

- Beide Dateien sind vorhanden oder ihre Anlage ist dokumentiert.
- Die Projektdatei nennt konkrete Projektbereiche und Prüfwerkzeuge; sie enthält keine globale Wiederholung.
- Die aktuelle Akte enthält eine vor dem Test aufgeschriebene Erwartung und ein überprüfbares Ergebnis.
