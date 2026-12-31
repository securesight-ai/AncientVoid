# Konfiguration

**Art:** referenz

Der Hub liest `ANCIENTVOID_CONFIG` (Pfad) oder standardmäßig `./hub.config.json`.
Vorlage: `apps/hub/hub.config.example.json`. Die eigene Config ist
git-ignored — keine Secrets committen. Alle Felder mit Typ und Default
(generiert aus dem Schema): [`referenz-config.md`](referenz-config.md).

```jsonc
{
  "dataDir": "./data",                    // SQLite, JSONL, Blobs, Worker-Logs
  "workerRunner": "tmux",                 // "tmux" (Fallback auf "process", wenn tmux fehlt) | "process"
  "projectRoots": [],                     // T1.5-4: Host-Pfade, deren direkte
                                           // Unterverzeichnisse mit .git als
                                           // Session-Projekte angeboten werden
                                           // (GET /api/projects). Leer → PWA
                                           // fällt auf ein Freitextfeld zurück.
  "projectIgnore": [],                   // BUG-0388: Ordnernamen darin, die die
                                           // Auswahl NICHT zeigt — exakt ("tmp")
                                           // oder Präfix ("scratch-*"). Keine Pfade.
  "server": {
    "host": "127.0.0.1",                  // loopback! Exposen nur via tailscale serve
    "port": 7373,
    "enforceTailnetIdentity": false,      // true: Requests brauchen Tailscale-Header
    "accessPaths": [],                    // weitere Adressen (z. B. NetBird), s. u.
    "pwaDir": "../pwa/dist"               // gebaute PWA; fehlt → nur API
  },
  "adapters": [
    {
      "id": "dummy",                      // Name für SessionSpec.adapter
      "module": "@ancientvoid/adapter-dummy",    // npm-Paket oder relativer Dateipfad
      "enabled": true,
      "config": { "eventsPerSecond": 5 }  // adapterspezifisch (zod-validiert im Adapter)
    }
  ]
}
```

## Freigaben und Modus (`defaultPermissionMode`, `toolApprovals`)

Zwei getrennte Einstellungen in `hub.config.json`:

| Schlüssel | Werte | Wirkung |
|---|---|---|
| `defaultPermissionMode` | Name eines Modus, Standard `"auto"` | In diesem Modus startet jede neue Session, deren Adapter ihn kennt (Claude: `auto`, `manual`, `plan`, `acceptEdits`, `dontAsk`, `bypassPermissions`). `"manual"` stellt das Nachfragen wieder her. In der App pro Session wählbar (ADR-0033). „Alles erlauben“ (`bypassPermissions`) gilt dort auch im laufenden Prozess: Der Adapter startet Claude dafür mit `--allow-dangerously-skip-permissions` (Claude Code ab 2.1.138). Dieser Schalter setzt keinen Modus und umgeht keine Prüfung, er erlaubt nur den späteren Wechsel. |
| `toolApprovals` | `"ask"` (Standard) · `"auto"` | `"ask"`: jede Tool-Anfrage eines Providers geht aufs Handy; kritische verlangen einen Passkey — ohne registrierten Passkey deine ausdrückliche Bestätigung (ADR-0007 Nachtrag). `"auto"`: jede Tool-Anfrage wird sofort erlaubt und steht im Verlauf als „Automatisch erlaubt — …“. Rückfragen an dich (`AskUserQuestion`) werden weiter gestellt. |

`"auto"` ist für einen Hub gedacht, auf dem du den Agenten vertraust (eigenes Tailscale-Netz, eigene
Rechner). Es gibt dann keine Freigabe-Karten und keinen Passkey für Tool-Anfragen. Aktionen
am Hub selbst (Tokens, Budget-Erhöhung, Schritt-Freigaben mit `requireStepApprovals`) bleiben davon unberührt.

Passkeys (`destructive`-Freigaben) funktionieren nur, wenn `webauthn.rpId` und `webauthn.origin` zur
Adresse passen, unter der die App geöffnet wird — bei Tailscale also der MagicDNS-Name mit HTTPS. Mit dem
Standard (`localhost`) ist eine Registrierung auf dem Handy nicht möglich. Ist auf dem Gerät keiner
registriert, bleibt eine kritische Anfrage trotzdem entscheidbar: Ablehnen geht immer, Freigeben mit
deiner ausdrücklichen Bestätigung; die Freigabekarte bietet die Registrierung direkt an (ADR-0007
Nachtrag).

## Weitere Adresse (`server.accessPaths`, ADR-0150)

```jsonc
"server": { "accessPaths": [{ "network": "netbird", "url": "https://hub.example.org:7443" }] }
```

Ein Eintrag ist ein Zugangsweg, unter dem die PWA den Hub zusätzlich erreicht: `network` ist
`tailscale`, `netbird` oder `https`; `url` ein Origin (Schema, Host, optional Port, ohne Pfad); `rpId`
ist optional, sonst der Hostname. Jede Adresse bekommt einen eigenen Passkey — der der bisherigen Adresse
gilt dort nicht. Anleitung: [`zugang-netbird.md`](zugang-netbird.md).
Wird der Hub nur über NetBird erreicht, steht dessen Adresse in `webauthn.rpId`
und `webauthn.origin` (erster Zugangsweg) und `accessPaths` bleibt leer; `network`
liest der Hub nicht aus.

## Sitzungsregeln (`sessionRules`, ADR-0153)

```jsonc
"sessionRules": { "enabled": true }   // Standard: false
```

Immer, ohne Schalter, gibt der Hub jeder Session zwei Vorgaben mit
([ADR-0180](adr/0180-to-do-liste-und-learning-loop-gelten.md)): bei mehrschrittiger Arbeit eine To-do-Liste führen und
der Learning-Loop folgen. Deren Dateien legt er an, wenn sie fehlen: `~/.agents/learning-loop/global.md` und je Projekt
`~/.agents/learning-loop/projekte/<name>-<kennung>.md`. Hat das Projekt eine eigene `docs/learning-loop.md`, gilt die.
Einen anderen Ort setzt `ANCIENTVOID_LEARNING_LOOP_GLOBAL`. Steht die
To-do-Liste still oder endet ein Zug mit offenen Punkten, erinnert der Hub den Agenten ([ADR-0181](adr/0181-der-hub-haelt-die-to-do-liste-ehrlich.md)). Ausgenommen sind Loop-Adapter, Zweitmeinungen und
Slash-Befehle; die Chat-Fassade bekommt alles im Hintergrund, ihre Antworten nennen nichts davon.

Dazu nennt der Hub jeder Session den Pfad der Review-Anleitung `abschluss-review` und bittet den Agenten, nach einer
Programmieraufgabe einmal eine kritische Gegenprüfung anzubieten ([ADR-0190](adr/0190-review-angebot-nach-programmieraufgaben.md)).
Gestartet wird sie erst, wenn der Mensch zusagt. Im Chat ist das Angebot der erste Vorschlag unter der Antwort.

Eingeschaltet gibt der Hub jeder Session zusätzlich fünf kurze Regeln mit: Belege nennen,
Ungeprüftes offen sagen, nichts erfinden. Sie kommen mit der ersten Nachricht und
erneut, wenn der Anbieter den Kontext verdichtet hat. Den Wortlaut zeigt die PWA
unter Einstellungen → Sitzungsregeln, dazu `GET /api/settings/session-rules` und
[ADR-0153](adr/0153-sitzungsregeln-und-fortschrittsdatei.md).

Unabhängig davon kann jedes Projekt eine Fortschrittsdatei mit frei gewähltem
Pfad führen. Sie wird in der PWA am selben Ort gesetzt, am Handy und am PC, oder
über `PUT /api/settings/session-rules`; nicht in dieser Datei. Einträge werden
dort ausgeschaltet, nicht gelöscht. Der Agent aktualisiert sie an Checkpoints, nicht
bei jeder erledigten Aufgabe; `hubctl checkpoint <session> --note … --section …` ersetzt
dabei genau einen Abschnitt, ohne den einer anderen Session zu verlieren
([ADR-0174](adr/0174-arbeitsplan-der-session-faltet-der-hub-aus.md)). Hat der Agent nach einer
Verdichtung noch einen offenen Plan, bekommt er ihn mit der nächsten Nachricht zurück.

## Zweitmeinung (`secondOpinionTimeoutMinutes`)

```jsonc
"secondOpinionTimeoutMinutes": 10   // Standard: 10, mindestens 1
```

Ein Auftrag der Zweitmeinung ([ADR-0155](adr/0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md),
EPIC-P117) endet ohne Ergebnis nach dieser Zahl von Minuten:
`fehlgeschlagen { reason: "timeout" }`, das Ziel wird gestoppt, die Quelle bleibt
unberührt. Der Abbruch durch den Menschen bleibt jederzeit möglich.

## Projekt-Wurzeln (`projectRoots`)

```jsonc
"projectRoots": ["/home/user/repos"]
```

`GET /api/projects` listet genau die direkten Unterverzeichnisse eines
konfigurierten Roots, die ein `.git` enthalten (Tiefe 1, kein rekursiver
Scan). Ein nicht existierender Root erzeugt eine sichtbare Warnung statt
einer stillen Leerliste. Jeder `project`-Pfad, der bei `POST /api/sessions`,
`GET /api/skills` oder `POST /api/prompt-enhance` ankommt, wird gegen dieselbe
Root-Liste geprüft (`isProjectPathAllowed()`, symlink-sicher — ein Symlink
innerhalb eines Roots, der nach außen zeigt, wird abgelehnt) — dasselbe
Nie-dem-Client-Pfad-vertrauen-Muster wie ADR-0001. Leere `projectRoots`
(Default) bedeutet: kein Root konfiguriert, die PWA fällt auf ein
Freitextfeld für den Projektpfad zurück, kein Endpunkt lehnt dann etwas ab.

Ein Ordner unter einem Root, der ein Git-Worktree eines anderen aufgeführten
Ordners ist, erscheint mit seinem Branch und als Variante unter seinem
Hauptprojekt. Ordner, die gar nicht zur Auswahl gehören (etwa
`scratch-*`), blendet ``projectIgnore`` aus — Einträge sind Ordnernamen,
exakt oder mit \`*\` am Ende als Präfix; Pfade sind kein Muster und werden beim
Start abgelehnt. Die Liste leer lassen heißt: alles wie bisher.

## Loops (`loops[].config`)

```jsonc
"loops": [
  {
    "id": "securesight-factory",
    "module": "@ancientvoid/loop-securesight-factory",
    "config": {
      "models": {                       // optional — überschreibt die Standardliste
        "anthropic": ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
        "zai": ["glm-5.4", "glm-5.3-flash"]
      }
    }
  },
  {
    "id": "ralph-hub",                   // EPIC-P54 / ADR-0110: Ralph über jede promptbare CLI
    "module": "@ancientvoid/loop-ralph-hub",
    "config": { "turnTimeoutMs": 3600000, "maxTurns": 40 }
  }
]
```

Details und Start-Optionen der Ralph-Loops (hub-getrieben und
Hermes-Beobachter): [loops.md](loops.md).


Die Modellwahl steht im Anbindungs-Formular („Factory-Projekt einrichten“)
direkt bereit — Wert `anbieter/modell`, Vorgabe „Standard-Routing der
Factory“ schreibt nichts. Eine gewählte Modell bestimmt auch den Provider
für `factory init` und wird als Projekt-Override
`<projekt>/policies/modell-routing.json` geschrieben (der factory-eigene,
dokumentierte Mechanismus — die Factory lädt den Projekt-Override als
Ganzes; kein Eingriff in die Factory-Installation). Gilt für alle drei
Stufen (planung/mittel/einfach). `python`, `pollMs`, `staleAfterS` und
`hermesDir` sind weitere Connector-Optionen.

## Dark Factory (`darkFactory`)

Bremsen für die Loop-Betriebsart `dark` ([loops.md](loops.md),
[ADR-0129](adr/0129-dark-factory-ralph-connector-merge.md)): `ralph-hub`
arbeitet dann ohne Menschen bis zum Merge. Ohne diesen Abschnitt ist alles aus.

```json
"darkFactory": {
  "enabled": true,
  "projects": ["/srv/checkouts/mein-repo"],
  "maxRunsPerDay": 3,
  "maxMergesPerDay": 3,
  "maxDiffLines": 800,
  "requiredChecks": ["verify"],
  "baseBranch": "main",
  "ciTimeoutMinutes": 60,
  "reviewTimeoutMinutes": 120,
  "maxRepairAttempts": 3,
  "triggerPollSeconds": 60
}
```

| Schlüssel | Vorgabe | Bedeutung |
|---|---|---|
| `enabled` | `false` | **Not-Aus.** `false`: kein neuer Lauf, kein Push, kein Merge, kein Entire-Trail; laufende Läufe enden `blocked` |
| `projects` | `[]` | Allowlist für Automationen und Auslöser (Ordnerpfade). Menschen starten `dark` auch außerhalb |
| `agentCommand` | — | Agenten-CLI für Läufe, die die Fabric startet ([ADR-0129](adr/0129-dark-factory-ralph-connector-merge.md), Nachtrag Fabric-Auftrag). Betreiber-Einstellung, nie Teil eines API-Auftrags; ohne sie startet die Fabric keinen Lauf (`no_agent_command`) |
| `maxRunsPerDay` | `3` | zugelassene Läufe je UTC-Tag |
| `maxMergesPerDay` | `3` | Merge-Freigaben je UTC-Tag |
| `maxDiffLines` | `800` | gilt je Slice, also je Aufgabe eines Dark-Laufs (EPIC-P105), nicht über den ganzen Lauf: ein größerer Slice endet am Gate `verify`; Schema max `100000` |
| `requiredChecks` | `["verify"]` | CI-Checks, die erfolgreich sein müssen |
| `baseBranch` | `"main"` | Ziel des Pull Requests |
| `ciTimeoutMinutes` | `60` | Wartezeit auf CI und Merge |
| `reviewTimeoutMinutes` | `120` | Wartezeit auf das Review-Urteil |
| `maxRepairAttempts` | `3` | so oft repariert ein Lauf ein rotes Gate selbst (`0` bis `10`, [ADR-0133](adr/0133-dark-factory-autonom.md)) |
| `triggerPollSeconds` | `60` | Takt der Automations-Auslöser (mindestens 10) |

- Der Hub liest den Abschnitt **bei jeder Entscheidung neu**: Änderungen und
  Not-Aus greifen ohne Neustart.
- Unlesbare Datei, ungültiger Wert oder **unbekannter Schlüssel** heißt aus
  (ein Tippfehler lockert nichts). Beim Hub-Start scheitert eine ungültige
  Config wie sonst auch laut.
- Journal der Läufe: `<dataDir>/dark/`. Ist es beschädigt, startet und merged
  nichts, bis ein Mensch es repariert; `GET /api/dark-factory` nennt die Zeile.
- **Fabric (ADR-0143):** Projektzustand/DAG unter Fabric-Store; API
  `/api/fabric` (Anlegen `POST /api/fabric/projects` mit `Idempotency-Key`, Messspur `GET /api/fabric/projects/:id/metrics`), CLI `hubctl fabric create|metrics|list|status|stop|resume|cancel`. Child-Admission und `fabric.childAdmit`
  bleiben eng (kein öffentliches `loops.start` für Agent/Bridge).
- Nur auf POSIX-Hosts; das Projekt braucht `gh` mit Anmeldung und `origin`.
  Auf dem Ziel-Repo bleibt Branch-Protection Pflicht.

## Zugangsdatei (`secretsFile`)

Hier trägst du Passwörter und Schlüssel von Hand ein, je Zeile `NAME=wert`.
Standard: `~/.config/ancientvoid/secrets.env` (`$XDG_CONFIG_HOME` zählt); der Hub
legt die Datei an, wenn sie fehlt, und ändert sie danach nie. Er liest Änderungen
binnen einer Sekunde und schwärzt jeden Wert in Verläufen und Logs. Deshalb
gehören nur Geheimnisse hinein. Fehlt in einer Session ein Zugang oder taucht ein
noch nicht hinterlegter Wert auf, nennt der Chat diesen Pfad und einen Namen.
Eine Eingabe mit erkennbarem Geheimnis hält der Hub vor jeder Ablage an (`428
secret_held`); bewusst zugestellt wird sie nur mit der Kopfzeile
`x-ancientvoid-allow-secrets: 1`.
`GET /api/access` nennt Pfad, Namen und Probleme — und mit Vermittler, ob die
Eingabe-Origin eingerichtet ist und antwortet (`broker.entry`).
Grenze: Agenten unter demselben Konto können die Datei lesen
([ADR-0137](adr/0137-zugangsdatei.md)).

Vorschläge für einen neuen API-Zugang
([ADR-0166](adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md)) führt der Hub
unter `GET /api/access/proposals`: Ziel, Pfade und Zustand `open | stored |
rejected`, nie einen Wert. `POST` dorthin nimmt den Vorschlag eines Agenten
entgegen (`hubctl zugang vorschlagen`),
`POST /api/access/proposals/:id/reject` lehnt ihn ab. Die Karte in der Session
ist das `system`-Ereignis `access.proposal`; beendet wird sie durch
`access.proposal.result`.

```bash
node apps/hubctl/src/cli.ts secrets list
node apps/hubctl/src/cli.ts secrets run API_KEY -- sh -c 'curl -s -H "Authorization: Bearer $API_KEY" https://api.example.com/v1/models'
node apps/hubctl/src/cli.ts secrets run SUDO_PASSWORD -- sh -c 'printf "%s\n" "$SUDO_PASSWORD" | sudo -S -p "" systemctl status nginx'
node apps/hubctl/src/cli.ts secrets run PGPASSWORD=DATABASE_PASSWORD -- psql -h db.example.com -U app -c "select 1"
```

## Zugangs-Vermittler (`broker`)

Ist der Vermittler installiert ([`zugaenge-vermittler.md`](zugaenge-vermittler.md)),
nennen Chat, Ansicht und Hinweise dessen Dateien und Regeln; die Zugangsdatei oben
gilt als „noch nicht umgezogen“. Der Hub erkennt ihn am Ordner oder Socket:

```json
{ "broker": { "configDir": "/etc/ancientvoid-broker", "socket": "/run/ancientvoid-broker/control.sock" } }
```

Das sind die Vorgaben; ein Eintrag ist nur bei abweichenden Pfaden nötig.

## Zugangs-Überwachung (`accessWatch`)

```json
{ "accessWatch": { "enabled": true, "roots": ["/pfad/zu/weiteren/projekten"], "intervalMinutes": 15 } }
```

Durchsucht werden das Home-Verzeichnis (oberste Ebene, versteckte Ordner,
`~/.ssh`, `~/.config`), `projectRoots` und `roots`. Neues erscheint als
Benachrichtigung; `GET /api/access/inventory` nennt den Bestand (Pfade, Namen,
Rechte, nie Werte), `POST /api/access/scan` prüft sofort.

## Chat einschalten (`chat.enabled`, `chat.adapter`, `chat.project`)

Die Chat-Fläche (Blase in der Kopfzeile, `#/chat`) erscheint nur mit einem gültigen Profil. Alle drei Felder sind
Pflicht, sobald `enabled` gilt; fehlt eines, **startet der Hub nicht** (`fatal: chat in hub.config.json: …`,
gesehen am 28.12.2026, 17 Neustarts in Folge):

```jsonc
"chat": {
  "enabled": true,
  "adapter": "pi",                                   // registrierte ID, die Folgefragen annimmt
  "project": "/pfad/innerhalb/von/projectRoots"      // Git-Ordner; jede Chat-Session arbeitet in einem eigenen Worktree davon
}
```

`project` muss unter `projectRoots` liegen und `.git` enthalten. Vor dem Neustart prüfen, dass alle drei Felder gesetzt
sind; die Schemaprüfung allein meldet ein fehlendes `project` nicht.

## Chat-Betrieb (`chat.startupMetrics`)

Die Warteschätzung im Chat-Betrieb nutzt gemessene Startdauern pro Modell und Engine. Der Hub
erfindet keine Zeit: jede Installation konfiguriert die Logquelle und die zwei Marken, die dort
einen Start und die Betriebsbereitschaft belegen.

```jsonc
"chat": {
  "startupMetrics": {
    "sources": [{
      "id": "llm-switch",
      "adapter": "pi",
      "path": "~/.local/state/llm-switch/switch.log",
      "start": "Port 8080 frei",
      "ready": "OK: (.*) \\((.*)\\) antwortet",
      "model": "(?:pi-Vorgabe: .* -> (.*)|pi-sync ([^:]+):)",
      "maxAgeHours": 30
    }]
  }
}
```

Ohne Quelle zeigt die Oberfläche „keine Messwerte“, statt eine Startzeit zu raten. Der `path`
darf mit `~/` beginnen; `start`, `ready`, `engine` und `model` sind reguläre Ausdrücke. Die
Beispielwerte gehören zu `llm-switch` auf diesem Rechner und sind keine allgemeine Voraussetzung.

## Lokale Modelle im Chat wechseln (`chat.engines`)

Laufen die Modelle auf dem Rechner des Hubs als systemd-Dienste des Benutzers, kann der Chat zwischen ihnen umschalten
([ADR-0199](adr/0199-modellwechsel-im-chat-startet-die-engine.md)). Ohne Eintrag bietet er keinen Wechsel an.

```jsonc
"chat": {
  "engines": {
    "adapters": ["freehand", "pi"],                  // Harnesse auf diesen Modellen: ihre Fragen warten während eines Starts
    "list": [{
      "id": "q4pide",
      "label": "Qwen 4",
      "unit": "llm-q4pide.service",                  // „active“ muss heißen: das Modell antwortet (z. B. über ExecStartPost)
      "start": ["/pfad/llm-switch", "q4pide"],       // ganzer Befehl als Liste; er gibt den Auftrag nur ab und endet binnen 20 s
      "models": { "pi": "paiton/q4pide" }            // welches Modell ein Harness dazu wählt; ohne Eintrag folgt es von selbst
    }]
  }
}
```

Den Dienst des alten Modells beendet `Conflicts=` im neuen. Starten darf nur ein Mensch (`engine.start`).

## Device-Tokens

```bash
node apps/hubctl/src/cli.ts token issue "pixel-9" --db data/hub.db
node apps/hubctl/src/cli.ts token list --db data/hub.db
node apps/hubctl/src/cli.ts token revoke "pixel-9" --db data/hub.db
```

Plaintext-Token nur einmal sichtbar; in der DB liegt der SHA-256-Hash.
REST und direkte Hub-zu-Hub-WebSockets verwenden `Authorization: Bearer <token>`.
Für den Session-Tail tauschen PWA und hubctl das Device-Token per POST gegen
ein kurzlebiges Einmal-Ticket. Die WebSocket-URL trägt nur `?ticket=`.
Pfad und Widerrufsverhalten stehen in [ADR-0124](adr/0124-session-tail-tickets.md).

## Exposition fürs Handy (Tailscale)

```bash
scripts/setup-tailscale-serve.sh        # tailscale serve --bg --https=443 → 127.0.0.1:7373
curl -s https://<host>.<tailnet>.ts.net/api/health
```

Kein öffentlicher Port, keine Port-Weiterleitung. Optional
`enforceTailnetIdentity: true` setzen, damit nur Tailnet-identifizierte
Requests durchgehen.

## Umgebungsvariablen

| Var | Default | Zweck |
|---|---|---|
| `ANCIENTVOID_CONFIG` | `./hub.config.json` | Config-Pfad |
| `ANCIENTVOID_LOG` | `info` | Fastify-Log-Level |
| `ANCIENTVOID_EXPOSE` | – | `1` = auf 0.0.0.0 binden (Container; eigenes Risiko) |
| `ANCIENTVOID_URL` / `ANCIENTVOID_TOKEN` | – | hubctl-Ziel + Auth |
| `ANCIENTVOID_ACTIVITY_TOKEN` | vom Hub gesetzt | Zugang einer Session, nur für Meldungen ihrer eigenen Arbeit ([ADR-0164](adr/0164-meldeweg-arbeit-die-nur-der-agent-kennt.md)); `hubctl activity` nimmt ihn, wenn `ANCIENTVOID_TOKEN` fehlt |
