# ADR-0170: Admin-Stufe der Eintragsform

- Status: angenommen 27.12.2026 (auf ausdrücklichen Nutzerauftrag)
- Datum: 27.12.2026
- Betrifft: `apps/broker/src/entry-form.ts`, `apps/broker/src/enrollment.ts`, `apps/broker/src/config.ts`

## Entscheidung

Die Eintragsform des Entry-Origins bekommt eine Admin-Stufe. Wer einmal das
Passwort des Hub-Kontos eingibt, schaltet für 15 Minuten die volle Form frei:
SSH-, Datenbank- und sudo-Regeln anlegen, Gerät-Regeln ändern und löschen,
Schlüssel überschreiben. Das Passwort wird nur geprüft — über `sudo -S -k`,
wie `sudo` selbst — und nie gespeichert, geloggt oder zurückgegeben. Die
Freischaltung läuft über ein HttpOnly-Cookie; fünf falsche Versuche sperren
eine Minute.

## Warum

Die Form konnte nur HTTP-Zugänge anlegen. SSH-, Datenbank- und sudo-Regeln
gingen nur per Hand in `mobile/` — genau die unpraktische Terminal-Arbeit,
die der Nutzer ablehnt. Die Form läuft im eigenen Origin des Brokers, also
gibt es keinen Unterschied zum Terminal: dieselbe Maschine, dieselben
Dateien, nur mit Form statt Shell.

## Grenzen

- Nur Gerät-Regeln unter `mobile/` sind erreichbar. `rules.json` und
  `secrets.env` bleiben geschlossen; die Admin-Stufe überschreibt nur Werte
  unter `mobile/`.
- sudo-Regeln wirken erst nach dem nächsten `apply.sh` — die Form schreibt
  nur die Regeldatei, sie führt nichts aus.
- Die Validierung ist dieselbe wie für `rules.json` (`sshRule`,
  `postgresRule`, `sudoRule`); ein sudo-Befehl, der eine Root-Shell
  freigibt, wird abgelehnt.
- Die Freischaltung ist eine Sitzung, kein Konto: kein Passwortwechsel,
  keine Rollen, kein Audit-Log über die Freischaltung hinaus (nur
  Anlegen/Ändern/Löschen/Überschreiben werden im Journal vermerkt, ohne
  Werte).
