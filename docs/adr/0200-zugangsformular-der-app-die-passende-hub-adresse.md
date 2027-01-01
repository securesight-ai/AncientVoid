# 0200: Zugangsformular in der App an die passende Hub-Adresse binden

- **Status:** proposed
- **Date:** 2026-12-31
- **Evidence:** [P0087](../../sim/P0087-chat-oeffnet-das-zugangsformular-extern.md)

## Anlass

Das eigene Fenster aus [ADR-0166](0166-vom-geraet-bestaetigte-regelvorschlaege.md)
verlässt am Handy die App. Bei einer nicht zugeordneten App-Adresse wählte
der Dialog bisher das erste Netz. Der Vermittler unterstützt bereits die
Einbettung durch die jeweils zugehörige App-Adresse.

## Entscheidung

Der Hub liefert in `broker.entry.hubOrigin` auch die erste App-Adresse.
Das Feld bleibt für ältere Hubs optional. Die App wählt das Paar anhand
der vollständigen Origin einschließlich Port. Fehlt bei mehreren Netzen
der Treffer, zeigt sie die bekannten App-Adressen an. Nur eine einzelne
Adresse ohne Zuordnung bleibt für ältere Hubs verwendbar.

Im Dialog öffnet sich die eigene HTTPS-Seite des Vermittlers als Rahmen.
Der Vorschlag bleibt im Fragment. Der Wert geht nur an den Vermittler.
Die Meldung über die Ablage muss von der passenden Origin und vom
geöffneten Rahmen oder Fenster stammen. Die Probe bleibt beim Hub.

## Folgen

Dies ersetzt die Fenstervorgabe von T124.5. Wenn das Gerät die Auswahl
des Zertifikats im Rahmen verhindert, kann die Person weiterhin ausdrücklich
das Fenster öffnen. Geräteprüfung und gegenseitiges TLS bleiben nötig.
