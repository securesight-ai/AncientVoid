# Stufe 2 — Aufbau

Ziel: je Screen die Sektionen und den Platz der Primäraktion aus dem **Job** ableiten.

| Seitenart | Gerüst (Beispiel) |
|---|---|
| Landing | Kopf mit Versprechen → Beleg → Ablauf → Preis/Einstieg → Abschluss mit Primäraktion |
| Dashboard | Kennzahlenzeile → Hauptliste → Detail-Rand → Filter |
| Formular-Ablauf | Fortschritt → ein Schritt → Hilfe → Weiter/Zurück |
| Detailseite | Titel + Status → Inhalt → Aktionen → Verlauf |
| Liste + Detail | Suche/Filter → Liste → Detail (am Handy: eigene Seite) |

Regeln:
1. Die **Primäraktion** hat genau einen Platz je Breite; am Handy im Daumenbereich, nie hinter einem Scroll-Ende
   versteckt.
2. Schreibe die Sektionen in Reihenfolge nach `screens[].anatomy` und `primaryAction` in den Plan.
3. Sage, **womit die Seite endet** (letzte Sektion) und was am Handy wegfällt oder zusammenklappt.
4. Mehrere Screens: lege `flow[]` an (Auslöser → Ziel) und setze `interactive: true`, wenn der Nutzer
   durchklicken soll.
