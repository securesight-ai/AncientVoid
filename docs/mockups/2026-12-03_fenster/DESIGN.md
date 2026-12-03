# Fenster überall — ablegen, wechseln, nebeneinander

Entwurfs-Satz `2026-12-03_fenster` (EPIC-P99). Ziel: jeder Bereich lässt sich als Fenster ablegen; am Handy,
Tablet und PC springt man mit einer Geste zwischen offenen Fenstern — so selbstverständlich wie zwischen Apps.

Screens: `wechsler` (A Karten und Griff, B Fensterleiste), `ablegen` (Taste ⧉ und wo sie sitzt),
`geteilt` (Tablet: zwei nebeneinander). Am besten „Nebeneinander“ in Handy- und Tablet-Breite ansehen.

## Entscheidungen

- Rahmen: Navigation Variante A (Fünf Bereiche), Session-Kopf Variante A (Drei Zeilen) — Satz `2026-12-03_navigation`.
- Wechsler: **Variante A ohne Griff** (2026-12-03) — die untere Leiste selbst ist die Wischfläche:
  seitlich wischen wechselt, hochwischen zeigt alle Fenster. Umgesetzt in `apps/pwa/src/features/windows/PhoneWindows.tsx`.
- Session-Kopf am Handy: ⧉ steht im ⋮-Menü (die Zeile gehört Titel, Zustand, Pause und Stop); Seitenköpfe tragen ⧉ und Fensterzahl.
- Karten zeigen eine Momentaufnahme der Ansicht (geklonter Baum, ohne IDs, Medien als leere Flächen).

## Offene Fragen und Annahmen

- Annahme: am Handy höchstens 6 lebende Fenster; ältere werden eingefroren (Vorschau bleibt).
- Annahme: offene Fenster werden wie der Arbeitsbereich gespeichert und überleben Neuladen.
- Offen: „Als eigene App installieren“ (eigener Eintrag in der Android-Übersicht) hängt am Gerätetest — Chrome
  auf Android und mehrere installierte Web-Apps derselben Adresse sind nicht sicher belegt.
- Offen: kleines schwebendes Mini-Fenster („Blase“) für eine wartende Session am Handy — eigener Schritt, falls gewünscht.
