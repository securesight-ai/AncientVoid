---
id: P0057
title: Bild und PDF im Chat fuehren in die Coding-Ansicht, die To-do-Zeile rutscht weg
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0057: Bild und PDF im Chat fuehren in die Coding-Ansicht, die To-do-Zeile rutscht weg

**Suspected cause:** Der Chat hat keine eigene Darstellung für Bilder und Dateien. Links führen auf die Datei-Route der klassischen Ansicht; am Handy steht dort
bei einem PDF „Dieser Browser zeigt PDFs nicht inline an“. Die To-do-Zeile steht am Ende des Gesprächs und rollt mit jeder Antwort weg.

## Attempts

- V1 2026-12-29
  - **Context:** echte Unterhaltung mit zwei PDF-Fassungen (FreeHand). Dazu gefunden: Ein Link auf einen Namen mit Leerzeichen blieb Quelltext, auch der Hub
    erkannte die Datei nicht als genannt und sicherte sie nicht; die zweite Fassung überschrieb `vorschau/seite-1.jpg`, die ältere Antwort hätte nach dem
    Neuladen das neue Bild gezeigt
  - **Change:** Bild im Chat vergrößern, Download-Knopf im Bild, Dateikarte, Link speichert; Dateien je Antwort über die dauerhafte Kopie; Linkziele mit
    Leerzeichen; To-do-Zeile an der Eingabe, solange etwas offen ist
  - **Why:** Laien sollen den Chat nicht verlassen müssen
  - **Hypothesis:** Es fehlt nur die Darstellung, die Dateien liegen dem Hub schon vor
  - **Expected (before the test):** Browser-Test mobil und Desktop: Adresse bleibt nach jedem Tipp gleich, vier Downloads tragen den richtigen Namen, Zurück
    schließt nur das Bild; die angedockte Zeile ist höchstens 64 px hoch und bleibt sichtbar, wenn das Gespräch ganz oben steht
  - **Result:** erfüllt, mobil und Desktop. Zuerst wechselte der Link im Text trotzdem die Ansicht: Die zentrale Link-Regel lief auch dann, wenn der Link
    den Klick schon erledigt hatte. Sie achtet jetzt darauf. Neun Browser-Tests, die schon vorher rot waren, sind wieder grün: Der Stand-in `opencode`
    wiederholte den Text des Hubs statt der Frage. Auf einem echten Handy noch nicht nachgesehen
  - **Decision:** adopted
  - **Evidence:** `e2e/specs/chat-dateien.spec.ts`, `e2e/specs/chat-todo.spec.ts`, `apps/pwa/test/features/chat/files.test.ts`
