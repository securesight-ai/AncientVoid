# Netz-Cockpit und Traumzyklus

**Art:** how-to

**Stand:** 2026-12-28 (EPIC-P110 T110.18). Entscheidungen: [ADR-0154](adr/0154-netz-zustand-schwellen-soll-ist-ruhe.md) (Schwellen, Soll/Ist), [ADR-0173](adr/0173-abzug-der-hosts-eine-sonde-feste-reihen-kein-eingang.md) (Sonde), [ADR-0175](adr/0175-traumzyklus-freigaben-je-lauf-allowlist-ab-werk-aus.md) (Traumzyklus). Alle Schalter: [referenz-config.md](referenz-config.md), Abschnitt `netz`.

Die Seite `#/netz` zeigt je Host Ampel, Platten, Dienste, Backups und Datenorte. Der Host, auf dem der Hub läuft, erscheint ohne Einrichtung. Weitere Hosts nimmst du auf zwei Wegen auf.

## Host aufnehmen

**Mit eigenem Hub:** Als Fleet-Peer eintragen wie für die übrige Fleet. Der Hub liest dessen Abzug über `GET /api/netz/abzug` (`netz.mergePeers`, ab Werk an). Bedingung: Der Peer läuft auf einem Stand mit Netz-Cockpit.

**Ohne Hub (nur SSH):**

1. `scripts/netz-probe.sh` als `~/ancientvoid-netz.sh` auf den Host kopieren.
2. Einen eigenen Schlüssel nur für die Sonde erzeugen und in `authorized_keys` des Hosts fest an sie binden:
   `command="NETZ_MODUS=abzug /bin/sh ~/ancientvoid-netz.sh",restrict ssh-ed25519 …`
3. In der Hub-Konfiguration unter `netz.sshHosts` eintragen: `id`, `target` (`user@host`), `identityFile`, auf Wunsch `label` und `intervalSec`.
4. Hub neu starten. Solange der Abzug scheitert, steht der Host mit der Meldung in der Liste.

Root braucht die Sonde nicht. Was ohne root nicht lesbar ist (SMART, Firewall, Journal), steht als Meldung da, nicht als 0.

## Soll pflegen

Die Soll-Datei sagt, was im Netz sein soll: Hosts, Dienste mit ihrer Unit, ihrem Port oder ihrem Container, Backups mit Takt, Datenorte mit ihrer Sicherung. Weil sie private Pfade nennt, liegt sie nicht im Repo, sondern wie die Werte des Vermittlers unter root: `/etc/ancientvoid-broker/netz-soll.yaml`, gehört root, das Konto des Hubs liest sie allein (Zugriffsliste). Der Hub kennt sie über `netz.sollDatei` und liest sie beim Start.

```bash
sudo av-zugang-edit netz                 # Editor; die Prüfung des Hubs entscheidet, ob die Fassung gilt
sudo av-zugang-edit netz <Datei>         # eine fertige Fassung übernehmen, ohne Editor
```

Der Editor ändert eine Kopie; erst wenn die Prüfung gegen den Vertrag `NetzDatenorte` (`node scripts/netz-soll-pruefen.ts <Datei>`, als Konto des Hubs) zustimmt, nimmt die Fassung den Platz — eine ungültige kommt nie an den Hub. Danach den Hub neu starten.

Gepflegt wird der Inhalt im Vault (SSOT-Beilage); die Datei entsteht daraus und wird übernommen:

```bash
npm run netz:soll -- --ssot <Vault>/20_systems/network/SSOT-Netz.md --out ~/.config/ancientvoid/netz-soll.yaml
sudo av-zugang-edit netz ~/.config/ancientvoid/netz-soll.yaml
npm run netz:soll -- --ssot <Vault>/20_systems/network/SSOT-Netz.md --check   # Exit 1 = die Fassung im Repo ist veraltet
```

Die Fassung im Repo (`apps/hub/src/features/netz/infrastructure/datenorte.yaml`) bleibt der Same für einen Hub ohne eigene Datei. Details zur Datei und ihrer Grenze: [zugaenge-vermittler.md](zugaenge-vermittler.md#soll-datei-des-netz-cockpits-epic-p110).

Damit ein Backup einen letzten Erfolg zeigt, braucht der Host eine der beiden Quellen:

- **Stempel:** in `~/.config/ancientvoid/netz-stempel` je Zeile `<Backup-Kennung im Soll> <Pfad der Stempel-Datei>`.
- **Restic:** unter `netz.restic[]` je Backup ein festes Kommando ohne Shell, das `restic snapshots --json` liefert. Das Repo-Passwort bleibt in einem Skript oder einer Vermittler-Regel, nie in der Hub-Konfiguration.

Wo die nächtlichen Reihen suchen, überschreibt `~/.config/ancientvoid/netz-orte` mit Zeilen `suche=…`, `log=…`, `modelle=…`. Ab Werk prüft die Lesegeschwindigkeit nur die Ablagen von Hugging Face und Ollama; liegen Modelle anderswo, gehört der Ordner unter `modelle=`.

## Meldungen

Push kommt nur bei kritischen Befunden, je Befund einmal. Erst wenn er behoben war, meldet er sich wieder. Alles andere steht auf der Seite.

## Traumzyklus und Freigaben

Einmal am Tag ab `netz.traum.stunde` (ab Werk 4 Uhr) prüft der Hub. Für Befunde mit ausführbarem Fix legt er Freigaben an (höchstens zehn je Lauf, 24 Stunden gültig):

| Fix | Freigabe |
|---|---|
| Langsam gewordene Datei neu schreiben (`ssd-refresh.sh`) | normal |
| Ausgefallene Benutzer-Unit aus dem Soll des Hosts neu starten | normal |
| Alte Sicherungskopie oder leeres Archiv löschen | mit Passkey |

Freigeben unter `#/freigaben`: Die Karte nennt Befehl, Rückweg und Risiko. Bei Ablehnung oder Ablauf fragt der Lauf frühestens sieben Tage nach der Anfrage erneut. Fehlgeschlagene Jobs außerhalb des Solls bleiben im Bericht. Fixes laufen nur auf dem Host des Hubs; Befunde anderer Hosts stehen im Bericht.

- `netz.traum.autofix: true` erlaubt zusätzlich ohne Rückfrage: Journal auf 1 GB kürzen und zwei Tage unberührte Arbeitsordner `agent-*` und `*-wt` direkt unter `/tmp` löschen. Ab Werk aus.
- `netz.traum.berichtOrdner` schreibt je Lauf `<Datum>.md` in diesen Ordner. Der Hub committet nicht.
- Befunde und Protokoll: `GET /api/netz/traum` und `GET /api/netz/traeume` (nur Menschen).

Eine Datei von Hand neu schreiben: `scripts/dream/ssd-refresh.sh <datei>`. Das Skript verweigert bei offener Datei, hartem Verweis oder zu wenig Platz und ersetzt das Original erst nach einem Byte-Vergleich.

## Nächte beobachten

Unter „Automationen“ liegt „Netz: Nachtlauf beobachten“, ab Werk pausiert — einmal aktivieren. Sie läuft täglich um 7 Uhr und schlägt fehl, wenn der Traumlauf fehlt, die nächtliche Reihe des Hosts alt ist oder ein Fix gescheitert ist. Die Gründe und die Zahl guter Nächte in Folge stehen in `netz-beobachtung.jsonl` im Datenordner des Hubs. Ob ein Fund ein Fehlalarm war, beurteilst du im Reiter „Träume“. Nach drei guten Nächten kannst du sie löschen; sie kommt nicht wieder.

## Rückbau

1. Nur die nächtlichen Läufe aus: `netz.traum.enabled: false`.
2. Alles aus: `netz.enabled: false`, Hub neu starten.
3. Auf Hosts ohne Hub: die Zeile in `authorized_keys`, `~/ancientvoid-netz.sh` und `~/.config/ancientvoid/netz-*` entfernen.

Die Verläufe liegen in den `netz_*`-Tabellen der Hub-Datenbank und stören abgeschaltet nicht.
