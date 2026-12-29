# 0180: To-do-Liste und Learning-Loop gelten in jeder Session, die Dateien legt der Hub an

- **Status:** angenommen (Nutzerauftrag 29.12.2026), mit dem Merge
- **Date:** 2026-12-29
- **Evidence:** [P0049](../../sim/P0049-do-liste-und-projektdatei-haengen.md)
- **Ergänzt:** [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md) (Wortlaut Fassung 4), [ADR-0174](0174-arbeitsplan-der-session-faltet-der-hub-aus.md),
  [ADR-0176](0176-learning-loop-zugang-wird-fuer-jedes-projekt.md)
- **Ändert:** [ADR-0177](0177-chat-sitzungen-erhalten-eine-alltagsweisung-statt.md) (Chat ohne Vorgaben, erkannt an Adapter und Projekt)

## Context

1 von 34 Sitzungen führte eine To-do-Liste, 1 von 27 Repos hatte eine Projektdatei. Die Regel zum Plan steckte in der Liste
hinter `sessionRules.enabled`. Die ist ab Werk aus, weil der Vergleich
[T114.6](../messlauf/2026-12-22-p114-sitzungsregeln-stufe-1.md) mit den damals fünf Regeln schlechter ausfiel (Abnahme 9
statt 13 von 15). Wer nur die To-do-Liste wollte, musste alle Regeln einschalten.

## Decision

1. **Die Vorgabe zur To-do-Liste gilt immer** und steht als `PLAN_RULE` außerhalb der Regelliste. Einen Schalter gibt es
   nicht. Ohne Aufgaben-Werkzeug nennt der Hub `hubctl plan` (ADR-0174).
2. **Die fünf übrigen Regeln bleiben hinter dem Schalter und ab Werk aus.** AC-P114-6 gilt weiter.
3. **Der Hub legt fehlende Learning-Loop-Dateien an**, die globale und je Projekt eine. Vorhandenes überschreibt er nie.
4. **Die Projektdatei liegt neben der globalen** (`projekte/<name>-<kennung>.md`), nicht im Repo: Der Hub ändert fremde Repos
   nicht ungefragt (ADR-0153), und eine neue Datei im Arbeitsbaum hielte Direktstart und Main-Sync auf. Eine
   `docs/learning-loop.md` im Projekt hat Vorrang.
5. Kann der Hub nicht schreiben, steht es im Log und der Agent bekommt wie bisher den Auftrag, die Datei anzulegen.
6. **Die Chat-Fassade bekommt dieselben Vorgaben im Hintergrund** (Nutzerentscheid 29.12.2026; ändert ADR-0177, das sie dort
   wegließ). Davor steht, dass sie nur für echte Aufgaben gelten: Auf eine Begrüßung antwortet der Agent sofort. Danach
   steht bei jeder Frage die Weisung in Alltagssprache: Die Antwort nennt keine der Vorgaben und kündigt sie nicht an.
   - **Erkannt wird das Projekt aus `chat`, nicht das Harness.** Ein Chat bleibt einer, wenn er zu pi, Claude oder OpenCode
     wechselt, auch im Verlauf. `chat.adapter` sagt nur noch, womit ein neuer Chat beginnt.
   - **Die To-do-Liste steht bei jeder Frage in der Weisung.** Nur mit der ersten Nachricht ging sie unter (P0049 V4). Der Mensch
     sieht sie als eine Zeile zum Aufklappen. Quelle ist der Plan des Hubs (ADR-0174).
   - **Kurze Ankündigungen vor einem Werkzeug blendet der Chat aus**, sobald eine mindestens so lange Antwort folgt: Kleine
     Modelle schreiben sie trotz Weisung. Die klassische Oberfläche zeigt weiter alles.
   - Notizen dürfen Gesprächsinhalte enthalten und liegen für alle Chats am selben Ort. Eine Trennung je Person fehlt noch.
7. Ausgenommen bleiben Loop-Adapter, technische Einmal-Sessions und Slash-Befehle.

## Consequences

- Der Hub gibt vor, er erzwingt kein Verhalten: Ein Modell kann die Liste trotzdem auslassen.
- Jede Session bekommt je Kontext rund 1,5 KB mehr Text. Ob To-do-Liste und Learning-Loop die Abnahmequote ändern, ist
  nicht gemessen. Zeigt ein Vergleich nach T114.6 einen Nachteil, wird diese Entscheidung neu geprüft.
- Laufende Sessions bekommen die neue Fassung mit der nächsten Nachricht. Nach einem Hub-Neustart kommt der Text nicht mehr
  doppelt; bisher galt die Learning-Loop dann als geändert.
