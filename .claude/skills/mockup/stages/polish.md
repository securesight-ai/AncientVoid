# Stufe 5 — Nachbesserung in Pässen

Ziel: Befunde in fester Reihenfolge abarbeiten, jeder Pass mit Re-Prüfung.

Reihenfolge: **Abstände → Farbe → Icons → Text → Schrift → Layout → Details → Bewegung.**
Pro Pass: nur diese Art Änderung, dann `hubctl mockup verify <id>`; Floor darf nie steigen.

Vor jedem Pass ein **Inventar** sichern (Überschriften, Links, Felder, `data-flow`-Auslöser, Anmerkungen des
Nutzers). Nach dem Pass vergleichen: geht etwas verloren, ist der Pass **fehlgeschlagen** und wird zurückgenommen.

Abbruch: Floor = 0 und keine offenen Anmerkungen. Dann `hi` zeigen (**Checkpoint**) und auf die Entscheidung
in der Seite Entwürfe warten (nur der Mensch hält sie fest).

Optional (Delight): ein Signature-Element pro Screen aus der Richtung — nur mit eigener, abhängigkeitsfreier
Zeichnung; Lizenz jedes fremden Elements vorher lesen.
