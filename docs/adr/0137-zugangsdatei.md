# ADR-0137 — Eine Zugangsdatei, die der Hub liest und nie zeigt

Status: angenommen (Nutzerauftrag 01.12.2026) · Bezug: EPIC-P97 (T97.1), ADR-0136, K5/K7, PRD §8.

## Kontext

Zugänge stehen verstreut in Dateien, oder ein Mensch tippt sie in den Chat. Die
Schwärzung aus ADR-0136 erkennt nur, was nach Form oder Wortlaut auffällt, und
vergisst Gelerntes beim Neustart. Gewünscht ist ein fester Ort zum Eintragen.

## Entscheidung

- Die Datei ist `$XDG_CONFIG_HOME/ancientvoid/secrets.env` (ohne die Variable
  `~/.config/…`), änderbar mit `secretsFile` in `hub.config.json`.
- Der Hub legt sie an, wenn sie fehlt (Datei `0600`, neues Verzeichnis `0700`),
  und überschreibt oder ändert sie danach nie.
- Format `NAME=wert` je Zeile, Kommentare mit `#`, optional `export` und
  Anführungszeichen um den ganzen Wert. Mehrzeilige Werte gibt es nicht;
  SSH-Schlüssel bleiben eigene Dateien.
- Der Hub liest die Datei beim Start, vor der Wiederherstellung der Sessions,
  und danach binnen einer Sekunde nach jeder Änderung. Jeder Wert — auch das
  Passwort in einer Zugangs-URL — geht an `SecretGuard.protect`: ab acht Zeichen
  überall, auch in JSON- und URL-Schreibweise, mit vier bis sieben Zeichen als
  ganzes Wort. Kürzere werden gemeldet.
- Ein entfernter Wert bleibt bis zum Neustart geschützt; eine unlesbare Datei
  hebt keinen Schutz auf.
- `GET /api/access` nennt Pfad, Namen, Lesezeitpunkt und Probleme (Code, Zeile,
  Name, Rechte), nie Werte oder Zeileninhalte.

## Verworfen

- Verschlüsselte Ablage: Hub und Agenten teilen sich das Konto, der Schlüssel
  läge daneben.
- Alle Werte in die Umgebung jeder Session: ein `printenv` trüge sie zum
  Anbieter.
- Dateiüberwachung über Ereignisse: Editoren ersetzen Dateien; ein `stat` je
  Sekunde ist billig und zuverlässig.

## Folgen und Grenzen

- **Die Datei ist keine Sperre.** Agenten unter demselben Betriebssystem-Konto
  können sie lesen; die API sagt das mit `agentsCanRead`. Die Trennung liefert
  erst der Vermittler (EPIC-P97, Stufe 2).
- Alles in der Datei gilt als Geheimnis. Harmlose Werte (Adressen, Benutzernamen)
  gehören nicht hinein, sonst verschwinden sie überall.
- Für Ablagen außerhalb des Hubs gelten die Grenzen aus ADR-0136.
- K7: Der Zustand entsteht beim Start vollständig aus der Datei.
