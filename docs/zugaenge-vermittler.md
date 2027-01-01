# Zugangs-Vermittler: einrichten, nutzen, entfernen

**Art:** how-to

Der Vermittler hält Passwörter und Schlüssel unter einem eigenen Konto. Agenten
benutzen sie, ohne sie zu bekommen. Entscheidung und Grenzen:
[ADR-0139](adr/0139-zugangsvermittler.md).

Voraussetzungen: Linux mit systemd, `/usr/bin/node` ab 22.18 (gehört root),
`setfacl` (Paket `acl`), für SSH `ssh`, für sudo-Regeln `sudo`, für die
Eingabe-Origin `openssl`.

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

Einen neuen API-Zugang legt die Person im Chat an, ohne Editor:
[Zugang im Chat anlegen](#zugang-im-chat-anlegen-epic-p124). Der Editor bleibt
für alles, was das Formular nicht kann.

```bash
sudo av-zugang-edit secrets    # NAME=wert, eine Zeile je Wert
sudo av-zugang-edit rules      # wofür ein Wert benutzt werden darf
sudo av-zugang-edit hosts      # geprüfte SSH-Rechner (known_hosts)
sudo av-zugang-edit netz       # Soll-Datei des Netz-Cockpits (EPIC-P110, unten)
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

## Soll-Datei des Netz-Cockpits (EPIC-P110)

Die Soll-Datei des Netz-Cockpits (`netz.sollDatei`, [netz-cockpit](netz-cockpit.md)) sagt, was im Netz
sein soll — Hosts, Dienste mit ihren Units und Ports, Backups, Datenorte. Sie nennt private Pfade, gehört
also nicht ins Repo; der Hub liest sie beim Start. Sie liegt wie die Werte unter root:

```bash
sudo av-zugang-edit netz        # ändert /etc/ancientvoid-broker/netz-soll.yaml
```

- Die Datei gehört root, das Konto des Hubs darf sie lesen (Zugriffsliste auf genau dieser Datei und dem
  Durchgang durch den Ordner), sonst niemand. `install.sh` legt sie an, wenn sie fehlt — aus der
  eigenen Kopie des Kontos (`~/.config/ancientvoid/netz-soll.yaml`), sonst als leeres gültiges Gerüst —
  und überschreibt nie eine vorhandene.
- Der Editor ändert eine Kopie, die nur root und das Konto des Hubs lesen. Erst die Prüfung des Hubs
  (`scripts/netz-soll-pruefen.ts`, als das Konto des Hubs ausgeführt — der Vertrag `NetzDatenorte` lebt im
  Hub-Code, der Vermittler nutzt nur die Node-Standardbibliothek) nimmt die Fassung an; eine ungültige
  kommt nie an ihren Platz, und die geltende bleibt. Der Hub liest die neue Fassung beim nächsten Start.
- Wo die Prüfung liegt, steht in `netz-pruefer`: `install.sh --checkout <Ordner, aus dem der Hub läuft>`
  schreibt ihn; ohne Angabe der Arbeitsordner der Hub-Unit, wenn das ein Checkout mit dem Skript ist.
  Steht dort nichts, verweigert `av-zugang-edit netz` vor dem Editor.
- Grenze: Läuft der Hub unter deinem Konto, können Agenten unter diesem Konto die Datei lesen — das
  ist dieselbe Grenze wie bei deinem `sudo`-Passwort (oben „Folgen und Grenzen“ in ADR-0139). Die
  Zugriffsliste trennt andere Konten, nicht Prozesse desselben Kontos.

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

## Schlüssel aus Sessions und Commits heraushalten

Die eigenen Werte entfernt der Vermittler immer. Für Schlüssel, die er **nicht**
kennt (etwa aus einer Unit oder `.env` auf einem anderen Rechner), gibt es ein
Netz aus Mustern. Es erkennt übliche Schreibweisen (`…_KEY=`, `…_TOKEN:`,
`Bearer …`, private Schlüssel), nicht alles.

| Wo | Was geschieht |
|---|---|
| `av-zugang ssh` | Treffer in der Ausgabe werden `‹geheim›`. git, rsync und Binärdaten bleiben unverändert. |
| Claude Code | Der Hook unten maskiert auch lokale Befehle und gelesene Dateien und verhindert, dass `‹geheim›` in eine Datei zurückgeschrieben wird. |
| `git commit` | `.githooks/pre-commit` prüft mit `gitleaks`, wenn es installiert ist. Gilt für jedes Modell. |

Denselben Commit-Schutz für **alle Repos** eines Kontos richtet Git ab 2.54 ein,
ohne vorhandene Hooks zu ersetzen:

```bash
git config --global hook.geheimnisse.command 'gitleaks git --staged --redact --no-banner --log-level error'
git config --global --add hook.geheimnisse.event pre-commit
```

Fehlalarm: `git -c hook.geheimnisse.enabled=false commit …`.

**Lokale Modelle** dürfen Schlüssel lesen. Der Hub setzt für ihre Sessions
`AV_GEHEIMNISSE=sichtbar`; als lokal gelten die Modelle `av-evo/…` und
`ollama/…`. Von Hand geht dasselbe,
auch um eine Datei per `ssh … cat` unverändert zu kopieren. Wechselst du eine
laufende Session von lokal zu einem Cloud-Modell, geht ihr bisheriger Verlauf
samt gelesener Schlüssel mit — dafür eine neue Session beginnen.

Hook in `~/.claude/settings.json`:

```json
"hooks": {
  "PreToolUse":  [{ "matcher": "Write|Edit", "hooks": [{ "type": "command", "command": "av-zugang maske-hook" }] }],
  "PostToolUse": [{ "matcher": "*", "hooks": [{ "type": "command", "command": "av-zugang maske-hook" }] }]
}
```

Dauerhaft gehört ein Schlüssel nicht in eine Unit, sondern in eine Datei mit
`chmod 600` (`EnvironmentFile=`) oder in den Vermittler.

## Weitere Rechner und Zugangsarten

Der Vermittler gilt je Rechner: Er schützt die Sessions, die **dort** laufen, mit
eigenen Werten und Regeln. Für jeden weiteren Rechner mit Agenten dort selbst
[Einrichten](#einrichten), danach je nach Bedarf:

| Freizuschalten | Befehl auf dem Rechner | Aufbau der Regel |
|---|---|---|
| Wert (Schlüssel, Passwort) | `sudo av-zugang-edit secrets` | `NAME=wert` |
| API-Zugang | `sudo av-zugang-edit rules` | [API-Schlüssel](#api-schlüssel) |
| SSH zu einem anderen Rechner | Schlüssel und `known_hosts` ablegen, dann `rules` | [SSH](#ssh) |
| Datenbank | `sudo av-zugang-edit rules` | [Datenbank](#datenbank-postgresql) |
| einzelne `sudo`-Befehle | `sudo av-zugang-edit rules` | [sudo](#sudo) |
| Soll-Datei des Netz-Cockpits | `sudo av-zugang-edit netz` | [Soll-Datei](#soll-datei-des-netz-cockpits-epic-p110) |
| Zugang im Chat anlegen | `install.sh … --entry … --hub …` | [Zugang im Chat](#zugang-im-chat-anlegen-epic-p124) |

Danach prüfen: `av-zugang list` und `av-zugang check`. Agenten erfahren beim
Start der Session, was eingerichtet ist; Werte bekommen sie nie.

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

## Zugang im Chat anlegen (EPIC-P124)

Ein neuer API-Zugang beginnt im Chat: Eine Session meldet „Zugang fehlt“, und
dort steht eine Karte mit Ziel, Pfaden und Kopfzeile. Ein Tipp öffnet das
Formular der Eingabe-Origin. Du prüfst das Ziel, fügst den Schlüssel ein und
bestätigst. Der Vermittler legt Wert und Regel neu an, die Probe sagt, ob es
geht. Kein Terminal, kein Editor. Entscheidung und Grenzen:
[ADR-0166](adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md).

Ohne Freischaltung kann das Formular einen fehlenden Wert einer bestehenden
Regel hinterlegen und eine API-Regel neu anlegen, sonst nichts.

**Admin-Stufe** ([ADR-0170](adr/0170-admin-stufe-der-eintragsform.md)): Mit dem
Passwort deines Kontos auf dem Rechner legst du dort 15 Minuten lang auch SSH-,
Datenbank- und sudo-Regeln an, änderst oder löschst Gerät-Regeln und ersetzt
Werte. Neu laden beendet die Freischaltung. Eine sudo-Regel gilt erst nach
`sudo /usr/local/lib/ancientvoid-broker/install/apply.sh` am Rechner.
`rules.json` und `secrets.env` ändert weiter nur der Editor.
„Die Passwortprüfung antwortet nicht“ heißt: Der Socket fehlt, `systemctl status
ancientvoid-unlock.socket`. Nach einem Update legt `install.sh` ihn an.

**Zugang einrichten** öffnet die Hilfe auch direkt aus einer angehaltenen
Nachricht, einem Hinweis im Chat oder den offenen Hinweisen unter „Zugänge“.
Der Entwurf bleibt beim Öffnen ungesendet. Entferne den Wert vor dem Senden.
Beim API-Hinweis ohne Ziel übernimmt das Geräteformular nur den vorgeschlagenen
Namen. Prüfe Ziel und Pfade selbst. Für SSH, PostgreSQL und sudo erhältst du
anpassbare Beispiele für den lokalen Editor. Private Schlüssel bleiben in einer
eigenen geschützten Datei. Die Beispiele enthalten keine Zugangswerte.

### Einmalig einrichten

Zuerst die root-Kopie auf den Stand bringen, den du geprüft hast, dann einrichten.
Als **eine** Zeile, damit die Passwortabfrage keine folgenden Zeilen verschluckt:

```bash
/usr/bin/sudo git -C /root/ancientvoid-src fetch && /usr/bin/sudo git -C /root/ancientvoid-src checkout <stand> && /usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user "$(id -un)" --entry hub.example.org:8443 --hub https://hub.example.org
```

Fehlt `/root/ancientvoid-src`, legt [Einrichten](#einrichten) sie an. Ob es geklappt
hat, zeigt `systemctl is-active ancientvoid-enrollment.service` (`active`).

- `--entry <host:port>`: die Eingabe-Origin — ein Name, den die Geräte
  auflösen (bei Tailscale etwa `rechner.name.ts.net`), und ein Port ab 1024.
  Derselbe Name wie der Hub mit anderem Port genügt: das ist eine andere Origin.
- `--hub <https-origin>`: die Adresse, unter der die PWA im Browser läuft,
  ohne Pfad.

Der Befehl erzeugt eine Geräte-CA, das Zertifikat der Eingabe-Origin und ein
Geräte-Zertifikat. Er legt `mobile/` an, schreibt `entry.conf` und startet
`ancientvoid-enrollment.service`. Was schon da ist, bleibt: kein zweiter Lauf
überschreibt CA, Zertifikate oder Geräte-Passwort.

Unter `/etc/ancientvoid-broker/entry/` liegen `ca.pem`, `ca.crt` (dasselbe für
Android), `device.p12` und
`device.pass`; das Passwort steht auch in der Ausgabe. Nur root liest sie.

### Zwei Netze (etwa Tailscale und NetBird)

Erreichen die Geräte den Rechner auf zwei Wegen, nennen `--entry` und `--hub` je
zwei Werte, mit Komma getrennt und paarweise: das erste Formular gehört zur ersten
App-Adresse. CA und Geräte-Zertifikat bleiben, nur das Server-Zertifikat ist neu.

```bash
/usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user "$(id -un)" \
  --entry rechner.name.ts.net:8444,rechner.nb.example.org:8444 \
  --hub https://rechner.name.ts.net,https://rechner.nb.example.org:7443
```

Die App gleicht die vollständige App-Adresse einschließlich Port ab. Öffnest du
AncientVoid über NetBird, erscheint das NetBird-Formular direkt im Dialog.
Passt keine Adresse, zeigt die App die eingerichteten Adressen an. Wähle
„Im Browser öffnen“ nur, wenn die Zertifikatauswahl im Dialog ausbleibt.

Der Port muss
auch im zweiten Netz offen sein (bei NetBird eine Policy für TCP 8444). Ist auf dem Rechner eine Firewall
aktiv, etwa `ufw`: `sudo ufw allow in on wt0 to any port 8444 proto tcp`.

### Zertifikat aufs Handy

Am Handy, einmalig:

1. `ca.crt` als **CA-Zertifikat** installieren. Am Pixel: Einstellungen →
   Sicherheit & Datenschutz → Weitere Sicherheitseinstellungen → Verschlüsselung &
   Anmeldedaten → Ein Zertifikat installieren → CA-Zertifikat. Im Auswahlfenster
   über ☰ zu „Downloads“ wechseln. Eine `.pem`-Datei bietet Android dort nicht an.
2. `device.p12` an derselben Stelle als „VPN- und App-Nutzerzertifikat“
   installieren, mit dem Passwort aus `device.pass`.

Mit Tailscale gibt `--an <gerät>` die drei Dateien direkt weiter: Sie liegen
dann unter „Downloads“ in der Tailscale-App des Geräts. Den Namen zeigt
`tailscale status`. Ohne Tailscale die Dateien auf anderem Weg kopieren, etwa
per USB.

Scheitert nur das Verschicken („Dateien nicht an … geschickt“), ist die Einrichtung
fertig. Gerät aufwecken, dann nachholen; die Adresse zeigt `tailscale status`:

```bash
/usr/bin/sudo tailscale file cp /etc/ancientvoid-broker/entry/ca.crt /etc/ancientvoid-broker/entry/device.p12 /etc/ancientvoid-broker/entry/device.pass 100.64.0.1:
```

Nicht jeder Browser bietet Geräte-Zertifikate an: Android Chrome, Edge,
Samsung Internet und Firefox ab 138, iPhone und iPad nur Safari (Stand
Dezember 2026). Der Browser fragt beim ersten Öffnen nach dem Zertifikat.

Prüfen, ohne `sudo`: `verify.sh` meldet „Eingabe-Origin antwortet“, und
`av-zugang list` nennt die Origin. Steht dort „antwortet nicht“, läuft der
Dienst nicht: `systemctl status ancientvoid-enrollment.service`.

Die PWA liest die Eingabe-Origin vom Hub; ein Neubau ist dafür nicht nötig.

### Gerät verloren

```bash
/usr/bin/sudo /root/ancientvoid-src/apps/broker/install/install.sh --user "$(id -un)" \
  --entry hub.example.org:8443 --hub https://hub.example.org --reset-device
```

Das macht eine neue Geräte-CA. Alle alten Geräte-Zertifikate gelten nicht
mehr; auf den Geräten `ca.crt` und `device.p12` neu installieren.

### Widerrufen und was weiter gilt

- Am einfachsten in der Admin-Stufe: „Regel löschen“ entfernt Regel und Wert.
- Einen Wert widerrufen: als Administrator die Datei `mobile/<Name>` entfernen.
  Ein Wert in `secrets.env` hat Vorrang.
- Eine Regel entfernen, die vom Gerät angelegt wurde: `mobile/rule-<Name>.json`
  löschen und, wenn der Name nicht weiter gelten soll, auch `mobile/<Name>` —
  sonst aktiviert die Wiederverwendung desselben Namens den Zugang erneut.
- Ohne eingerichtete Eingabe-Origin bleibt der Weg über `av-zugang-edit`.
- Die Eingabe-Origin nimmt nur gegenseitig authentisiertes TLS (TLS 1.3) und
  Formulare ihrer eigenen Origin. Der Hub hat keinen Schreibzugriff auf den
  Vermittler. Die PWA muss vertrauenswürdig sein: Eine veränderte Seite könnte
  das Formular nachahmen.
