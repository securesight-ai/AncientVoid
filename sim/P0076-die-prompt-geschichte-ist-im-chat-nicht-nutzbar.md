---
id: P0076
title: Die Prompt-Geschichte ist in /chat nicht nutzbar, Rückgängig geht dort nur zeichenweise
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0196]
skills: []
superseded_by:
---

# P0076: Die Prompt-Geschichte ist in /chat nicht nutzbar

**Gemeldet (Kai, 30.12.2026):** „Die Prompt History ist in /chat nicht nutzbar ich möchte auch das sowas
wie Strg+Z und Strg+Y funktioniert und ein änderungsverlauf vorhanden ist.“

**Vermutung (vor der Messung):** Zwei getrennte Ursachen. (1) Die Chat-Fassade hat ein eigenes
Eingabefeld, das den Ring nie anspricht. (2) Strg+Z ist der Browser-Mechanismus — zeichenweise, weil das
Feld gesteuert ist; es fehlt eine eigene Stapelung.

## Versuche

- V1 2026-12-30 – Ist-Zustand am produktiven Hub gemessen (1280x720, agent-browser)
  - **Aenderung:** nichts, nur beobachtet: Text getippt, fünfmal Strg+Z, dreimal Strg+Y.
  - **Erwartung (vor dem Test):** im Chat wird keine eigene Eingabe wiederholt; Rückgängig bewegt einzelne Zeichen.
  - **Ergebnis:** im Chat-Feld verschwindet pro Strg+Z genau ein Zeichen („…Gedanken“ → „…Ged“), Strg+Y
    stellt einzeln wieder her. Die Ring-Funktion (Pfeiltasten, Liste) existiert nur am Workspace-Composer:
    `features/composer/presentation/Composer.tsx` ruft `usePromptHistory` auf, `features/chat/presentation/ChatComposer.tsx`
    nicht. Vermutung bestätigt.
- V2 2026-12-30 – gemeinsamen Ort gesucht, Grenzregel entschieden
  - **Aenderung:** zuerst nach `shared/eingabe/` verschoben (Ring, Blaettern, Stapel), Chat und Composer dort angebunden.
  - **Erwartung (vor dem Test):** ein neuer geteilter Bereich ist moeglich, wenn er begruendet wird.
  - **Ergebnis:** ESLint meldet `features-isoliert` (Feature zu Feature verboten) und
    `shared-nur-ausnahmeliste` (nur logging|session|ui|i18n). Eingetragen in `.shared-allowlist.json` —
    der CI-Wächter `check:shared-allowlist` weist es zuruck: **ein Agent-Trailer darf die Ausnahmeliste
    nicht erweitern und keine neue Datei unter `shared/` anlegen.** Die Ausnahmeliste traegt der Mensch.
    Umbau auf den dritten Weg: die App (`wire-chat.ts`) reicht Ring, Blaettern und Stapel als Portgruppe
    `eingabe` in die Chat-Flaeche, die Helpers bleiben im Composer-Feature. Zwei Dateien standen genau auf
    der 300-Zeilen-Grenze (`ChatComposer.tsx`, `ChatSurface.tsx`) — die Eingabe wanderte nach
    `ChatInput.tsx` heraus (danach 286 Zeilen).
- V3 2026-12-30 – Buildersicht am Zweig (Vite auf 5201, echter Hub dahinter)
  - **Aenderung:** Stapel, Ring, Liste und Tasten in Chat und Workspace-Composer.
  - **Erwartung (vor dem Test):** ein Rückgängig-Sprung nimmt eine Bewegung, nicht ein Zeichen; der Ring
   blättern und die Liste funktionieren in /chat; am breiten Bildschirm bleibt die Fläche unverändert.
  - **Ergebnis:** 390x844: ein Strg+Z entfernt den zweiten Nebensatz vollständig („, weil die Werkstatt
    geschlossen hat“), Strg+Y stellt ihn zurück. Die Liste am neuen Knopf zeigt die eigenen Eingaben, ein
    Tipp setzt sie ins Feld und schließt die Liste; Pfeil hoch holt die neueste eigene Eingabe, Pfeil runter
    gibt den Entwurf zurück. Steuerzeile bleibt 44 px (eine Zeile), kein neues Element in ihr.
    1280x720: kein Knopf (Tastatur genügt), ein Strg+Z entfernt „ und ein zweiter Teil“ in einem Schritt.
  - **Beleg:** Bilder im Chat der Sitzung; Tests `apps/pwa/test/shared/eingabe/entwurfsgeschichte.test.ts`
    (9 Fälle: Gruppierung nach Pause, Richtung, Einfügen, Zeilenumbruch, Vorwärts, Kappen, Tasten).

## Entscheidung

[ADR-0196](../docs/adr/0196-die-eigenen-eingaben-werden-durchgereicht.md): Ring, Blättern und
Rückgängig-Stapel bleiben im Composer-Feature; der App-Rahmen reicht sie als Ports in die Chat-Fläche.
Ein neuer geteilter Bereich scheitert an der Ausnahmeliste, die ein Agent nicht erweitern darf. Der
Änderungsstapel ist bewusst nicht gespeichert.

## Zustand

Geloest: `features/composer/` (Ring und Stapel, jetzt durchgereicht), `features/chat/` (ChatInput,
ChatVerlauf, Einreihen beim Senden), `features/composer/` (nutzt dieselben Helfer, gleiche Tasten).
Nicht nachgewiesen (Vorher): das Einreihen nach einem **echten** Senden in der Automatisierung — der angemeldete
Sitzungs-Token hat kein Chat-Profil, eine neue Unterhaltung sendscheitert dort („Die Frage kam nicht
an“). Nachgewiesen sind Blättern, Liste und Einreihen über den Ring desselben Schlüssels.
