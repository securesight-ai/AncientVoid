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

## Erkennen und melden (T97.2)

Der Hub sieht sich die Ereignisse einer Session an, bevor er sie schwärzt:

- **Zugang fehlt:** Fehlerausgaben von `sudo`, SSH, Datenbanken und APIs
  (`detectAccessNeeds`) in Werkzeugergebnissen und Fehlern. Ergebnisse lesender
  Werkzeuge bleiben außen vor: Dateiinhalt zitiert solche Meldungen nur.
- **Neues Geheimnis:** Was `SecretGuard` erkennt und nicht in der Datei steht
  (`unstored`). In Nutzernachrichten zählt auch der Wortlaut, in
  Werkzeugausgaben nur selbsterklärende Schlüsselformen.

Je Fund entsteht ein Systemereignis (`access.needed`, `access.secret_seen`) mit
Pfad und Namensvorschlag, dazu eine Benachrichtigung (Warnung, mit Push). Je
Session und Name nur einmal, auch nach einem Neustart (Abgleich mit den
gespeicherten Benachrichtigungen, deren Horizont 14 Tage beträgt). Der Wert und
die auslösende Zeile stehen weder im Ereignis noch in der Meldung.

Die Muster raten nicht: ein unbekanntes Fehlerformat bleibt still und wird als
Testfall in die Tabelle aufgenommen. Anmeldefehler des Modellanbieters selbst
(`provider.error`) meldet weiterhin ADR-0015.

## Anhalten vor dem Senden (T97.3)

Der Hub prüft Startauftrag, Nachricht, Warteschlange, Übergabe, Automation,
Schwarm und Rückfrage-Antworten **vor** der ersten Ablage. Bei einem Fund
antwortet er mit `428 secret_held`, Pfad und Namensvorschlägen; gespeichert und
zugestellt wird nichts. Erst eine zweite Handlung (Kopfzeile
`x-ancientvoid-allow-secrets: 1`, in der PWA „Trotzdem senden“) stellt zu; die
Schwärzung gilt weiter. Die Issue-Bridge kann nicht nachfragen und meldet den
Fund am Ticket.

Angehalten wird nur bei hoher Trefferschärfe (`SecretGuard.holds`): hinterlegte
Werte, Befehle mit Passwort, Schlüsselformen und „Passwort ist X“, wenn X als
Wert erkennbar ist. Fehlalarme werden Testfälle.

Nicht angehalten werden die aus Funden zusammengesetzten Aufträge (Code-, Forge-,
Browser- und Review-Rückmeldungen; sie zitieren Quelltext) und der Inhalt von
Anhängen. Dort greift nur die Schwärzung.

## Überwachung auf neue Zugänge (T97.4)

Beim Start und alle 15 Minuten (`accessWatch`) sucht der Hub im Home-Verzeichnis,
in den Projektwurzeln und in `accessWatch.roots` nach `.env`-artigen Dateien mit
Zugangsvariablen, SSH-Hosts, privaten Schlüsseln und Anmeldedateien bekannter
Werkzeuge. Gespeichert werden Art, Pfad, Name und Rechte; Werte werden weder
gespeichert noch verglichen. Der erste Lauf meldet eine Übersicht, danach jede
Neuerung einmal (ab sechs Fundorten gebündelt) als Benachrichtigung ohne Session.
Ein Lauf an einer Grenze gilt als unvollständig und vergisst nichts.

Ausgelassen werden Abhängigkeits-, Bau-, Cache- und Datenordner (auch `data` und
`worktrees`, damit Session-Kopien nicht als neu gelten), verlinkte Ordner und
alles tiefer als vier Ebenen unter `~/.config`. Was dort liegt, meldet die
Überwachung nicht.

## Nutzen ohne Eintippen (T97.5)

`hubctl secrets run NAME[,VARIABLE=NAME] -- <befehl>` liest die Datei selbst,
setzt nur die genannten Werte in die Umgebung dieses Befehls und ersetzt in
dessen Ausgabe jeden hinterlegten Wert (auch JSON-, URL- und Base64-Form) durch
`***NAME***`. Der erste Auftrag einer Session je Hub-Lauf nennt dem Agenten
Datei, Namen und diesen Aufruf; im Chat und im Journal steht der Hinweis nicht.

Grenze: Der Befehl selbst sieht den Wert. Ein Agent kann ihn umkodiert ausgeben
oder die Datei direkt lesen; verhindert wird nur das versehentliche Wandern.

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
