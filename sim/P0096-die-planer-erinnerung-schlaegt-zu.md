---
id: P0096
title: Die Planer-Erinnerung schlägt zu Unrecht an
status: solved
area: sessions
opened: 2027-01-02
updated: 2027-01-02
models: [claude-opus-5-6]
adr: ["0201"]
skills: []
superseded_by:
---

# P0096: Die Planer-Erinnerung schlägt zu Unrecht an

**Suspected cause:** Die Erkennung nimmt Wegwerf-Proben und Notizen für Programmcode, und lange Zwischentexte kommen nicht als Nachricht an.

## Attempts

- V1 2027-01-02
  - **Context:** Chat mit Claude über den Hub, Stand `1c79a3c83`; zwei Erinnerungen zu Unrecht an einem Abend
  - **Change:** keine, Auswertung aller gespeicherten Werkzeugaufrufe
  - **Why:** Jede falsche Erinnerung kostet Zeit und Glaubwürdigkeit
  - **Hypothesis:** siehe vermutete Ursache
  - **Expected (before the test):** unbekannt, erste Messung
  - **Result:** Von 2.676 erkannten Eingriffen waren 264 keine (Wegwerf-Ordner mit relativem Ziel, `write_text` auf Notizen). Von den Zwischentexten dieses Gesprächs kamen alle bis
    193 Zeichen als Nachricht an, die längeren (Pläne) nur als Denk-Text von 160 bis 320 Zeichen
  - **Decision:** open
  - **Evidence:** `events.jsonl` aller Sitzungen, Vergleich alte gegen neue Erkennung
- V2 2027-01-02
  - **Context:** wie V1
  - **Change:** relative Ziele in `/tmp` und Skripte ohne genannte Code-Datei zählen nicht; Plan in der Stand-Datei zählt; Chat-Plan höchstens 200 Zeichen
  - **Why:** V1
  - **Hypothesis:** die Fehlalarme verschwinden, ohne dass echte Eingriffe durchrutschen
  - **Expected (before the test):** rund 180 Treffer weniger, keiner davon ein echter Code-Edit
  - **Result:** 264 Treffer weniger, keiner dazu. Stichprobe von 12: 11 keine Code-Edits, 1 echter (Ziel steht in einer Variablen)
  - **Decision:** adopted
  - **Evidence:** `code-edit.test.ts`, `plan-guard.test.ts`
- V3 2027-01-02
  - **Context:** Stand `6c304d2fa`, dasselbe Gespräch; 15 Erinnerungen an einem Tag, obwohl der Plan jedes Mal als Nachricht unter 200 Zeichen dastand
  - **Change:** Vermerke der CLI und Aufträge an Subagenten sind kein Nutzer-Ereignis mehr (BUG-0531); jedes Schreibziel gehört zum letzten `cd` davor
  - **Why:** Zwischen Plan und Erinnerung lag jedes Mal ein Eintrag „[Image: original …]“ oder der Auftrag an einen Subagenten, beide als Nachricht des Menschen gespeichert
  - **Hypothesis:** Ohne falsche Nutzer-Ereignisse vergisst der Hub den Plan nicht mehr
  - **Expected (before the test):** mindestens 6 der 16 Erinnerungen fallen weg; die Code-Erkennung ändert sich an unter 1 % der Aufrufe
  - **Result:** am Verlauf 70 falsche Nutzer-Ereignisse weniger, 6 von 16 Erinnerungen unbegründet; Erkennung 3 weniger (alles Wegwerf-Proben), 10 mehr (echte Eingriffe) von 41.894
  - **Decision:** adopted
  - **Evidence:** `normalize.test.ts`, `code-edit.test.ts`, `bugs/bug-0531-bildvermerk-gilt-als-nachricht-des-menschen.md`
