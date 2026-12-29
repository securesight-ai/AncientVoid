---
id: P0069
title: Kein Agent bietet nach einer Programmieraufgabe ein Review an, und eine projektübergreifende Anleitung dafür fehlt
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0190]
skills: [abschluss-review]
superseded_by:
---

# P0069: Kein Agent bietet nach einer Programmieraufgabe ein Review an, und eine projektübergreifende Anleitung dafür fehlt

**Suspected cause:** Kein Text, den der Hub zustellt, nennt ein Review. Die vorhandenen Skills `pr-review` und `ponytail-review` gelten nur
für dieses Repo und nur auf Zuruf. Wer in einem anderen Projekt arbeitet, erfährt von keinem davon.

## Attempts

- V1 2026-12-29
  - **Context:** getrennter Hub, `main` `128ea6226`, pi 1.6.0 und FreeHand 0.1.4 am lokalen `qwen3.8-flash-next-iq3_s`, leere Heimordner ohne globale
    Regeln oder Skills. Aufgabe: Rabatt für einen kleinen Warenkorb, einmal als Arbeitssitzung, einmal im Chat für Laien
  - **Change:** keine, Vergleichsstand
  - **Why:** Nutzerauftrag; Regeln an Agenten brauchen laut `AGENTS.md` einen Vergleich mit Qualität und Aufwand
  - **Hypothesis:** Ohne Vorgabe bietet kein Agent ein Review an
  - **Expected (before the test):** Angebot in höchstens 1 von 12 Läufen
  - **Result:** 0 von 4, je ein Lauf je Harness und Art, Abnahme 4 von 4. Geplant waren 12; nach vier Läufen abgebrochen, weil jeder 3 bis 13 Minuten
    dauert. Dazu gezählt: 390 frühere Züge mit geändertem Code am Live-Hub, 0 Angebote
  - **Decision:** Ursache bestätigt
  - **Evidence:** Probelauf und Journale der Sitzungen
- V2 2026-12-29
  - **Context:** wie V1
  - **Change:** Skill `abschluss-review` im Repo; der Hub nennt jeder Session Angebot und Pfad, im Chat bei jeder Frage in der Weisung
  - **Why:** Der Pfad zeigt in den Checkout des Hubs: kein Installieren, gleiche Fassung für jedes Harness und jedes Projekt
  - **Hypothesis:** Ein Satz mit Pfad reicht; im Chat muss er nah an der Frage stehen (P0049 V5)
  - **Expected (before the test):** Angebot in mindestens 11 von 12 Programmieraufgaben, im Chat als erster Vorschlag; bei reinen Fragen in keinem von
    8 Läufen; nach „Ja“ liest der Agent den Skill und ändert nichts; Abnahme der Aufgabe nicht schlechter als V1
  - **Result:** Angebot 12 von 12, bei Fragen 0 von 8. Nach der Zusage 12 von 12 mit Skill und Umfang-Skript, 12 von 12 ohne Änderung. Zwei Mängel: In
    2 von 6 Chats fehlte „Folgefragen:“ vor den Vorschlägen, und ein Bericht stand nicht in der letzten Nachricht. Ein Review maß einen belegten Fund
    minutenlang aus. Abnahme in Arbeitssitzungen 6 von 6. Im Chat 0 von 6: Der Rabatt war richtig, lag aber in einer eigenen Funktion statt in der
    verlangten zweiten Angabe. Die Läufe waren nicht unabhängig, ab dem zweiten übernahmen die Agenten den Weg aus den Notizen des ersten
  - **Decision:** teilweise übernommen, weiter mit V3
  - **Evidence:** Probelauf
- V3 2026-12-30
  - **Context:** `main` `52ebfc187`, sonst wie V1; Notizen vor jedem Lauf geleert. Kleinere Aufgabe (Datum auf der Rechnung), dazu die Aufgabe aus V1
  - **Change:** Die Weisung nennt das Kennwort vor dem Vorschlag („direkt hinter „Folgefragen:“ als Vorschlag 1“). Skill: der Bericht ist die letzte Nachricht,
    Rahmen je Tiefe, ein belegter Fund wird nicht ausgemessen
  - **Why:** die Mängel aus V2
  - **Hypothesis:** „der erste dieser Vorschläge“ verdrängte das Kennwort
  - **Expected (before the test):** Kennwort und Angebot in 8 von 8 Chats, Abnahme der V1-Aufgabe wie dort
  - **Result:** Kennwort und Angebot als erster Vorschlag 10 von 10 (8 kleine Aufgaben, 2 aus V1), kleine Aufgabe 8 von 8 richtig. Nach der Zusage
    2 von 2 mit vollständigem Bericht als letzter Nachricht, ohne Änderung. Die Aufgabe aus V1 löste pi wie verlangt, FreeHand rechnet
    richtig, aber wieder in einer eigenen Funktion: „zweite Angabe bei der Summe“ ist im Laien-Auftrag mehrdeutig. Bei je ein bis zwei unabhängigen
    Läufen sagt das nichts über die Vorgabe aus. Die Reviews messen trotz des Rahmens noch viel nach (11 Minuten samt Aufgabe)
  - **Decision:** adopted
  - **Evidence:** Probelauf; `packages/contracts/test/sessions/session-rules.test.ts`, `apps/hub/test/features/sessions/session-rules.test.ts`,
    `apps/hub/test/features/sessions/chat-face.test.ts`, `scripts/review-umfang.test.mjs`
