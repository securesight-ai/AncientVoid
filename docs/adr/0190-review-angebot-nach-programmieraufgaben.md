# 0190: Nach Programmieraufgaben bietet der Agent ein Review an, die Anleitung kommt mit dem Hub

- **Status:** angenommen (Nutzerauftrag 29.12.2026), mit dem Merge
- **Date:** 2026-12-29
- **Evidence:** [P0069](../../sim/P0069-agenten-bieten-nach-code-kein-review.md)
- **Ergänzt:** [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md) (Wortlaut Fassung 7),
  [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md), [ADR-0179](0179-chat-folgefragen-kommen-als-vorschlagszeile.md)

## Context

Kein Agent bot nach einer Programmieraufgabe eine Gegenprüfung an (P0069 V1). Die Skills `pr-review` und `ponytail-review`
gelten nur für dieses Repo und nur auf Zuruf. Ein Skill allein reicht nicht: Jedes Harness sucht seine Skills an einem anderen
Ort, und in fremden Projekten liegt keiner davon.

## Decision

1. **Die Anleitung `abschluss-review` liegt im Repo des Hubs**, samt Hilfsskript daneben. Sie gilt für jedes Projekt und
   setzt nichts aus diesem Repo voraus.
2. **Der Hub nennt jeder Session den Pfad.** Kein Projekt und kein Harness braucht eine Kopie, und alle lesen dieselbe
   Fassung. Fehlt die Datei in einer Installation, steht das im Log, und es gibt kein Angebot.
3. **Der Agent bietet an, er startet nicht.** Ein Satz am Ende, einmal je Aufgabe, nur nach geändertem Programmcode. Die
   Anleitung verlangt erst den Bericht; geändert wird nach Zustimmung.
4. **Die Vorgabe gilt immer**, wie die zur To-do-Liste. Sie steht nicht in der abschaltbaren Regelliste, die nach T114.6 ab
   Werk aus ist.
5. **Im Chat steht das Angebot bei jeder Frage in der Weisung** und wird der erste Vorschlag unter der Antwort. Nur einmal
   zugestellt ginge es unter (P0049 V4).
6. Ausgenommen bleiben Loop-Adapter, technische Einmal-Sessions und Slash-Befehle (ADR-0180).

## Verworfen

- **Kopien in die Skill-Ordner der Harnesses schreiben:** Der Hub müsste jeden Ort kennen, fremde Heimordner ändern und
  veraltete Kopien nachziehen.
- **Review nach jeder Aufgabe von selbst:** kostet jedes Mal Minuten und Tokens, auch bei Kleinigkeiten.
- **Ein Knopf in der Oberfläche:** Die Oberfläche weiß nicht, ob die Aufgabe fertig ist. Der Agent weiß es.

## Consequences

- Der Hub gibt vor, er erzwingt nichts: Ein Modell kann das Angebot auslassen.
- Eine Arbeitssession bekommt je Kontext rund 0,6 KB mehr Text, ein Chat rund 0,4 KB je Frage.
- Laufende Sessions bekommen die neue Fassung mit der nächsten Nachricht.
- Gemessen mit pi und FreeHand am lokalen Modell: Angebot 0 von 4 vorher, 22 von 22 nachher, bei reinen Fragen 0 von 8.
  Einen Einfluss auf die Güte der Aufgabe selbst zeigt die Probe nicht, dafür ist sie zu klein. Für Claude, Codex und OpenCode ist die
  Quote über den Hub nicht gemessen.

## Nachtrag 30.12.2026: geändert durch ADR-0194

Bleibt das Angebot fünf Minuten ohne Reaktion, schickt der Hub den festen Review-Auftrag selbst ab, höchstens einmal je
Nachricht des Menschen ([ADR-0194](0194-review-laeuft-nach-fuenf-minuten-ruhe-von-selbst.md)). §3 und der Verworfen-Punkt
„Review nach jeder Aufgabe von selbst“ gelten damit nicht mehr.
