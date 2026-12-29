# Installation, Update und Rückkehr

**Art:** how-to

Dieses Runbook beschreibt den unterstützten Linux-Pfad für einen neuen Hub
und dessen Aktualisierung. Unterstützt ist Node.js 22.18+, 24 oder 26+ (23 und 25 nicht);
geprüft mit frischem Klon, siehe BUG-0133. Jeder echte Provider braucht zusätzlich
seine eigene CLI und einen gültigen Login auf genau diesem Host.

## Desktop-App (Omarchy/Chromium)

Der Launcher liegt **außerhalb des Repos** auf dem Host (`~/.local/…`) und
wird von Hand angelegt — der Start Baut auf dem systemd-Hub auf:

- `~/.local/bin/ancientvoid-app` — wartet auf `http://127.0.0.1:7373`,
  startet bei Bedarf `systemctl --user start ancientvoid-hub.service`
  (kein eigener Node-Prozess, kein zweiter Hub!) und übergibt die URL an
  `omarchy-launch-webapp` (Chromium-`--app`-Fenster, Standard-Profil mit
  Device-Token).
- `~/.local/share/applications/ancientvoid.desktop` — Name „AncientVoid“,
  Icon `~/.local/share/icons/ancientvoid.png` (aus
  `apps/pwa/public/icons/icon-512.png`).
- Nach einem PWA-Rebuild (`npm -w @ancientvoid/pwa run build`) + Hub-Restart
  das App-Fenster **komplett schließen und neu öffnen** — ein laufendes
  Fenster lädt auch über „Neustart des Fensters“ nicht automatisch neu
  (beobachtet 2026-11-06: null Asset-Anfragen im Hub-Log). Im Zweifel im
  Fenster einmal Strg+R drücken; der Service Worker ist network-first.

## Neuer Hub

```sh
git clone <repo-url> AncientVoid
cd AncientVoid
node --version                  # 22.18+, 24 oder 26+
npm ci
npm -w @ancientvoid/pwa run build
cp apps/hub/hub.config.example.json hub.config.json
chmod 600 hub.config.json
```

Passe `hub.config.json` an: `dataDir` auf einen dauerhaften Pfad setzen,
`projectRoots` auf die erlaubten Projektwurzeln begrenzen und nur installierte
Provider als Adapter registrieren. Provider-Logins und API-Schlüssel bleiben
außerhalb dieser Datei beziehungsweise in geschützten Dateien/Umgebungsvariablen.
Claude erhält standardmäßig Hub-Freigaben; OpenCode für native Freigaben über
ACP mit `preset: "opencode"`. Keine Bypass-Flags wie `--auto` oder
`--dangerously-skip-permissions` konfigurieren.

Für einen lokalen Entwicklungs-Hub:

```sh
scripts/hub.sh start
scripts/hub.sh status
```

### Dauerbetrieb auf dem eigenen Rechner (systemd)

`scripts/hub.sh` ist ein Entwicklungs-Daemon (PIDfile in /tmp) und
überlebt keinen Neustart. Für einen Hub, der beim Boot automatisch
startet, legt ein User-Unit an — gleiche Weise wie
[`fleet-deploy.sh`](../scripts/fleet-deploy.sh) es auf Peers tut:

```ini
# ~/.config/systemd/user/ancientvoid-hub.service  (Pfade anpassen)
[Unit]
Description=AncientVoid
After=network-online.target

[Service]
WorkingDirectory=/pfad/zum/AncientVoid
Environment=ANCIENTVOID_CONFIG=/pfad/zum/AncientVoid/hub.config.json
Environment=PATH=%h/.local/share/mise/shims:%h/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.local/share/mise/shims/node apps/hub/src/main.ts
UMask=0077
# BUG-0037: on-failure ließ den Hub nach sauberem SIGTERM-Exit (status 0)
# down — always startet neu; explizites `systemctl --user stop`
# unterdrückt Restart weiterhin.
Restart=always
RestartSec=3
# BUG-0072: die tmux-Worker liegen im cgroup dieses Dienstes. Der Standard (control-group) tötet sie bei
# jedem Neustart und jedem Absturz und bricht laufende Züge ab. "process" stoppt nur den Hub selbst,
# der neue Hub übernimmt die Worker (ADR-0014).
KillMode=process

[Install]
WantedBy=default.target
```

```sh
systemctl --user daemon-reload
loginctl enable-linger "$USER"   # startet auch ohne Anmeldung beim Boot
systemctl --user enable --now ancientvoid-hub.service
```

Ist die Unit installiert, delegieren `scripts/hub.sh start|stop|status`
nur bei gleicher Checkout-/Config-Identität an `systemctl`. Aus einem
Worktree oder mit anderer `ANCIENTVOID_CONFIG` wird die Steuerung verweigert;
isolierte Test-Hubs ausdrücklich mit `HUB_LOCAL=1` betreiben (BUG-0156).
`logs` liest weiterhin das Journal. Nie zwei Hubs auf einem Port.

### Arbeitsordner unter /var/tmp aufräumen (täglich)

Agenten legen Arbeitsordner als `/var/tmp/av-*` an (Git-Worktrees, Screenshots, Logs). Der Hub
kennt sie nicht, `hubctl worktrees prune` räumt nur `data/worktrees`. Ohne Aufräumen laufen die
Ordner voll (einmal 15 GB). `hubctl worktrees scratch` entfernt nur, was älter als 3 Tage ist,
in dem kein Prozess läuft und das keine eigene Arbeit hat (Worktree: sauber und in `origin/main`
aufgegangen; Ordner: kein eigenes Git-Repo). Probelauf: ohne `--apply`.

```ini
# ~/.config/systemd/user/ancientvoid-scratch-prune.service  (Pfade anpassen)
[Unit]
Description=AncientVoid: alte av-*-Arbeitsordner unter /var/tmp entfernen

[Service]
Type=oneshot
WorkingDirectory=/pfad/zum/AncientVoid
Environment=PATH=%h/.local/share/mise/shims:%h/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.local/share/mise/shims/node apps/hubctl/src/cli.ts worktrees scratch --apply
Nice=10
IOSchedulingClass=idle
```

```ini
# ~/.config/systemd/user/ancientvoid-scratch-prune.timer
[Unit]
Description=AncientVoid: av-*-Arbeitsordner täglich aufräumen

[Timer]
OnCalendar=*-*-* 04:30
RandomizedDelaySec=15min
Persistent=true

[Install]
WantedBy=timers.target
```

```sh
systemctl --user daemon-reload
systemctl --user enable --now ancientvoid-scratch-prune.timer
```

Vor Auslieferung vollständiges Gate und aktiven Session-Stand prüfen;
danach Checkout aktualisieren, PWA neu bauen und den Hub geordnet neu starten.
`/api/health` und `/api/ready` melden unter `deployment` laufenden Hub-SHA,
Checkout-SHA und PWA-Build-SHA. Die Statusseite zeigt dieselbe Zuordnung;
ein Merge oder Service-Neustart allein aktualisiert keinen Browser-Build.
Wiederaufnahme und registrierte externe Arbeit:
[Unterbrochene Sessions](interrupted-sessions.md), ADR-0074.

Für einen dauerhaften Fleet-Peer nutze
[`fleet-deploy.sh`](../scripts/fleet-deploy.sh): der User-Service heißt
`ancientvoid-hub`, braucht aktives `loginctl enable-linger` und bindet an die
Tailnet-IP. Der Heim-Hub bleibt auf Loopback und wird für HTTPS mit
`scripts/setup-tailscale-serve.sh` veröffentlicht; keine Router-Portfreigabe
und kein öffentlicher Bind.

Ein zweiter Zugangsweg über ein privates VPN steht in [`zugang-netbird.md`](zugang-netbird.md):
`fleet-deploy.sh --netz=netbird` nimmt den Rechner mit NetBird-Adresse auf, die zweite Adresse
der PWA steht in `server.accessPaths` (ADR-0150). Nach dem Eintragen den Hub neu starten.
Ein Passkey gehört zu einer Adresse — je Zugangsweg neu registrieren.

Gib ein Gerätetoken aus und speichere es sofort geschützt; der CLI-Befehl zeigt
den Klartext nur einmal:

```sh
umask 077
mkdir -p ~/.config/ancientvoid/device-tokens
DATA_DIR=/path/to/data
node apps/hubctl/src/cli.ts token issue phone --db "$DATA_DIR/hub.db" \
  > ~/.config/ancientvoid/device-tokens/phone.txt
chmod 600 ~/.config/ancientvoid/device-tokens/phone.txt
```

Öffne die Hub-PWA am Gerät und verbinde es mit dem Token. Für einen Fleet-Peer
folge [`fleet.md`](fleet.md): Einmalcode vom Peer erzeugen, im Heim-Hub
einlösen, danach müssen beide Hosts unter `/api/fleet` erreichbar sein.
Prüfe die erste Session vom Zielgerät aus, nicht nur mit einem Loopback-Aufruf.

## Diagnose

Der Hub hat derzeit keinen separaten `doctor`-Befehl. Diese Prüfungen zeigen
den Dienst-, Datenbank- und Adapterzustand:

```sh
# Lokaler Entwicklungsdienst
scripts/hub.sh status

# Fleet-/systemd-Dienst
systemctl --user status ancientvoid-hub
journalctl --user -u ancientvoid-hub --since -15min --no-pager

# Authentifizierte Hub-Prüfungen
ANCIENTVOID_URL=http://127.0.0.1:7373 ANCIENTVOID_TOKEN=<device-token> \
  node apps/hubctl/src/cli.ts health
ANCIENTVOID_URL=http://127.0.0.1:7373 ANCIENTVOID_TOKEN=<device-token> \
  node apps/hubctl/src/cli.ts adapters

# Netz-Zustand der Hosts — dafür gibt es keinen hubctl-Befehl (ADR-0154)
curl -s -H "Authorization: Bearer <device-token>" http://127.0.0.1:7373/api/netz/state
```

`health` muss Datenbank und EventStore als gesund melden. `adapters` muss die
konfigurierten Adapter und deren Fähigkeiten ausgeben. Bei einem Fleet-Peer
zusätzlich `/api/fleet` prüfen; ein unerreichbarer oder inkompatibler Peer ist
kein erfolgreicher Installationsnachweis.

**Netz-Zustand (ADR-0154):** `GET /api/netz/state` liefert je Host Ampel, Platten-
und Swap-Belegung, Backups und Alarme mit „seit wann“ — gerechnet aus den
Messwerten der Sammler, der Hub misst dafür nicht selbst. Ist `fehlendeQuellen`
nicht leer, ist der Bericht unvollständig, nicht beruhigend: Ein Backup ohne
Stempel zeigt `lastOk: null`, nicht „läuft“.

**Dienste je Host (ADR-0173):** `GET /api/netz/dienste` liefert aus dem letzten
Abzug der Sonde (`scripts/netz-probe.sh`) je Host die Units und Container mit
„seit wann“, RAM, CPU-Anteil und Name im Soll. Ein Host ohne Abzug steht mit der
Meldung dabei, warum sie fehlt — `noch kein Abzug`, die Meldung des letzten
scheiternden Abzugs oder `keine Antwort seit …`. Der Zustandsbericht zählt daraus
drei Alarme: `service_failed`, `service_drift` und `raid_degraded`.

**Hosts mit eigenem Hub (ADR-0173 §4):** Jeder Hub liefert seinen eigenen Abzug unter
`GET /api/netz/abzug` — Fleet-Token dürfen genau diesen Netz-Pfad lesen. Der Home-Hub
holt ihn beim Lesen von `/api/netz/state`, `/api/netz/dienste` und
`/api/netz/datenorte` nach, wenn er älter als `netz.peersIntervalSec` ist (Standard
60 s), und bewertet ihn nach seinem eigenen Soll. Die Meldung „Version zu alt“ an
einem Peer heißt: Der Hub dort kennt den Pfad noch nicht oder lässt ihn für
Fleet-Token nicht durch — aktualisieren; danach liest der nächste Abruf. `netz.mergePeers: false`
schaltet das Zusammenführen ab; dann steht der Host mit „noch kein Abzug“ in der
Liste, und `fehlendeQuellen` nennt `peers`.

**Netz-Cockpit in der PWA (ADR-0154):** `#/netz` zeigt je Host die Ampel mit „seit
wann“ und nennt oben die Quellen, die der Bericht nicht lesen konnte. Reiter:
Hardware (Platten je Mount, RAID), Dienste (Filter nach Zustand, Art, Wort), Backups
(Zustand) und Datenorte (Menschenfläche). Der Host-Filter bleibt über Reiter und
Neuladen stehen. Am PC steht die Seite ab Werk nicht in der Leiste: Schnellsuche
nach „Netz“ oder einblenden unter Einstellungen → Sidebar.

**Backups (ADR-0154, ADR-0173):** Den letzten Erfolg eines Backups meldet die
Stempel-Datei auf seinem Host. Steht in `~/.config/ancientvoid/netz-stempel` je
Zeile `<Kennung im Soll> <Pfad der Stempel-Datei>`, liest die Sonde Zeit und
Größe der Datei — bei Dumps ist die Größe der Stand. Fehlt der Stempel, zeigt der
Bericht `lastOk: null`, nicht „läuft“. Restic-Repos liest der Hub über
`netz.restic[]` der Hub-Config: je Backup ein festes Kommando ohne Shell, das
`restic snapshots --json` liefert (meist `sudo -n <festes Skript>` über eine
Vermittler-Regel); das Repo-Passwort kommt nie in den Hub-Prozess. Scheitert der
Abruf, steht `restic` in `fehlendeQuellen`.

**Soll-Datei (ADR-0154 §2):** `features/netz/infrastructure/datenorte.yaml` ist
die Soll-Datei — Hosts, Soll-Dienste, Backups und Datenorte. Von Hand ändert sie
niemand: `npm run netz:soll -- --ssot <Vault>/20_systems/network/SSOT-Netz.md`
erzeugt sie aus dem dortigen Block ```` ```datenorte ````; mit `--check` endet der
Lauf mit 1, wenn die Fassung im Repo von der Beilage abweicht („Soll veraltet“),
und schreibt nichts. Bis der Block im Vault existiert, gilt ein Seed mit den vier
Hosts und ohne Erwartungen an Dienste, Backups und Datenorte. Die Route
`GET /api/netz/datenorte?klasse=kalt` zeigt Soll × Ist der Datenorte — eine
Menschenfläche wie der Vault: Agenten lesen sie nicht.

**Speicher-Wächter (BUG-0074/0075):** `/api/health` meldet unter `checks.memory` den Heap-Füllstand
des Hub-Prozesses. Ab 60 % des V8-Heap-Limits steht `status: "degraded"` mit Klartext, ab 80 % ist die
Stufe `critical`. Der Hub schreibt Stufenwechsel (`hub heap ok → warn`) ins Log, alle 30 s geprüft. Ein
dauerhaft steigender Wert ist ein Leck: Hub neu starten (Worker überleben, `KillMode=process`) und den
Verlauf in der Bug-Datei festhalten.

**Player „nicht verfügbar“ (BUG-0429):** bei `player.startDaemon: true` (Standard) startet der Hub den
cliamp-Daemon selbst — ohne Endabwartung, dann bis zu 10 s auf die Antwort von `remote state`. Ein
Fehlstart (nicht installiert, Exit ≠ 0) steht sofort mit seiner Meldung im Journal, ein späterer
Absturz wird geloggt; die Pumpe bleibt der Supervisor. Der gestartete Daemon überlebt den Hub wie die
Worker. Nachsehen: `hubctl player status` → `status=running`.

**Player „nicht verfügbar“ nach einem cliamp-Update (BUG-0438):** läuft der Daemon in der alten Version
weiter, antwortet `cliamp --daemon` mit „cliamp is already running (socket …)“, Exit 1, und
`remote state` scheitert am Protokoll („the server speaks protocol version 2, this client speaks
version 3“). Journal und `GET /api/player` (`status.detail`, im Player-Tab auf dem Handy) nennen beides
und den Ausweg. Der Hub beendet den alten Daemon nicht: Er kann nicht beweisen, dass es seiner ist,
und am selben Socket hängt auch die interaktive cliamp-Sitzung. Von Hand: den alten Daemon beenden
(`kill <pid>`, nicht nach Prozessname), dann den Hub neu starten.

### Provider-Fehler im Chat lesen (ADR-0015, ADR-0115)

Ein `provider.error` ist keine rohe CLI-Zeile, sondern zentral klassifiziert
(`packages/contracts/src/harness/provider-error.ts`); der Rohtext bleibt im
EventStore unter `payload.raw`. Nach Kategorie handeln:

- `quota` / `rate_limit`: Kontingent oder Zeitfenster erschöpft — warten oder
  übergeben; ab der Freigabezeit darf der Hub automatisch fortsetzen.
- `context` (BUG-0265): der Verlauf passt nicht mehr ins Modell
  („exceeds the context window", „maximum context length"). Neuanmelden hilft
  hier nicht — Sitzung übergeben oder ein Modell mit größerem Kontext wählen.
- `auth`: Anmeldung oder Schlüssel sind wirklich kaputt — am PC neu anmelden.
- `network` / `server`: Hub-Netzwerk bzw. gestörter Provider — auch eine mitten in der
  Antwort abgebrochene Modellantwort („Antwort des Modells brach ab“, BUG-0477) und
  was der Evo-Pool ablehnt („Modell auf dem Evo nicht verfügbar“, BUG-0469). Ist es
  die einzige Pleite des Zuges, setzt der Hub von selbst fort (ADR-0076).

Titel und Rohtext passen nicht zusammen? Befund mit `payload.raw` in einer
Bug-Datei melden — eine falsch klassifizierte Pleite schickt Menschen auf die
falsche Fährte (genau das war BUG-0265).

## Sessions und Worktrees aufräumen (EPIC-P14)

**Löschen räumt vollständig** (BUG-0246, BUG-0383 bis BUG-0385). Eine gelöschte
Session verliert Worktree, Anhang-Zeilen und -Dateien, ihr Bridge-Token
`bridge:<id>` und ihre Prozesse: alles mit `ANCIENTVOID_SESSION_ID=<id>`, dessen
Arbeitsverzeichnis im Worktree lag. Beim Hub-Start kommen Anhang-Reste ohne
Session-Zeile dazu. Was außerhalb des Worktrees läuft, bleibt — zum Beispiel ein
`omp daemon`, der aus einer Session gestartet wurde und andere Sessions bedient.

Jede isolierte Session hat einen Git-Worktree unter `data/worktrees/<id>`.
Archivieren räumt ihn auf, wenn die Session zwischen zwei Zügen steht, kein
langlebiger Worker darin läuft und er keine Arbeit enthält. Ältere, von einem
Worker gehaltene und benannte Worktrees (Ordner ohne Session-Zeile, etwa
Task-Worktrees von Agenten) zeigt und räumt `hubctl` (lokal, neben der DB):

```sh
node apps/hubctl/src/cli.ts worktrees --db data/hub.db            # Liste mit Zustand und Größe
node apps/hubctl/src/cli.ts worktrees prune --db data/hub.db      # Trockenlauf
node apps/hubctl/src/cli.ts worktrees prune --apply --db data/hub.db
```

`work` heißt: uncommittete Dateien oder Commits beziehungsweise Patches, die dem
Projekt und `origin/<Hauptbranch>` fehlen (BUG-0382: ein Projekt-Checkout, der
hinterherhinkt, macht aus aufgenommener Commits keine Arbeit). Solche Worktrees
und solche mit einem Prozess im Verzeichnis (`/proc`-cwd) bleiben immer stehen;
laufende und nicht archivierte Sessions auch. Ein später fortgesetzter Prompt
legt einen fehlenden Worktree am selben Pfad neu an, mit dem aktuellen
Projekt-HEAD als Basis. Session-Worktrees verschwinden per `git worktree remove`
und `branch -D` im jeweiligen Projekt-Repo, benannte nur per `git worktree
remove` ohne `--force` und `branch -d`; eigene Klone, Haupt-Checkouts und
gesperrte Ordner werden nur gelistet. Nie `rm -rf`. Scheitert das Löschen eines
Branches, steht die Meldung von Git mit Pfad unter den Fehlern (`FEHLER <pfad>:
<meldung>`) statt pauschal „nicht in HEAD gemergt“ (BUG-0413).

**Restprozesse ohne tmux-Session** (BUG-0034, BUG-0387). tmux 3.8 legt jedes
Pane in einen eigenen systemd-Scope `tmux-spawn-<uuid>.scope`; was sich aus einem
Pane abgekoppelt hat, überlebt `kill-session`. `hubctl workers list` meldet
Prozesse mit Session-Marker, deren tmux-Session und Session-Verzeichnis fehlen,
`workers prune` beendet genau diese per PID. Nie einen ganzen Scope mit
`systemctl --user stop` beenden — darin kann ein gemeinsamer Daemon stehen.

**Projektauswahl.** Git-Worktrees unter den `projectRoots` tragen ihren Branch
und stehen in der Auswahl unter ihrem Haupt-Checkout; `projectIgnore` blendet
Ordnernamen aus ([`configuration.md`](configuration.md)).

**Token gegen den laufenden Hub.** `hubctl token issue|revoke --db data/hub.db`
schreibt in dieselbe Datei wie der Hub. Seit BUG-0389 kostet eine kurze
Schreibsperre keine authentifizierten Requests mehr (vorher Status 500).

Entwürfe aus einem Worktree sind vor dem Merge sichtbar: Die Seite **Entwürfe** bietet nach der
Projektwahl die Auswahl **Stand** — Haupt-Checkout plus jeder Worktree, dessen `docs/mockups/` neu oder
anders ist als im Haupt-Checkout (`GET /api/mockups/worktrees?project=`, Grenzen wie `/api/mockups`).
Ein aufgeräumter Worktree verschwindet dort entsprechend. Details: [`mockup-werkstatt.md`](mockup-werkstatt.md).

## Zugänge über den Vermittler (EPIC-P97)

Passwörter, Token und Schlüssel hält der Vermittler unter eigenem Konto; Agenten nutzen sie über
`av-zugang`, ohne die Werte zu sehen. Einrichten, Regeln, Prüfen und Entfernen:
[`zugaenge-vermittler.md`](zugaenge-vermittler.md). Antwortet der Vermittler nicht, ist das ein
Betriebsfehler, den ein Mensch behebt — nicht durch direkten Zugriff auf die Zugangsdatei umgehen.

## Zweitmeinung eines Auftrags (EPIC-P117, ADR-0155)

Eine Zweitmeinung ist eine **technische Einmal-Session** in einem leeren Verzeichnis
(`<dataDir>/second-opinion/<requestId>/`, ohne Git, ohne Arbeitsbaum); sie nimmt genau einen Auftrag und
wird nach dem Endzustand freigegeben. Im Betrieb heißt das:

- **Ziel-Verzeichnisse** unter `<dataDir>/second-opinion/` verschwinden mit `fertig`, `fehlgeschlagen` oder
  `abgebrochen`; ein nach einem Absturz leeres Verzeichnis stört nicht und verschwindet mit dem nächsten Entfernen.
- **Frist:** `secondOpinionTimeoutMinutes` (Standard 10) in der Konfiguration — ohne Ergebnis endet der Auftrag
  `fehlgeschlagen { reason: "timeout" }`.
- **Nach einem Neustart** gleicht der Hub die Aufträge beim Start aus (nur die Journale der Ziele und ihrer
  Quellen): die Quelle bleibt lauffähig, ein unterbrochenes Ziel wird nie fortgesetzt.
  Nachsehen: `GET /api/sessions/<id>/second-opinion` (Zustand, Grund, Ergebnis-Verweis).
- **Nur Adapter mit `isolatedReview`** (Claude in der gemessenen Form, der Dummy) sind Ziele — die Fähigkeit
  steht in `docs/harness-matrix.md`; ohne sie bleibt der Auftrag gesperrt.

Review 2026-12-17 (Drift `apps/hub/`, `scripts/hub.sh`): Einmalwahl und Zweitmeinung fügen Routen, ein
Konfigurationsfeld und technische Ziele hinzu; Löschen, Update und Rollback sind unverändert.

## Session außerhalb des Hubs fortsetzen (ADR-0036)

Adapter mit belegtem Resume-Pfad deklarieren ihn (`capabilities().resume`).
`hubctl show <sessionId>` nennt den konkreten Befehl, aktuell:

| Adapter | Fortsetzung |
|---|---|
| claude | `claude --resume <session-id>` |
| codex | `codex resume <session-id>` |
| opencode | `opencode --session <session-id>` |
| hermes | `hermes --resume <session-id>` |
| copilot | `copilot --resume <session-id>` |
| cursor | `cursor-agent --resume <session-id>` (oder der registrierte `command`) |
| pi | `pi --session <session-id>` |
| acp (Presets maki, omp, opencode) | `<preset> --resume <session-id>`, opencode mit `--session` |

Die `<session-id>` ist die Provider-Session-ID (bei claude z. B. über den
„PC offen"-Hinweis der PWA oder `claude agents` erfahrbar). Adapter ohne
Eintrag haben keinen belegten Pfad — dann bleibt die Fortsetzung über den
Hub („Weiter") der einzige Weg.

## Update und Rollback

Vor jedem Update sichere die Daten und Konfiguration verschlüsselt. Stoppe
aktive Provider-Züge vorher im Hub; ein geplanter Stop lässt tmux-Worker
absichtlich weiterlaufen.

1. Hub sauber stoppen (`scripts/hub.sh stop` oder
   `systemctl --user stop ancientvoid-hub`). Befristet sind `http` und
   `teamListener` mit je 2 s und `sessions` mit 10 s (BUG-0374, BUG-0376, BUG-0398);
   `db` und die übrigen Schritte warten unbefristet. Hängt ein befristeter Schritt,
   steht im Log „… nicht innerhalb der Frist geschlossen — der Stopp geht weiter“,
   und der Hub endet trotzdem geordnet. Ein zweites Signal (SIGINT nach SIGTERM)
   startet keinen zweiten Stopp.
2. Mit [`backup-restore.md`](backup-restore.md) ein verschlüsseltes Backup
   erstellen und dessen Schlüssel separat sichern.
3. Auf den geprüften Commit aktualisieren (`git fetch`, dann den gewünschten
   Commit auschecken). Auf Fleet-Peers aktualisiert
   `scripts/fleet-deploy.sh` den Code und startet den User-Service neu.
4. `npm ci`, PWA-Build und `npm run gate` auf dem neuen Stand ausführen.
5. Hub starten; Migrationen laufen beim Öffnen der Datenbank vor Annahme neuer
   Anfragen, gelaufene stehen in `_migrations`. `/api/health`, `/api/adapters`,
   die Session-Recovery und jeden Fleet-Peer prüfen. Die Wiederaufnahme lässt
   Archivierte in Ruhe — erst aus dem Archiv holen, dann reparieren oder fortsetzen
   (BUG-0408). Der Wiederanlauf beendet auch einen abgebrochenen Stopp: Stand eine
   Session auf `stopping`, als der Hub endete, ist sie nach dem Neustart nicht länger
   `stopping` und lässt sich fortsetzen, stoppen und löschen (BUG-0418). Lebt der
   Worker einer unterbrochenen Session noch, nimmt ihn der Adapter beim Start an;
   scheitert das, bleibt die Session steuerbar und `session.recovery_failed` steht im
   Journal (BUG-0428). Die Grenze: Das native „Weiter“ startet danach wie ohne
   Neustart einen neuen Prozess — gehalten wird der Worker über den Neustart, nicht
   darüber hinaus.
6. Auslieferung belegen, nicht annehmen: `curl -s http://127.0.0.1:7373/version.json`
   muss `sha` = ausgecheckter HEAD und `dirty: false` zeigen — sonst läuft der
   alte Stand, egal was `git log` sagt. Den Neustart mit Rückfallpfad fahren
   (Skript, das bei ausbleibender Health auf den vorigen Commit zurückschaltet);
   Ablauf: Skill [`hub-neustart-live`](../.claude/skills/hub-neustart-live/SKILL.md).
   Der Browser hält das alte PWA-Bündel im Service-Worker, bis neu geladen wird.

Seit EPIC-P106 liegt das Backend in `apps/hub/src/features/*`; `packages/core` ist gelöscht
(Stand 11.12.2026). Für den Betrieb ändert das nichts: Konfiguration
([`referenz-config.md`](referenz-config.md)), Datadir, Startbefehl und Migrationen bleiben
gleich; bestehende Tabellen und Migrations-IDs bleiben unverändert. Ob ein Update vollständig
ist, zeigt weiter `npm run gate`; dass nichts mehr auf `packages/core` zeigt, prüft
`npm run check:core-migration -- --final`. Der Stopp wartet je Schritt höchstens 2 s auf
stumme Peers (HTTP-App und Team-Listener, BUG-0374/BUG-0376); danach geht der Stopp weiter
und meldet die Frist als Warnung im Log.

**Haltbarkeit (BUG-0430):** Statuswechsel, Ereignisse mit Kosten und alle übrigen Tabellen sind voll
gesichert; der Fortschritt einer Session (letzte Aktivität, geschätzte Tokens) höchstens alle 100 ms
(`features/sessions/infrastructure/sqlite-session-repository.ts:21`). Ein Absturz oder `kill -9`
verliert weiterhin nichts. Fällt der Strom aus, kann die Session-Zeile um die Ereignisse seit der
letzten vollen Sicherung zurückliegen — dieses Fenster hatte das Journal schon vorher.

Seit ADR-0150 führt die Passkey-Tabelle die rpId (Migration 44); vorhandene Passkeys bleiben
und gehören zur bisherigen Adresse. Die Migration läuft nur vorwärts: Ein Stand vor ADR-0150
kann in der umgestellten Tabelle keinen Passkey speichern — die Rückkehr läuft über das
Vor-Update-Backup, wie oben beschrieben.

Welcher Commit „geprüft“ ist, zeigen die Kanäle `preview`, `beta` und `stable`: je Tag, Commit,
Artefakt-Digest und DB-Schema ([`releases.md`](releases.md), `node scripts/release/channels.mjs show`).
`channels.mjs rollback <kanal> … --apply` setzt nur diesen Zeiger zurück und baut nicht neu.
Unterscheidet sich das DB-Schema der beiden Stände, verlangt der Befehl `--backup` — gemeint ist die
Sicherung aus Schritt 2, denn die Datenbank migriert nur vorwärts.

SQLite-Migrationen sind vorwärtsgerichtet; automatische `down`-Migrationen
gibt es nicht. Für eine Rückkehr stoppe den neuen Hub, checke den vorherigen
Code-Commit aus und stelle das Vor-Update-Backup in ein **neues leeres**
Datadir wieder her. Passe `dataDir` in einer Kopie der alten Konfiguration an,
starte damit den alten Code und prüfe Health, Adapter und Session-Recovery.
Das alte Datadir bleibt bis zur bestätigten Wiederherstellung unangetastet.

Fleet-Verbindungen prüfen beim Koppeln die Protokollversion. Ein Peer mit
abweichender Version wird sichtbar als inkompatibel abgewiesen; aktualisiere
Heim-Hub und Peers aus demselben geprüften Commit-Satz, bevor du neue
Funktionen erwartest. Die PWA wird aus demselben Commit wie die Hub-API gebaut
und ausgeliefert; ein unabhängiger PWA-/API-Kompatibilitätsvertrag ist nicht
implementiert. Ein grüner lokaler Gate-Lauf ersetzt keine echte
Provider-, Handy-, WAN- oder Wiederherstellungsabnahme.

## Review 18.12.2026 (Drift-Prüfung)

Gemeldet waren 101 Commits in `apps/hub/` und `scripts/hub.sh` seit dem 16.12.; PR #1418
hatte sie bereits abgearbeitet — beim Prüfen stand der Zähler bei 14 von 100 (`main`
29b2af68a, `check:context` grün). Geprüft und für gültig befunden (Pfade ab
`apps/hub/src/`): Die 14 sind allein T112.124 (I/O als Pflichtparameter), ohne
`main.ts`, `scripts/hub.sh` oder Migration; Stopp-Fristen und zweites Signal
(`composition/lifecycle.ts:37`, `:54`, `boot-lifecycle.ts:17`); Migrationen im
DB-Konstruktor vor dem Listen (`composition/db.ts:25`; Stand 45, nächste freie ID 46);
`hubctl worktrees`/`workers` und Speicher-Wächter weiter wie beschrieben.

- Korrigiert, Schritt 1: befristet sind nur `http`, `teamListener` und `sessions` —
  `db` und die übrigen Schritte nicht (`lifecycle.ts:64`, `boot-lifecycle.ts:81-104`).
- Ergänzt: Schritt 5 um BUG-0418 und BUG-0408 (`features/sessions/application/
  session-recover-one.ts:144`, `session-halt.ts:209`); Fortsetzung um copilot, cursor,
  pi und die ACP-Presets (`packages/adapters/acp/src/index.ts:66`); Diagnose um
  `GET /api/netz/state` (ADR-0154).
- Offen: BUG-0418 bis zum Fix. `secondOpinionTimeoutMinutes` steht nur in ADR-0155
  (:178), nicht im Code; die Neustart-Fälle der Einmalwahl gehören zum offenen
  EPIC-P117 (ADR „vorgeschlagen“) — beides nicht aufgenommen.

## Review 21.12.2026 (Drift-Prüfung)

Gemeldet waren 102 Commits in `apps/hub/` und `scripts/hub.sh` seit dem 18.12., erstmals rot in PR #1622
und #1623; auf `main` stand der Zähler bei 118 (`12eb5dc8b`). Es sind die Architecture Note 1 (EPIC-P112),
Fabric (EPIC-P96) und die Bugfixes vom 18. bis 21.12. Geprüft und für gültig befunden: `scripts/hub.sh`,
`apps/hub/src/main.ts`, `composition/lifecycle.ts` und `scripts/fleet-deploy.sh` sind seit dem 18.12.
unverändert; die Stopp-Fristen sind weiter 2 s für `http` und `teamListener`
(`composition/lifecycle.ts:54`), 10 s für `sessions` (`composition/boot-lifecycle.ts:18`), und ein
zweites Signal startet keinen zweiten Stopp (`lifecycle.ts:43`); Speicher-Wächter 60 %/80 %
(`features/observability/infrastructure/memory.ts:5`); `/api/netz/state`, `/version.json` und die
Fortsetzungstabelle — `aider`, `claude-clip` und `cursor-clip` haben keinen Resume-Pfad.

- Korrigiert, Schritt 1 und 5: BUG-0418 ist behoben — der Wiederanlauf beendet einen abgebrochenen
  Stopp. Schritt 5 zusätzlich um die Übernahme lebender Worker unterbrochener Sessions (BUG-0428).
- Ergänzt: Kanäle und Kanal-Rollback aus [`releases.md`](releases.md); Haltbarkeit des
  Session-Fortschritts (BUG-0430); Diagnose um den cliamp-Daemon (BUG-0429); Aufräumen um die
  Fehlermeldung von `branch -d` (BUG-0413).
- Erledigt aus dem Review vom 18.12.: `secondOpinionTimeoutMinutes` steht im Code
  (`composition/config-base.ts:109`, Standard 10). Migration 46 (`turn_metrics`: Modellquelle und Bytes
  je Zug) ist die einzige neue; nächste freie ID 47.
- Für den Betrieb ohne Handlung: Fabric schreibt Lease, Grant und Budget ins Journal, bevor der
  Dispatcher startet (`features/fabric/application/dispatch.ts:10`); `/api/player/source` meldet bei
  abgeschaltetem Spieler 501 statt 404.
- Offen: nichts aus diesem Review.

## Review 29.12.2026 (Drift-Prüfung)

101 Commits in `apps/hub/` und `scripts/hub.sh` seit dem 28.12. (`74a6771dd`). Geprüft und für gültig befunden: `scripts/hub.sh`,
`apps/hub/src/main.ts`, `composition/lifecycle.ts`, `composition/boot-lifecycle.ts`, `scripts/fleet-deploy.sh` und der Speicher-Wächter sind
unverändert, die Stopp-Fristen damit weiter 2 s und 10 s. Neue Migrationen liegen nur in `features/netz`; die höchste ID ist 53.

- Ergänzt: Der Hub legt beim Betrieb `~/.agents/learning-loop/global.md` und je Projekt eine Datei unter `projekte/` an, wenn sie fehlen
  (ADR-0180). Sie liegen außerhalb des Datadirs und stehen deshalb nicht im Hub-Backup.
- Blieb ein Start früher minutenlang nach `adapters loaded` stehen, lag das an verwaisten Worker-FIFOs; der Hub öffnet sie jetzt, ohne zu
  warten (BUG-0487).
- Nicht erneut durchgespielt: Rollback, Wiederherstellung aus dem Backup und Fleet-Deploy.
