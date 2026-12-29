---
id: P0044
title: Ausgelagerte Chatantworten bleiben in der Fläche angeschnitten
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: [0179]
skills: []
superseded_by:
---

# P0044: Ausgelagerte Chatantworten bleiben in der Fläche angeschnitten

**Vermutete Ursache:** `conversation.fillBlobs` läuft nur, wenn die Leitung auf `live` geht. Eine
Antwort, die erst später eintrifft und wegen K5 ausgelagert ist (`blobRef` gesetzt, im Ereignis nur
eine Vorschau), wird nie nachgeladen — die Fläche zeigt den Anfang und meldet nichts.

## Attempts

- V1 2026-12-28
  - **Context:** AncientVoid main `4fe122b26`, produktiver Hub auf 127.0.0.1:7373, Chat-Fläche im
    Browser 1280x720, Sitzung mit einer 30-Sätze-Antwort
  - **Change:** `rebuild()` löst das Nachladen jetzt selbst aus, wenn ein Eintrag ohne Volltext
    in der Fläche steht; eine Anfrage zugleich, fehlgeschlagene werden gemerkt und nicht erneut
    geholt. Dazu: Übergaberegel für die mitlaufende Antwortblase (`domain/live-text.ts`) — sie
    weicht erst, wenn die Antwort zu **dieser** Frage als Ereignis da ist und ihr Volltext geladen
    ist.
  - **Why:** Beim Test des mitlaufenden Antworttexts fiel auf, dass die fertige Antwort nur mit
    260 von 4117 Zeichen in der Fläche stand. Ohne die wachsende Blase wäre das den Menschen
    bisher als vollständige Antwort gezeigt worden.
  - **Hypothesis:** Wenn Nachladen an das Ereignis gebunden ist, erscheint der volle Text, sobald
    `rebuild()` die Lücke selbst bemerkt.
  - **Expected (before the test):** Eine lang geäußerte Antwort steht vollständig in der Fläche
    (Zeichenanzahl wie im Auslagerungsspeicher), kein Hinweis auf Unvollständigkeit, keine zweite
    Blase.
  - **Result:** Browser 1280x720: fertige Antwort 2887 Zeichen vollständig, Ende lesbar, keine
    wachsende Blase mehr, kein Unvollständigkeits-Hinweis; Vorschau-Fall (260 Zeichen) nicht mehr
    reproduzierbar. Domän-Test `apps/pwa/test/features/chat/live-text.test.ts` 3/3 grün (Übergabe
    nur bei geladenem Volltext).

- V2 2026-12-28 (eigener Fehler, durch die Pipeline gefunden)
  - **Context:** Branch `chat-flaeche-fuenf-punkte`, Pull Request #1981; der breite Prueflauf
    haengt 43 Minuten in einem einzigen Schritt,während andere Läufe nach 3–8 Minuten fertig sind
  - **Change:** Das Nachladen aus V1 wurde an eine Grenze gelegt: ausgelöst nur, wenn wirklich noch
    ein Volltext zu holen ist (nicht geladen, nicht als Fehlversuch gemerkt, sauberer Verweis).
  - **Why:** Meine eigene Regel war zu weit gefasst. `rebuild()` sah einen Eintrag ohne Volltext,
    rief das Nachladen auf, das Nachladen rief `rebuild()` auf — und weil ein nicht holbarer
    Volltext für immer „ohne Volltext“ aussieht, drehte die Fläche sich im Kreis. Dieselbe Antwort
    zweimal im Strom verstärkte es.
  - **Hypothesis:** Wenn die Fläche nur nachlädt, wenn etwas zu holen ist, endet die Kette nach dem
    ersten Fehlversuch, und `incomplete` bleibt ehrlich.
  - **Expected (before the test):** Ein Test mit nicht holbarem Volltext endet in Sekunden und meldet
    genau einen hol-Versuch; ohne die Grenze läuft er endlos.
  - **Result:** Ohne Grenze: der Test hängt (120 s ohne Ergebnis, der Lauf wurde abgebrochen). Mit
    Grenze: 14/14 grün in 0,3 s, genau ein Versuch, `incomplete` gemeldet.
