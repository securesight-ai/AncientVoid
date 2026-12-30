# 0194: Ein unbeantwortetes Review-Angebot schickt der Hub nach fünf Minuten selbst ab; Folgefragen sind überall Knöpfe

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Ändert:** [ADR-0190](0190-review-angebot-nach-programmieraufgaben.md) §3 („bietet an, startet nicht“) und dessen Verworfen-Punkt
  „Review nach jeder Aufgabe von selbst“; [ADR-0179](0179-chat-folgefragen-kommen-als-vorschlagszeile.md) (Knöpfe jetzt auch in der Profi-Ansicht)
- **Ergänzt:** [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md) (Wortlaut Fassung 9)

## Context

Nach einer Programmieraufgabe bot der Agent ein Review an und wartete. Kam niemand, blieb die Arbeit ungeprüft liegen. In der
Profi-Ansicht stand das Angebot als Satz, Folgefragen gab es dort nur als Text. Der Nutzer wollte Knöpfe und einen Timer, der
nach fünf Minuten ohne Reaktion von selbst auslöst.

## Decision

1. **Das Angebot ist eine Zeile:** `Folgefragen: Prüf die Änderung noch einmal kritisch` (englisch `Follow-ups: Review the
   change critically`), dahinter höchstens zwei eigene Folgefragen. Chat und Profi-Ansicht machen daraus Knöpfe.
2. **Der Timer läuft im Hub** (`ReviewTimer`): Steht das Angebot als erste Folgefrage am Zugende, wird er gestellt; nach fünf
   Minuten Ruhe geht der feste Auftrag `REVIEW_AUTO_TEXT` unter dem Absender `automation:review-timer` hinaus. So feuert er
   auch bei geschlossenem Handy und genau einmal, egal wie viele Geräte offen sind.
3. **Nur fester Text läuft von selbst** (Nutzerentscheid 1a). Die Antwort entscheidet nur, ob der Timer läuft; was gesendet
   wird, legt der Hub fest (PRD §8.5). Folgefragen, die der Agent formuliert, sind Knöpfe ohne Timer.
4. **Höchstens ein Auto-Schritt je Nachricht des Menschen**, damit keine Kette ohne Menschen entsteht.
5. **Jede Eingabe hält ihn an:** eine Nachricht, ein Knopf, ein anderer Start. Arbeitet die Session beim Ablauf, geht nichts
   hinaus. Ein eigener Abbrechen-Knopf entfällt (kein belegter Fall; er hätte `SessionsApi` samt Test-Attrappen geändert).
6. **Journal und Wiederherstellung:** Jeder Schritt steht als `session.review_timer` (armed, cancelled, fired) im Journal. Die
   Oberfläche zeigt daraus die Restzeit; nach einem Hub-Neustart stellt der Hub den Timer mit der Restzeit wieder her (K7).

## Verworfen

- **Auch die Folgefragen des Agenten automatisch senden:** Agententext würde zur Nachricht des Menschen (Prompt-Injection-Grenze).
- **Timer nur in der offenen App:** feuert nicht bei geschlossenem Handy und mehrfach bei mehreren Geräten.
- **Keine Grenze der Auto-Schritte:** Antwort, Auto-Schritt, neue Folgefragen und so weiter kosten ohne Ende Tokens.

## Consequences

- Nach einer Programmieraufgabe ohne Reaktion kostet ein Review Minuten und Tokens; ADR-0190 hatte das bewusst vermieden.
- Die Profi-Ansicht zeigt die Zeile `Folgefragen:` weiter im Antworttext und darunter als Knöpfe.
- Ob die Vorgabe die Abnahmequote ändert, ist nicht gemessen (Vergleich nach P90 §3.6 steht aus).
