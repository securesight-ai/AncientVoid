# Stufe 5 — Nachbesserung in Pässen

Ziel: Befunde in fester Reihenfolge abarbeiten, jeder Pass mit Re-Prüfung.

Reihenfolge: **Abstände → Farbe → Icons → Text → Schrift → Layout → Details → Bewegung.**
Pro Pass: nur diese Art Änderung, dann `hubctl mockup verify <id>`; Floor darf nie steigen.

Vor jedem Pass die Datei sichern (Kopie), danach `hubctl mockup compare <vorher.html> <nachher.html>` — es
vergleicht Überschriften, Links, Felder, Handler und `data-flow`-Auslöser. Exit 1 = etwas ging verloren: der Pass
ist **fehlgeschlagen** und wird zurückgenommen. Anmerkungen des Nutzers prüfst du selbst gegen die Liste.

Abbruch: Floor = 0 und keine offenen Anmerkungen. Dann `hi` zeigen (**Checkpoint**) und auf die Entscheidung
in der Seite Entwürfe warten (nur der Mensch hält sie fest).

Optional (Delight): ein Signature-Element pro Screen aus der Richtung — nur mit eigener, abhängigkeitsfreier
Zeichnung; Lizenz jedes fremden Elements vorher lesen.
