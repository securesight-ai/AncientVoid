# Zugangs-Vermittler: einrichten, nutzen, entfernen

**Art:** how-to

Der Vermittler hält Passwörter und Schlüssel unter einem eigenen Konto. Agenten
benutzen sie, ohne sie zu bekommen. Entscheidung und Grenzen:
[ADR-0138](adr/0138-zugangsvermittler.md).

Voraussetzungen: Linux mit systemd, `/usr/bin/node` ab 22.18 (gehört root),
`setfacl` (Paket `acl`), für SSH `ssh`.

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
sudoedit /etc/ancientvoid-broker/secrets.env   # NAME=wert, eine Zeile je Wert
sudoedit /etc/ancientvoid-broker/rules.json    # wofür ein Wert benutzt werden darf
av-zugang list                                 # Namen, Regeln, Probleme
```

Änderungen gelten nach wenigen Sekunden.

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
