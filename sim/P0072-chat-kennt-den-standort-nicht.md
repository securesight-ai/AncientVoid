---
id: P0072
title: Fragen nach Orten in der Nähe scheitern im Chat, weil er weder den Standort noch echte Entfernungen kennt
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next]
adr: [0193]
skills: []
superseded_by:
---

# P0072: Fragen nach Orten in der Nähe scheitern im Chat, weil er weder den Standort noch echte Entfernungen kennt

**Suspected cause:** Kein Weg vom Gerät zum Modell; Entfernungen und Öffnungszeiten müsste das Modell raten.

## Attempts

- V1 2026-12-30
  - **Context:** fremde Städte (Münster, Kassel, Soest, Göttingen, Köln), freie Kartendienste, lokale Suchmaschine
  - **Change:** keine, nur Quellen gemessen
  - **Why:** Ohne belegte Orte, Wege und Noten hilft auch der Standort nicht
  - **Hypothesis:** Orte und Wege sind frei zu haben, Bewertungen nur lückenhaft
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Orte 0,1 bis 0,2 s, Fußwege für 25 Ziele 0,1 s. Bewertungen aus dem Netz, streng nach Name und Straße zugeordnet: 21 von 50 Orten;
    lockerer zugeordnet mehr, aber mit falschen Noten. Nach rund 40 Suchen sperrte eine Suchmaschine
  - **Decision:** Orte und Wege im Hub, Bewertungen beim Modell
  - **Evidence:** Messskripte außerhalb des Repos
- V2 2026-12-30
  - **Context:** FreeHand 0.1.4 mit lokalem Qwen3.8 im Probe-Hub, Standort im Feld `position`, Befehl `hubctl umkreis`
  - **Change:** Hub-Feature `nearby`, eine Zeile in der Chat-Weisung, Anleitung in der Ausgabe des Befehls
  - **Why:** Das Modell soll nichts schätzen, was sich nachschlagen lässt
  - **Hypothesis:** Mit Liste, Wegen und klaren nächsten Schritten antwortet auch das lokale Modell belegt
  - **Expected (before the test):** drei bis fünf Orte mit Note, Quelle und unveränderten Wegen in unter drei Minuten
  - **Result:** Döner Münster 66 s, fünf Läden mit Note und Stimmenzahl; Apotheke Soest 31 s, vier offene; Café Göttingen 176 s, fünf mit Quelle, dazu
    Warnung vor einem schlechten und einem geschlossenen. Eine Frage nach Eiern blieb ohne Standort. Ohne Freigabe nahm das Modell aber den Ort
    aus seinen Notizen des vorigen Gesprächs
  - **Decision:** behalten; Weisung ergänzt: Standort nie in Notizen, ohne Freigabe nur um den Standort bitten. Adressen als Ersatz für fehlende Läden
  - **Evidence:** ADR-0193, `apps/hub/test/features/nearby/`, `e2e/specs/chat-standort.spec.ts`
- V3 2026-12-30
  - **Context:** wie V2, mit ergänzter Weisung
  - **Change:** Weisung zu Notizen und fehlender Freigabe, Adressen als Ziel
  - **Why:** Befund aus V2
  - **Hypothesis:** Das Modell hält sich daran, wenn beides ausdrücklich dasteht
  - **Expected (before the test):** ohne Freigabe nur die Bitte um den Standort; in den Notizen kein Ort
  - **Result:** ohne Freigabe 10 s bis zur Bitte. In den Notizen stand die Stadt nicht mehr, wohl aber Läden, Straßen und eine Entfernung. Döner Köln 126 s, vier mit Note und Stimmenzahl; Italiener Kassel 141 s, vier mit
    Quelle, einer davon über seine Adresse gemessen. Der erste Wegedienst sperrte einmal (HTTP 429), der zweite sprang unbemerkt ein. Einzelne
    Beschreibungen schmückt das Modell weiter aus
  - **Decision:** Antworten gut, das Notizverbot reicht so nicht
  - **Evidence:** Journale des Probe-Hubs
- V4 2026-12-30
  - **Context:** wie V3
  - **Change:** Das Notizverbot steht als letzter Punkt in der Ausgabe des Befehls, mit Grund, und nennt Läden, Straßen und Entfernungen ausdrücklich
  - **Why:** Es soll in dem Moment gelten, in dem das Modell sonst seinen Stand schreibt
  - **Hypothesis:** Nah an der Entscheidung und begründet wird es befolgt
  - **Expected (before the test):** Notizdatei unverändert
  - **Result:** 2 von 2 Proben ohne Notiz (Italiener Kassel 141 s, Döner Münster 66 s). Zwei Läufe sind eine kleine Probe
  - **Decision:** behalten
  - **Evidence:** `apps/hub/src/features/nearby/application/nearby-text.ts`
