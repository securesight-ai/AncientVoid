# Eigene Figur für AncientVoid

**Art:** how-to

Unter **Einstellungen → Companions** kannst du Nyx ersetzen. Der Browser speichert
deine Galerie auf diesem Gerät. Exportiere eine ZIP als Sicherung oder zum Umzug.

## Mit einem Bild anfangen

1. Lade die Vorlage herunter. Die Datei enthält ein Beispiel für jeden Zustand.
2. Zeichne eine Figur auf einer transparenten Fläche von 64 × 64 Pixeln. Lass
   am Rand etwas Platz. Halte die Füße in jedem Bild auf gleicher Höhe.
3. Wähle in jeder Zeile dein PNG. Ein einzelnes Bild bleibt stehen. Alternativ
   wählst du alle Einzelbilder des Zustands in Reihenfolge oder einen Streifen
   mit den Bildern nebeneinander. Nummeriere Dateien mit 01, 02, 03 und so weiter.
4. Gib der Figur einen Namen mit höchstens 40 Zeichen. Prüfe alle sieben
   Vorschauen. Bei 100 ms pro Bild zeigt die Animation zehn Bilder pro Sekunde.
   Erlaubt sind ganze Zahlen von 50 bis 2000 ms. Bei reduzierter Bewegung
   und im Offline-Zustand zählt besonders das erste Bild.
5. Wähle **ZIP exportieren** und dann **Speichern und aktivieren**.
   **Zurück zu Nyx** behält die Figur in der Galerie.

Als Zeichenauftrag eignet sich etwa „Kleine blaue Eule, frontale Pixelgrafik,
transparenter Hintergrund, 64 × 64 Pixel. Sie blinzelt einmal. Gleicher
Bildausschnitt, unveränderte Füße und Flügel in allen sieben Bildern.“

## Eine ZIP selbst bauen

Entpacke die Vorlage. Behalte in `companion.json` die Version 1 und die
Reihenfolge der Einträge in `states` bei. Ändere `name` und je Zustand `ms`.
Der durchgehende Streifen `atlas.png` ist 2112 × 64 Pixel groß und hat keine Abstände.

| state | frames | Bildnummern ab 1 | Breite des Teilstreifens |
|---|---:|---|---:|
| idle | 7 | 1–7 | 448 px |
| listening | 5 | 8–12 | 320 px |
| approval_pending | 4 | 13–16 | 256 px |
| executing | 6 | 17–22 | 384 px |
| success | 3 | 23–25 | 192 px |
| error | 4 | 26–29 | 256 px |
| offline | 4 | 30–33 | 256 px |

Kopiere das erste Bild als `preview.png` in 64 × 64 Pixeln. Packe genau die
drei Dateien direkt ins ZIP, ohne Ordner oder versteckte Dateien. ZIP und
jedes PNG dürfen jeweils höchstens 1 MiB groß sein, das JSON höchstens 4096 Byte.
Lade die Datei in den Einstellungen hoch und prüfe die Vorschau vor dem Aktivieren.

Falls der Import scheitert, kontrolliere die Pixelmaße und packe die Dateien
mit normaler ZIP-Kompression neu. Bei vollem Browserspeicher sichere die
vorhandenen Figuren und entferne nicht mehr benötigte Einträge.
