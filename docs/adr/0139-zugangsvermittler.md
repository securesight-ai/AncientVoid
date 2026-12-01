# ADR-0139 — Ein Vermittler unter eigenem Konto hält die Zugänge

Status: angenommen (Nutzerauftrag 01.12.2026) · Bezug: EPIC-P97 (Stufe 2), ADR-0137, PRD §8.

## Kontext

Die Zugangsdatei aus ADR-0137 ist keine Sperre: Hub und Agenten laufen unter
demselben Konto. Eine Sperre braucht eine Grenze, die das Betriebssystem
durchsetzt.

## Entscheidung

### Konto, Dateien, Programme

- Der Dienst `ancientvoid-broker.service` läuft als Systemkonto `av-broker` ohne
  Anmeldung, mit den Sandbox-Schaltern der Unit (`LimitCORE=0`,
  `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`).
- Werte (`secrets.env`), Regeln (`rules.json`), SSH-Schlüssel (`keys/`) und
  `known_hosts` liegen in `/etc/ancientvoid-broker` (`root:av-broker`, `0750`
  bzw. `0640`). Eingetragen wird mit `av-zugang-edit`; der Dienst liest nur.
- Programme liegen in `/usr/local/lib/ancientvoid-broker`, gehören root und
  nutzen allein die Node-Standardbibliothek (`check:arch`:
  `broker-stands-alone`). Gestartet wird `/usr/bin/node`, nie ein Node aus dem
  Home-Verzeichnis.
- Installiert wird aus einer Kopie, die nur root ändern kann; sonst bricht
  `install.sh` ab. Ein Agent könnte sonst ändern, was als root läuft.

### Wer fragen darf

- Der Steuer-Socket `/run/ancientvoid-broker/control.sock` ist über eine
  Zugriffsliste genau für das beim Installieren genannte Konto erreichbar.
- Lauschende Ports binden nur `127.0.0.1`. Der Dienst liest die Kennung des
  Gegenübers aus `/proc/net/tcp` und trennt jedes andere Konto, auch wenn sie
  nicht zu bestimmen ist.
- Protokoll: eine JSON-Zeile Anfrage, eine JSON-Zeile Antwort. Keine Anfrage
  liefert einen Wert; `list` nennt Pfade, Namen, Regeln und Probleme.

### Regeln

- Ein Wert wirkt nur durch eine Regel, die Art und Ziel festschreibt. Ein
  Aufrufer kann weder Ziel noch Befehl mit Rechten wählen.
- Eine Regel mit unbekanntem Feld, fremdem Pfad oder gefährlichem Befehl fällt
  mit benanntem Grund weg; sie wird nie großzügiger ausgelegt.
- Änderungen an beiden Dateien gelten ohne Neustart.

### API-Schlüssel

- Je Regel ein Port auf `127.0.0.1`. Ziel, Kopfzeile und erlaubte Pfade stehen in
  der Regel; der Aufrufer wählt Methode, Pfad darunter und Inhalt.
- Eigene Zugangs-Kopfzeilen des Aufrufers werden verworfen. Aus der Antwort
  verschwindet der Wert, `Set-Cookie` entfällt; gepackte Antworten und
  Umleitungen zu anderen Zielen werden abgelehnt.
- Anfragen mit `Origin` oder `Sec-Fetch-Site` und mit fremdem `Host` werden
  abgelehnt: auch eine Webseite im Browser erreicht Loopback-Ports.

### SSH

- Der Vermittler startet `/usr/bin/ssh` ohne Konfigurationsdatei, mit strenger
  Host-Prüfung gegen die eigene `known_hosts`, ohne Agent und Weiterleitungen.
  Der Befehl steht hinter `--` und Ziel; er läuft nur auf der Gegenseite.
- Passwort oder Passphrase gelangen über `SSH_ASKPASS` in diesen einen Prozess.
- `av-zugang ssh` nimmt die Befehlszeile von `ssh` an (für `git`, `rsync`) und
  verwirft alle Optionen.

### Datenbank

- Je Regel ein Port auf `127.0.0.1` für PostgreSQL. Der Vermittler ersetzt Nutzer
  und Datenbank durch die der Regel, meldet sich selbst an und reicht danach
  Bytes durch. Der Aufrufer wird nie nach einem Passwort gefragt.
- SCRAM-SHA-256 ohne Kanalbindung; die Server-Signatur wird geprüft, bevor die
  Anmeldung gilt. Passwort im Klartext oder als MD5 nur bei geprüftem TLS oder
  auf diesem Rechner. Bytes, die mit der TLS-Zusage kommen, brechen ab.
- Probelauf (01.12.2026, `postgres:17-alpine`): Anmeldung mit TLS und ohne,
  `COPY`, große Antworten, falsches Zertifikat und Passwort abgelehnt.

### sudo

- Kein Passwort beim Vermittler. `apply.sh` (root) schreibt aus den Regeln je
  eine Zeile mit festem Befehl nach `/etc/sudoers.d`, geprüft mit `visudo`,
  standardmäßig `NOEXEC`.
- Abgelehnt werden Programme, die Root-Rechte weiterreichen, und alles, was
  außer root jemand ändern kann.
- **Abweichung vom Epic:** Eine Freigabe am Handy für andere Befehle ist nicht
  gebaut. Freigaben laufen über den Hub unter dem Agenten-Konto; ein Agent
  könnte sie selbst erteilen. Dafür braucht es einen Weg, der den Vermittler
  ohne dieses Konto erreicht (T97.11). Bis dahin führt der Mensch solche
  Befehle selbst aus.

### Hub und Umzug

- Der Hub erkennt den Vermittler an Ordner oder Socket und fragt alle fünf
  Sekunden `list`. Pfade in Hinweisen und Ansicht zeigen dann auf ihn; für
  `sudo` nennt der Hinweis die Regeldatei statt eines Passworts.
- Antwortet er nicht, zeigt die Ansicht das; nichts gilt dann als geschützt.
- Werte des Vermittlers kennt der Hub nicht und schwärzt sie deshalb nicht
  selbst; sie erreichen Sessions gar nicht erst. Getipptes hält ADR-0137 an.
- `import.sh` kopiert, überschreibt und löscht nichts. `av-zugang umzug` nennt
  einen Eintrag erst „belegt“, wenn jede Regel, die ihn benutzt, `check` besteht.

## Verworfen

- `sudoedit` zum Eintragen: Die Arbeitskopie gehört dem aufrufenden Konto, und
  der Editor läuft mit dessen Einstellungen (etwa dauerhafte Änderungshistorie).
- Das `sudo`-Passwort beim Vermittler: Wer es nutzen kann, ist root; jede
  Regelprüfung darum wäre wirkungslos.
- `psql` durch den Vermittler starten: Meta-Befehle führen Programme aus.
- Einen SSH-Agenten durchreichen: Der Aufrufer wählte damit Ziel und Optionen
  selbst und könnte den Schlüssel an jedem Rechner verwenden.
- Verschlüsselung unter demselben Konto: der Schlüssel läge daneben.
- Eine Weboberfläche zum Eintragen: jeder Agent unter dem Konto erreicht sie.
- Fremde Passwort-Manager als Dienst: Sie geben Werte an den Aufrufer heraus;
  hier soll der Aufrufer sie nie erhalten.
- Python oder Go: Node ist da, wird mit dem Repository geprüft und braucht
  keinen Bauschritt.

## Folgen und Grenzen

- Die Sitzung des Menschen (Shell-Einstellungen, Terminal, Tastatur) gehört
  demselben Konto wie die Agenten. Ein gezielt bösartiges Programm könnte dort
  mitlesen, etwa das `sudo`-Passwort. Der Vermittler schützt vor Lesen der
  Ablage, nicht vor einem übernommenen Arbeitsplatz.
- **Root-Rechte heben alles auf.** Wer in der Gruppe `docker` ist, ist root;
  der Vermittler meldet das (`docker_group`), beheben muss es ein Mensch.
- Ein Konto, das mit Passwort alles als root darf, ist nur so geschützt wie
  dieses Passwort.
- Der Agent nutzt die Zugänge weiterhin: Was eine Regel erlaubt, kann er damit
  tun. Der Vermittler verhindert, dass er den Wert bekommt oder ihn anderswohin
  trägt, nicht dass er die erlaubte Tür benutzt.
- Fällt der Dienst aus, scheitern die Zugänge sichtbar; es gibt keinen Rückfall
  auf direktes Lesen.
- Nur Linux mit systemd.
- K7: Der Zustand entsteht beim Start vollständig aus den Dateien.
- Beleg: `apps/broker/test/`, `scripts/test-broker-container.sh` (Installation,
  Trennung, Rückbau im Wegwerf-Container).
