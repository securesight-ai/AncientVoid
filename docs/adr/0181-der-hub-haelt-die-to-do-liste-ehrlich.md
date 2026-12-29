# 0181: Der Hub hält die To-do-Liste ehrlich: erinnern im Lauf, prüfen vor dem Zugende

- **Status:** angenommen (Nutzerauftrag 29.12.2026), mit dem Merge
- **Date:** 2026-12-29
- **Evidence:** [P0050](../../sim/P0050-do-listen-stehen-still-und.md)
- **Ergänzt:** [ADR-0174](0174-arbeitsplan-der-session-faltet-der-hub-aus.md) (Meldeweg), [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md) (Vorgabe, Fassung 5)

## Context

Die Vorgabe allein reicht nicht: Bei einem Auftrag mit 12 Punkten kamen auf 180 Werkzeugaufrufe vier Stände, am Ende liefen
zehn Punkte zugleich. Andere Harnesse lösen das mit einer Erinnerung nach N Aufrufen, mit genau einem laufenden Punkt und
mit einer Prüfung vor dem Aufhören. Diese Wege stecken dort in der jeweiligen CLI; bei uns laufen viele CLIs.

## Decision

1. **Der Hub erinnert, nicht die CLI** (`plan-guard.ts`). Jede Erinnerung trägt den aktuellen Stand mit Nummern.
   - **Im Lauf:** nach 12 Werkzeugaufrufen ohne neuen Stand, oder einmal, wenn es gar keine Liste gibt. Ignoriert der Agent sie,
     verdoppelt sich der Abstand (höchstens vierfach). Nur bei Adaptern mit `midTurnInput`.
   - **Vor dem Zugende:** Sind Punkte offen und wurde gearbeitet, klärt der Agent sie zuerst. Solange bleibt die Session
     `working`; Status und Meldung ans Handy kommen erst danach. Höchstens dreimal je Auftrag und nur, wenn seit der letzten
     Prüfung etwas abgehakt wurde. Wartet eine Nachricht des Menschen, geht sie vor.
2. **Abhaken ist ein kurzer Befehl:** `hubctl plan <session> --done 3` hakt ab und startet den nächsten Punkt. Die Antwort
   zeigt die Liste mit Nummern. Platzhalter und falsche Nummern werden mit einem Satz abgewiesen.
3. **Das „OK“ auf die Prüfung ist keine Antwort:** Es steht als `session.plan_checked` im Verlauf, nicht als Nachricht.
4. **Der Hub ändert die Liste nie selbst** und rät keinen Fortschritt (ADR-0174). Ob ein Punkt wirklich fertig ist, weiß er nicht.
5. **Die Karte bekommt den Stand vom Hub** (`planProgress` in der Sitzungsliste) und zeigt ihn, solange etwas offen ist. Die
   Leiste in der Session bleibt offen oder zu, wie der Mensch sie zuletzt gelassen hat.
6. **Kein offener Punkt verschwindet still** (Nachtrag 29.12.2026, P0050 V3). Nennt eine Meldung über `hubctl plan` nur bekannte
   Punkte, bleiben die übrigen stehen. Bringt sie neue mit und lässt offene weg, gilt sie nicht, und die Antwort nennt die
   fehlenden; mit `[-]` streicht der Agent einen Punkt ausdrücklich. Eigene Aufgaben-Werkzeuge kann der Hub nicht abweisen: Dort
   nennt er die verlorenen Punkte einmal im laufenden Zug, nur bei Adaptern mit `midTurnInput`.

## Verworfen

- **Hooks je CLI** (Stop-Hook von Claude Code, Extension für pi): vier Wege für dasselbe, FreeHand hat keinen.
- **Offene Punkte am Zugende automatisch abhaken:** eine geschönte Liste ist schlimmer als eine offene.
- **Bei jedem Aufruf erinnern:** kostet Tokens und lenkt kleine Modelle ab.

## Consequences

- Ein Zug mit offenen Punkten kostet eine kurze Runde mehr, eine Erinnerung im Lauf rund 200 Tokens.
- Der Zähler ist flüchtig: Nach einem Hub-Neustart zählt er von vorn.
- Ältere Hubs in der Flotte liefern kein `planProgress`; ihre Karten zeigen dann keine Leiste.
- Die Schwelle 12 ist gesetzt, nicht hergeleitet. Belegt ist sie an je einem Lauf mit zwei Harnesses.
