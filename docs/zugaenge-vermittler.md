# Zugangs-Vermittler: einrichten, nutzen, entfernen

**Art:** how-to

Der Vermittler hält Passwörter und Schlüssel unter einem eigenen Konto. Agenten
benutzen sie, ohne sie zu bekommen. Entscheidung und Grenzen:
[ADR-0139](adr/0139-zugangsvermittler.md).

Voraussetzungen: Linux mit systemd, `/usr/bin/node` ab 22.18 (gehört root),
`setfacl` (Paket `acl`), für SSH `ssh`, für sudo-Regeln `sudo`.

## Einrichten

Die Programme laufen mit eigenen Rechten und werden als root installiert.
Installiere deshalb aus einer eigenen Kopie, die nur root ändern kann — nie aus
einem Ordner, in dem Agenten arbeiten. `<stand>` ist der Commit, den du geprüft
hast.

```bash
/usr/bin/sudo git clone --no-checkout https://github.com/securesight-ai/AncientVoid.git /root/ancientvoid-src
/usr/bin/sudo git -C /root/ancientvoid-src checkout <stand>
/usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user "$(id -un)"
/usr/local/lib/ancientvoid-broker/install/verify.sh
```

Führe die Zeilen in einem Terminal aus, das du selbst geöffnet hast.
`verify.sh` läuft ohne `sudo` und muss ohne `FAIL` enden. `WARN` nennt, was den
Schutz aufhebt (Gruppe `docker`, `sudo`).

Aktualisieren: `git -C /root/ancientvoid-src fetch`, neuen Stand auschecken,
`install.sh` erneut ausführen. Werte und Regeln bleiben.

## Eintragen

```bash
sudo av-zugang-edit secrets    # NAME=wert, eine Zeile je Wert
sudo av-zugang-edit rules      # wofür ein Wert benutzt werden darf
sudo av-zugang-edit hosts      # geprüfte SSH-Rechner (known_hosts)
av-zugang list                 # Namen, Regeln, Probleme
```

**Nicht `sudoedit` benutzen:** Es legt dem Editor eine Kopie hin, die dein Konto
lesen kann, und startet ihn mit deinen Einstellungen (Änderungshistorie,
Erweiterungen). `av-zugang-edit` öffnet die Datei als root mit `nano`, `vim`
oder `nvim` ohne Einstellungen. Tippe in einem normalen Terminalfenster oder auf
einer Textkonsole, nicht in tmux: Dessen Bildschirm kann dein Konto auslesen.
Schreib beim Eintragen die vollen Pfade
(`/usr/bin/sudo /usr/local/bin/av-zugang-edit …`): Liegt in deinem `PATH` ein
für dein Konto beschreibbarer Ordner vor `/usr/bin`, könnte dort ein falsches
`sudo` das Passwort abfangen.

Änderungen gelten nach wenigen Sekunden. Namen in `rules.json` bestehen aus
`a–z`, `0–9` und `-`.

## API-Schlüssel

Eine Regel öffnet einen lokalen Port. Das Programm nutzt dessen Adresse statt
der echten; der Vermittler hängt den Schlüssel an.

```json
"http": {
  "beispiel": {
    "port": 17391,
    "upstream": "https://api.example.org",
    "secret": "BEISPIEL_KEY",
    "header": "authorization",
    "value": "Bearer {secret}",
    "paths": ["/v1"]
  }
}
```

`header` und `value` sind frei (etwa `"header": "x-api-key", "value": "{secret}"`).
`upstream` ist nur Schema, Host und Port; ohne TLS nur auf diesem Rechner. Ohne
`paths` sind alle Pfade erlaubt.

```bash
av-zugang url beispiel      # http://127.0.0.1:17391
# Programme: Basisadresse darauf stellen, als Schlüssel einen beliebigen Platzhalter angeben.
curl "$(av-zugang url beispiel)/v1/models"
```

Ein Ziel, das den Schlüssel umkodiert oder in Stücken zurückgibt, erkennt die
Entfernung nicht. Abgewiesen werden andere Konten, Anfragen aus Webseiten, fremde Ziele,
Umleitungen zu anderen Rechnern und gepackte Antworten. Der Wert wird aus der
Antwort entfernt. WebSockets gehen nicht.

## SSH

Schlüssel gehören nach `/etc/ancientvoid-broker/keys/`, der geprüfte Schlüssel
des Rechners nach `known_hosts`:

```bash
sudo install -m 0640 -o root -g av-broker <schlüsseldatei> /etc/ancientvoid-broker/keys/kiste
ssh-keygen -F kiste.example.org | grep -v '^#' | sudo tee -a /etc/ancientvoid-broker/known_hosts
```

Die zweite Zeile übernimmt einen Rechner, den du schon kennst. Einen neuen
prüfst du zuerst selbst.

```json
"ssh": {
  "kiste": { "host": "kiste.example.org", "user": "pflege", "key": "keys/kiste" },
  "alt":   { "host": "alt.example.org", "user": "pflege", "port": 2222, "secret": "ALT_PW" }
}
```

`secret` ist das Passwort oder, zusammen mit `key`, dessen Passphrase.

```bash
av-zugang ssh kiste uptime
av-zugang ssh kiste sh < skript.sh
GIT_SSH_COMMAND="av-zugang ssh" git fetch          # Ziel muss zu genau einer Regel passen
rsync -a -e "av-zugang ssh" ordner/ kiste:ziel/
```

SSH-Optionen werden verworfen. Es gibt keine Weiterleitungen, kein `scp` und
keine interaktive Anmeldung; dafür nimmst du dein eigenes `ssh`.

## Datenbank (PostgreSQL)

```json
"postgres": {
  "lager": {
    "port": 17392,
    "host": "db.example.org",
    "dbPort": 5432,
    "user": "lager_lesen",
    "database": "lager",
    "secret": "LAGER_PW",
    "tls": "verify"
  }
}
```

```bash
psql "$(av-zugang url lager)"                      # ohne Passwort
DATABASE_URL="$(av-zugang url lager)" npm run dev   # genauso für Anwendungen
```

| `tls` | Bedeutung |
|---|---|
| `verify` (Standard) | verschlüsselt, Zertifikat geprüft; eigene Zertifizierungsstelle mit `"ca": "meine-ca.pem"` (Datei im Konfigurationsordner) |
| `require` | verschlüsselt, ungeprüft; Anmeldung nur mit SCRAM |
| `off` | unverschlüsselt, etwa für eine Datenbank auf diesem Rechner; fremde Rechner nur mit SCRAM |

Nutzer und Datenbank stehen in der Regel fest. Lege dafür einen Datenbanknutzer
mit genau den Rechten an, die ein Agent haben soll: Was dieser Nutzer darf, darf
der Agent. Keine Replikation, andere Datenbanksysteme gibt es noch nicht.

## sudo

Statt eines Passworts: eine Liste fester Befehle, die ohne Passwort laufen.

```json
"sudo": {
  "dienst-neu": ["/usr/bin/systemctl", "restart", "beispiel.service"],
  "dienst-stand": ["/usr/bin/systemctl", "status", "--no-pager", "beispiel.service"],
  "sicherung": { "command": ["/usr/local/sbin/sicherung"], "allowExec": true }
}
```

```bash
sudo av-zugang-edit rules                             # setzt die Regeln gleich in Kraft
sudo -n /usr/bin/systemctl restart beispiel.service   # so nutzt es der Agent
```

- Genau diese Wörter, keine Platzhalter, keine zusätzlichen Argumente.
- Das Programm und jede genannte Datei darf nur root ändern können. Dateien in
  Argumenten stehen mit absolutem Pfad.
- Shells, Interpreter, Editoren, Dateiwerkzeuge, `docker` und Ähnliches sind
  ausgeschlossen: sie gäben volle Root-Rechte.
- Ohne `allowExec` kann der Befehl keine weiteren Programme starten. Ein eigenes
  Skript braucht `"allowExec": true`; prüfe dann, was es mit Eingaben tut.
- Alles andere läuft nicht ohne dein Passwort. Eine Freigabe am Handy gibt es
  nicht (EPIC-P97 T97.11).

## Prüfen und umziehen

```bash
av-zugang check                 # jede Regel gegen ihr Ziel
sudo /usr/local/lib/ancientvoid-broker/install/import.sh      # Einträge der alten Datei übernehmen
av-zugang umzug                 # Checkliste: was ist belegt?
av-zugang umzug ~/projekt/.env  # dieselbe Frage für andere alte Dateien
```

- `check` meldet bei API-Regeln den Status des `check`-Pfads (`"check": "/v1/models"`
  in der Regel; ohne ihn `--`), meldet sich bei Datenbanken an und führt per SSH
  `true` aus.
- `import.sh` übernimmt nur Namen, die der Vermittler noch nicht hat, nennt
  Abweichungen und ändert die alte Datei nicht. Andere Quelle: `--from <datei>`.
- Reihenfolge je Zugang: eintragen → Regel schreiben → `check` ist `OK` →
  Programm auf den Vermittler umstellen → erst dann die alte Stelle entfernen.
- Nichts wird von selbst gelöscht. Ein Programm, das seine `.env` selbst liest,
  braucht sie weiter, bis du es umgestellt hast.
- Ein umgezogenes Passwort war lesbar. Ändere es bei Gelegenheit am Ziel.

## Entfernen

```bash
/usr/bin/sudo /root/ancientvoid-src/apps/broker/install/uninstall.sh          # Werte bleiben
/usr/bin/sudo /root/ancientvoid-src/apps/broker/install/uninstall.sh --purge  # alles, samt Konto
```

## Wenn etwas nicht geht

- `av-zugang list` meldet „nicht erreichbar“:
  `systemctl status ancientvoid-broker.service` und
  `journalctl -u ancientvoid-broker.service`. Der Aufruf geht nur unter dem beim
  Installieren genannten Konto.
- `Problem:`-Zeilen nennen Regel oder Zeilennummer, nie einen Wert.

## Optionale Eingabe im Chat (P97)

Das Formular läuft auf einem getrennten HTTPS-Host. Es zeigt nur fehlende
Namen bereits geprüfter Regeln. Es erstellt keine Ziele oder sudo-Regeln.
Ein vorhandener Schlüssel wird nie überschrieben. Nach dem Speichern übernimmt
der Vermittler den Eintrag beim nächsten Prüfzyklus. Im Chat die Arbeit gezielt
fortsetzen. Keine automatische Wiederholung von Befehlen.

Einmalig durch die Administration aus der geprüften Root-Kopie einrichten.
Die normale Installation aktualisiert die Unit, aktiviert sie aber nicht.

1. Separaten Hostnamen im privaten Netz mit eigenem TLS-Zertifikat und Port
   über 1023 bereitstellen. Unter `/etc/ancientvoid-broker` liegen `entry.key`,
   `entry.pem` (inklusive Kette) und `devices-ca.pem` (eigene CA nur für
   berechtigte Geräte), root:av-broker, 0640. Dem Handy ein Client-Zertifikat
   dieser CA provisionieren. Der CA-Schlüssel bleibt offline.
2. In `entry.conf` im selben Ordner zwei Zeilen setzen, etwa
   `AV_ENTRY_ORIGIN=https://eingabe.example.org:8443` und
   `AV_HUB_ORIGIN=https://hub.example.org`. Keine Pfade oder abschließenden
   Schrägstriche. Den Dienst direkt auf der privaten Adresse betreiben.
3. Als Administrator `install -d -o av-broker -g av-broker -m 0700 /etc/ancientvoid-broker/mobile`
   und nach Aktualisierung des Vermittlers
   `systemctl enable --now ancientvoid-enrollment.service` ausführen.
4. Die PWA mit `VITE_AV_ENTRY_ORIGIN` gleich der Eingabe-Origin bauen. Im
   lokalen Chat „Zugang sicher hinterlegen“ aufklappen. Nur das eingebettete
   Formular verwenden. Bei abgewiesenem Zertifikat die Gerätefreigabe prüfen.
5. Zum Widerruf eines Wertes die entsprechende Datei in `mobile/` als
   Administrator entfernen. Ein Wert in `secrets.env` hat Vorrang. Beim
   Entfernen der Regel auch die mobile Datei entfernen, sonst würde die
   Wiederverwendung desselben Namens den Zugang erneut aktivieren.
   Bei Geräteverlust den Eingabedienst stoppen und die Geräte-CA wechseln.

Der Hub erhält keinen Schreibzugriff auf den Vermittler. Die Eingabe ist eine
Erweiterung der in ADR-0139 verworfenen Weboberfläche mit eigener
Geräteauthentifizierung. Der Dienst akzeptiert nur gegenseitig authentisiertes
TLS und Formulare seiner eigenen Origin. Die PWA muss vertrauenswürdig sein,
da eine manipulierte Seite das Formular nachahmen könnte.
