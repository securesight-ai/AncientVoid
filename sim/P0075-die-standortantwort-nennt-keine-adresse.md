---
id: P0075
title: Die Standortantwort im Chat nennt keinen Ort, an dem man steht – keine Adresse, keine nächste Umgebung
status: solved
area: chat
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0193]
skills: []
superseded_by:
---

# P0075: Die Standortantwort im Chat nennt keinen Ort, an dem man steht

**Gemeldet (Kai, 30.12.2026, Screenshot aus dem /chat):** Frage „wo genau befinde ich mich“ – die Antwort
nannte Stadt, Kreis und Himmelsrichtungen und sagte selbst: „Welche Straße oder welches Haus das genau ist,
sehe ich daraus aber nicht – dafür fehlt mir die Adresse.“ Danach standen drei Weiterfragen-Knöpfe
(„Welche Läden und Cafés sind in meiner Nähe?“ …). Auftrag: „er sollte direkt mit der genauen adresse und
wenn das in nahezu gleicher geschwindigkeit geht sagen was sich in direkter nähe befindet“.

**Vermutung (vor der Messung):** Das Modell verweigert nicht – es bekommt nach ADR-0193 §3 ausschließlich
die Gegend („Altstadt, Münster“) und keinen Befehl für „wo stehe ich“. Ein Nachtrag am Hinweis genügt; die
Frage ist, welche freie Quelle eine Adresse hergibt und was das an Zeit kostet.

## Versuche

- V1 2026-12-30 – freie Dienste an Kais Punkt geprüft (Lippstadt, Marktplatzumfeld)
  - **Aenderung:** nur angefragt: Nominatim rückwärts (`zoom=18`, `addressdetails=1`) und Photon rückwärts.
  - **Erwartung (vor dem Test):** irgendein Dienst gibt Straße und Hausnummer.
  - **Ergebnis:** Nominatim: „Marktplatz/Rathausplatz, Rathausstraße, Lippstadt … 59555“ → Straße,
    Postleitzahl, Ort; Hausnummer nur, wo die Karte eine trägt (auf dem Platz keine). Photon rückwärts
    liefert Straßenzüge und Landschaftsnamen **ohne** Hausnummer → als Adresse unbrauchbar, als Ersatz für
    mindestens die Straße brauchbar. Eigene Nutzerkennung des Hubs (`hub-nearby/1.0`) nötig: ohne sie antwortet
    Nominatim mit einer HTML-Seite statt JSON.
- V2 2026-12-30 – Hinweis ausgebaut, echte Codestelle gegen die echten Dienste gelaufen
  - **Aenderung:** Adresssuche (Nominatim, Ersatz Photon) und benannte Orte im Umkreis von 300 m (Overpass,
    Merkmalssuche) laufen neben der Gegend; beides im Vorrat je Punkt (200 Punkte).
  - **Erwartung (vor dem Test):** „nahezu gleiche Geschwindigkeit“ heißt: die erste Frage bleibt unter der
    Frist von 1,5 s, die folgenden Fragen zahlen nichts.
  - **Ergebnis:** erste Frage 400 ms für alle drei together (vorher: Gegend allein, Frist 1,5 s), zweite
    Frage 0 ms aus dem Vorrat. Hinweis jetzt: „… Lippstadt (auf 10 m genau). In der Karte ist das:
    Rathausstraße, 59555 Lippstadt. Direkte Nachbarschaft, Luftlinie: Sonnenau (20 m), Browns (20 m),
    HR Barber Shop (20 m), Zigarren und Pfeifenhaus Pütt (30 m) …“
- V3 2026-12-30 – eigene Messung korrigiert
  - **Aenderung:** Entfernungen der Nachbarschaft nicht vom gerundeten, sondern vom genauen Punkt berechnet.
  - **Erwartung (vor dem Test):** keine Änderung noteworthy.
  - **Ergebnis:** war ein Fehler: aus dem auf 100 m gerundeten Mittel wurden viermal „40 m“; richtig sind
    20–30 m. Suchen bleibt beim gerundeten Punkt, Rechnen am genauen.

## Entscheidung

Nachtrag in [ADR-0193](../docs/adr/0193-standort-im-chat.md): Der Hinweis enthält Adresse und nächste
benannte Orte; für die Adresse darf der Rückwärts-Dienst den genauen Punkt (Ausnahme zu §5, eng begrenzt).

## Zustand

Geloest: `apps/hub/src/features/nearby/` (Adress-Rückwärtssuche, Nahbarschaft, Hinweis), Tests in
`apps/hub/test/features/nearby/` (Adresszeile, fehlende Adresse, trägeler Kartendienst, Vorrat).
