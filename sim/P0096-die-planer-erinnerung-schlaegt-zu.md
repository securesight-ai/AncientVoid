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
