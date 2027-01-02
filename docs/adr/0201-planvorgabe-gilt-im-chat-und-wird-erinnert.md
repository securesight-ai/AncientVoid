# 0201: Die Planvorgabe gilt auch im Chat, verlangt eine Websuche, und der Hub erinnert beim ersten Code-Edit ohne Plan

- **Status:** angenommen (Nutzerauftrag 01.01.2027), mit dem Merge
- **Date:** 2027-01-01
- **Ergänzt:** [ADR-0192](0192-planvorgabe-kommt-mit-dem-hub.md) und ersetzt dort Punkt 3, [ADR-0181](0181-der-hub-haelt-die-to-do-liste-ehrlich.md)
  (gleicher Weg für die Erinnerung)

## Context

ADR-0192 ließ die Chat-Fassade aus: „Dort wird nicht programmiert.“ Das stimmt nicht mehr. Am 01.01.2027 entstanden im Chat eine ganze App
und eine Korrektur am Hub (BUG-0529), die Korrektur ohne Plan. Der Agent kannte die Regel aus einer anderen Datei und überging sie trotzdem.
Die Doku von Claude Code zieht die Grenze genauso: Wird eine geschriebene Regel immer wieder übersehen, gehört sie in die Technik.
https://code.claude.com/docs/en/best-practices

## Decision

1. **Jede Session bekommt die Planvorgabe, auch im Chat.** Dort schreibt der Agent den Plan in Alltagssprache; Dateinamen stehen nur in der
   Stand-Datei.
2. **Vor dem Plan steht eine Websuche.** `plan-vor-code` verlangt mindestens zwei Suchen und eine gelesene Primärquelle; das Ergebnis steht als
   `Recherche:` im Plan. Vertrauliches kommt nie in eine Suche.
3. **Der Hub erinnert beim ersten Code-Edit ohne Plan**, höchstens einmal je Auftrag, für jedes Harness mit Eingabe im laufenden Zug. Als Plan
   zählt eine Antwort mit `Ziel:` und `Nachweis:`. Als Code-Edit zählen Datei-Werkzeuge und Schreibzugriffe über die Shell
   (`domain/code-edit.ts`); reine Texte und `/tmp` zählen nicht.
4. **Keine Sperre.** Eine Tippfehlerzeile oder die Fortsetzung eines stehenden Plans braucht keinen neuen; der Agent darf die Erinnerung dann
   übergehen.

## Verworfen

- **Der Edit wird blockiert, bis ein Plan dasteht:** geht nur bei Harnessen mit eigenem Hook, und jeder Fehlalarm hielte die Arbeit an.
- **Die Regel noch deutlicher schreiben:** Sie stand schon deutlich da.

## Consequences

- Der Stand ist flüchtig wie bei ADR-0181: Nach einem Hub-Neustart kann dieselbe Arbeit noch einmal erinnert werden.
- Der Hub prüft, ob ein Plan dasteht, nicht ob er gut ist oder ob wirklich gesucht wurde.
- Harnesse ohne Eingabe im laufenden Zug bekommen nur die Vorgabe, keine Erinnerung.

## Nachtrag 02.01.2027 (`sim/P0096`)

- **Der Plan in der Stand-Datei zählt für die Erinnerung mit.** Claude liefert lange Zwischentexte nur als gekürzten Denk-Text; der Hub sah den
  Plan deshalb nicht, obwohl er geschrieben war, und der Mensch sah ihn auch nicht.
- **Im Chat passt der Plan in 200 Zeichen**, damit er als Nachricht ankommt. Die ausführliche Fassung steht in der Stand-Datei.
- **Wegwerf-Proben in `/tmp` mit relativem Ziel und Skripte, die nur Notizen schreiben, zählen nicht mehr** als Code-Edit.
- **Nur was ein Mensch schreibt, beginnt einen neuen Auftrag** (BUG-0531): Vermerke der CLI und Aufträge an Subagenten setzen den Plan nicht mehr
  zurück. Ein Schreibziel gehört zum letzten `cd` davor.
