# Sessionkopf

## Regeln

1. **Ein Zeichen für den Zustand.** Der Ring ersetzt Statuspunkt, Nebenlauf-Marke, Balken, Prozentzahl und die Knöpfe Pause und Weiter.
2. **Ein Satz statt Kennzahlen.** Unter dem Titel steht, was gerade geschieht, und der wievielte Punkt es ist.
3. **Zahlen melden sich selbst.** Der Kontext erscheint erst ab 70 % in der Zeile, das Kontingent erst, wenn es knapp wird.
4. **Nichts verschiebt sich beim Überfahren.** Von den Fensterknöpfen bleibt nur „Schließen“, und nur in einer Kachel am PC.
5. **Bernstein heißt: Du bist dran.** Sonst nie. Erlauben und Ablehnen stehen direkt in der Zeile.

## Wohin die heutigen Teile gehen

| Heute | Neu |
|---|---|
| Freigabe nötig, Background Task, H, Balken, 83 %, Pause | Ring |
| Titel, „Ursprung“, laufende Aufgabe | Titel und Satz |
| Chat, Änderungen, Git, Suche, Befehle, Mehr | Ansichten rechts, am Handy ein Knopf |
| Stop, Umbenennen, Anheften, Archivieren, Löschen | aufgeklappt |
| Aufgabenliste, Nebenläufe, Hintergrundarbeit | aufgeklappt |
| Kontext, Kontingent, Modell, Rechner, Projekt, Arbeitsordner | aufgeklappt |
| erzeugte und verarbeitete Tokens, Ausgabelimit | Bericht |
| „269 neu“ | Sprungknopf unten im Gespräch |
| Kachelnummer, Griff | entfällt; die ganze Zeile lässt sich ziehen |
| Eigenes Fenster | aufgeklappt |

## Annahmen

- Die Zeiten, Zahlen und Namen sind Beispiele.
- Schrift ist Inter wie in der App, eingebettet als Datei des Satzes.

## Dateien

Die Screens teilen sich `kopf.css`, `kopf.js` und `inter.css` in diesem Ordner. Umgesetzt ist die Zeile in
`apps/pwa/src/features/session/presentation/HeadBar.tsx`.
