# 0197: Anhänge einer Frage öffnen sich in der Chat-Fläche

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0077](../../sim/P0077-eigene-bilder-in-chat-sind-nicht-vergroesserbar.md)

## Context

Eigene Bilder in /chat waren nicht zu vergrößern und nicht zu speichern. Die Bilder **von Antworten**
nutzen schon eine Großansicht mit Speichern (`ports.renderLightbox`, vom App-Rahmen aus dem
Attachments-Feature gereicht). Eigene Anhänge dagegen zeigten einen Sprung auf
`#/sessions/<id>/anhang/<id>` — in der Chat-Ansicht eine Sackgasse: die App entscheidet die Ansicht nach
der Route, die Chat-Fläche bleibt stehen, es erscheint weder ein Bild noch ein Speichern-Knopf.

## Decision

1. **Was jemand selbst in den Chat gelegt hat, öffnet sich im Chat.** Bild-Anhänge der eigenen Frage und
   die Vorschau in der Eingabekarte hängen an dieselbe Großansicht wie Antworten: `image.show` aus
   `use-chat-image`, gerendert über den vorhandenen Lightbox-Port inklusive Speichern. Kein Routenwechsel,
   die Unterhaltung bleibt, wo sie ist.
2. **Dokumente bleiben vorläufig ein Sprung** in die klassische Ansicht. Dieselbe Sackgasse, aber der
   Auftrag waren Bilder; eine Datei-Ansicht in der Chat-Fläche ist eine eigene Entscheidung.
3. **Ohne Bild bleibt die Kennzeichnung.** Lädt die Vorschau nicht (kein Netz, kein Bild, Fehler), bleibt
   der Chip als Text bestehen — nichts verschwindet.

## Verworfen

- **Anhang-Route auch in der Chat-Fläche bedienen:** die Chat-Fläche würde ihre eigene Fläche verlassen,
  um ein Bild zu zeigen, das sie selbst schon geladen hat.
- **Neue Bildkomponente für den Chat:** die vorhandene (`ChatZoomImage` + Lightbox-Port) tut es; eine
  zweite wäre ein zweiter Weg zum selben Bild.

## Consequences

- Ein Bild, das in einer Unterhaltung schon geladen ist, braucht keine Route und keinen Deep-Link, um
  angesehen zu werden. Folgt die Datei-Ansicht, nutzt sie denselben Weg.
- Der Deep-Link `#/anhang/<id>` bleibt für geteilte Links und die klassische Ansicht unverändert gültig.
