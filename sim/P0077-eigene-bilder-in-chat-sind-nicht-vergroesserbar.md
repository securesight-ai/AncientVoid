---
id: P0077
title: Eigene Bilder in /chat sind nicht vergrößern und nicht zu speichern
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0197]
skills: []
superseded_by:
---

# P0077: Eigene Bilder in /chat sind nicht zu vergrößern und nicht zu speichern

**Gemeldet (Kai, 30.12.2026):** „Die Bilder die ich in /chat reinpaste kann ich nicht vergrößern, oder
auch downbloaden wenn ich draufklicke.“

**Vermutung (vor der Messung):** Die Großansicht fehlt nicht der Fläche — sie wird für eigene Anhänge
nicht benutzt. Bilder in **Antworten** öffnen bereits eine Großansicht mit Speichern (`ChatSurface.tsx:297`,
`ports.renderLightbox`). Eigene Anhänge gehen stattdessen über die Route der klassischen Ansicht.

## Versuche

- V1 2026-12-30 – Ist-Zustand am ausgelieferten Stand (c39d94230, 390x844, agent-browser)
  - **Aenderung:** nichts, beobachtet: Bild eingefügt, Vorschau angeklickt; Anhang-Chip angeklickt;
    `#/anhang/<id>` und `#/sessions/<id>/anhang/<id>` direkt aufgerufen.
  - **Erwartung (vor dem Test):** ein Tipp zeigt das Bild groß oder lädt es herunter.
  - **Ergebnis:** die Einfüge-Vorschau ist ein nacktes `<img>` — kein Klickpunkt. Der Chip einer
    gesendeten Frage ist ein `<a href="#/sessions/<id>/anhang/<id>">`; der Klick **ändert nur die URL**,
    die Chat-Fläche bleibt unverändert stehen (`main.tsx:148` entscheidet nach `route.view`, die
    Chat-Ansicht gewinnt über jede Anhang-Route). Auch `#/anhang/<id>` zeigt in der Chat-Fläche nichts.
    Hochladen mit dem agentischen Token: 403 auf `POST /api/attachments` (Geräte-Token können es).
- V2 2026-12-30 – Builderzweig mit eigener Unterhaltung als Chat (Vite 5202, echter Hub)
  - **Aenderung:** Bild-Anhänge der Frage und die Einfüge-Vorschau hängen an dieselbe Großansicht,
    die Antworten schon nutzt (`image.show` + `ports.renderLightbox`, ohne Routenwechsel).
  - **Erwartung (vor dem Test):** ein Tipp auf Vorschau oder Chip öffnet ein Bild **in der
    Unterhaltung**, mit Speichern-Knopf, die URL bleibt gleich.
  - **Ergebnis:** 390x844: Chip → Großansicht, ein `<img>` und ein `<a download>` im Licht,
    `location.hash` unverändert `#/chat/66307a3d-…`. Einfüge-Vorschau → Knopf
    (`aria-label „… vergrößern“`) → Großansicht mit `<a download dateiname="eingefuegt.png">`.
    Nachweisbilder im Chat der Sitzung.

- V3 2026-12-30 – Gegenprüfung (Abschluss-Review) und eine scharfe Kante
  - **Aenderung:** nichts am Verhalten; die Durchreicher `onShow` (Baustein), `attachmentShow`
    (Verlauf) und `onShowImage` (Eingabe) von optional auf Pflicht.
  - **Erwartung (vor dem Test):** ohne Pflicht faellt ein spaeterer Umbau stumm in die alte, kaputte
    Route zurueck — Typprufung und Waechter merken nichts.
  - **Ergebnis:** mit Pflicht meldet die Typprufung den fehlenden Durchreicher sofort
    (`ChatSurface.tsx:252 TS2322`, absichtlich entfernt und zurueckgenommen). Verhalten unveraendert:
   Buildersicht 5203, echte Unterhaltung mit 20 Bild-Anhaengen — 20 Knopfe, 2 Dokument-Links bleiben
    Links, Groessansicht mit Bild und `<a download dateiname="image.png">`, URL unveraendert.
  - **Nebenbefund (offen, bewusst):** Nicht-Bild-Anhaenge springen weiter in die klassische Ansicht —
    in der Chat-Flaeche ein Weg ins Leere. Eigene Entscheidung noetig.

## Entscheidung

[ADR-0197](../docs/adr/0197-anhaenge-einer-frage-oeffnen-in-der-chat-flaeche.md): Anhänge, die jemand
selbst in den Chat gelegt hat, öffnen sich in der Chat-Fläche — die Routen der klassischen Ansicht sind
in der Chat-Ansicht Sackgassen.

## Zustand

Geloest: `features/chat/presentation/AttachmentChip.tsx` (Bild = Knopf auf die Großansicht, Dokument
unverändert), `ChatThread.tsx`/`ChatSurface.tsx` (derselbe `image.show`-Weg), `ChatComposer.tsx`
(Einfüge-Vorschau als Knopf), Styles in `68-chat.css`. Nicht nachgewiesen: der echte Upload in der
Automatisierung (agentischer Token: 403) — für die Einfüge-Vorschau war `POST /api/attachments`
eingesetzt; die Bild- und Speicherwege sind gegen echte Anhänge einer echten Unterhaltung geprüft.
