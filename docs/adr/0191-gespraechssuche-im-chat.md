# 0191: Der Chat hat eine eigene Gesprächssuche, gewertet je Gespräch, im Speicher des Hubs

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0070](../../sim/P0070-chat-verlauf-ohne-suche.md)
- **Ergänzt:** [ADR-0170](0170-chat-fassade-zweite-oberflaeche-mit-hub-schalter.md), [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md)

## Context

Im Chat-Verlauf ließ sich nur blättern. Die Volltextsuche des Hubs passt für Laien schlecht (P0070 V1): Sie verlangt alle
Wörter in einer Nachricht, sucht Füllwörter mit, kennt weder Wortformen noch Zeitangaben und läuft über die Werkzeugspuren
aller Sessions. An 39 Anfragen mit bekanntem Ziel stand das richtige Gespräch 25-mal vorn, eine Anfrage dauerte bis 1,4 s.

## Decision

1. **Ein Treffer ist ein Gespräch**, mit bis zu zwei Fundstellen. Die Wörter dürfen auf mehrere Nachrichten verteilt sein.
2. **Der Hub hält Fragen und Antworten des Chat-Projekts als Wortindex im Speicher.** Quelle ist `transcript_lines`; es gibt
   keine neue Tabelle, und nach einem Neustart entsteht er in Millisekunden neu. Denk- und Werkzeugzeilen, die unsichtbare
   Längenvorgabe, die Vorschlagszeile und Linkziele zählen nicht.
3. **Verglichen wird nur mit Wörtern aus den eigenen Gesprächen**: gleich, gleicher Stamm, Wortanfang, Wortteil, dann erst
   Vertipper. Füllwörter und Reden über das Gespräch („wo hatte ich gefragt …“) zählen nicht als Suchwort.
4. **Zeitangaben liest die Oberfläche** („gestern“, „letzte Woche“, „28.12.“), weil nur sie die Zeitzone des Menschen kennt.
   Ist in der Zeit nichts, zeigt sie Treffer von anderen Tagen und sagt das.
5. **Nach dem Sinn sucht das Hilfsmodell des Hubs** (`assistant.model`), wenn es eingerichtet ist. Es bekommt eine nummerierte
   Liste der Gespräche und antwortet nur mit Nummern. Von selbst läuft es, wenn es keinen klaren Treffer gibt, sonst auf
   Knopfdruck. Was es nennt, steht unter „Könnte passen“.
6. **Ein Treffer öffnet die Nachricht:** `#/chat/<id>/seq/<n>`, auch vor dem geladenen Stück, mit markierten Fundwörtern.

## Verworfen

- **Die vorhandene Suche nur filtern:** bleibt wörtlich und blockiert den Hub je Tastendruck.
- **Ein zweiter FTS5-Index:** kann Wortanfänge, aber keine Vertipper, Wortteile und Zusammensetzungen, und braucht eine
  Migration und doppelte Pflege.
- **Vektorsuche:** braucht ein eigenes Embedding-Modell auf jedem Hub. Das Hilfsmodell ist oft schon da und traf in der Probe
  6 von 7 Umschreibungen.
- **Das Modell Suchwörter ergänzen lassen:** brachte allgemeine Wörter und damit falsche Treffer.

## Consequences

- Ohne Hilfsmodell findet die Suche keine Umschreibungen („Abendessen“ für „Suppe“). Die Oberfläche bietet es dann nicht an.
- Mit Hilfsmodell gehen Titel, Fragenanfänge und Stichworte aller Gespräche an dieses Modell. Ist es ein fremder Dienst,
  verlassen sie den Rechner; dasselbe gilt dort schon für Titel und Weiterfragen.
- Der Index kostet bei 1000 Gesprächen rund 50 MB, 2 s beim ersten Suchen und höchstens rund 50 ms je Anfrage (künstlicher
  Bestand). Er entsteht erst mit der ersten Suche.
- Lange Fragen und Antworten (über 4 KB) zeigte der Chat gekürzt oder als Rohtext. Für den Sprung lädt er jetzt den Volltext.
