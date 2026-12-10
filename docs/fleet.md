# Flotte betreiben (EPIC-P6)

**Art:** how-to

Mehrere Hubs erscheinen in einer Oberfläche. Der **Heim-Hub** (hier
`workstation`) bündelt; jeder andere Hub bleibt Quelle seiner Sessions und hat
seine eigene PWA (ADR-0017).

## Einen Rechner aufnehmen

Voraussetzungen auf dem Rechner: Linux, Node 22.18+, 24 oder 26+, git,
tmux, Tailscale (oder NetBird, siehe unten), SSH-Schlüssel des Heim-Rechners,
`loginctl enable-linger`.

```bash
# auf dem Heim-Rechner, im Repo (committeter Stand wird übertragen)
scripts/fleet-deploy.sh <user>@<name>.<tailnet>.ts.net <host-id> <tailnet-ip> <projekt-wurzel> [adapter-json]
# über NetBird statt Tailscale (ADR-0150): die dritte Adresse ist die NetBird-IP
scripts/fleet-deploy.sh --netz=netbird <user>@<name> <host-id> <netbird-ip> <projekt-wurzel> [adapter-json]
```

- Code nach `~/AncientVoid`, Konfig `~/.config/ancientvoid/hub.config.json` (nur beim
  ersten Mal geschrieben), Daten `~/.local/share/ancientvoid`, Dienst
  `systemctl --user … ancientvoid-hub`.
- Der Hub lauscht **nur auf der Tailnet-IP** (mit `--netz=netbird`: nur auf der
  NetBird-IP), Port 7373 — im LAN und im Internet nicht erreichbar. Anfragen
  brauchen trotzdem ein Token.
- Über NetBird ist der Hub für die Flotte unter `http://<netbird-ip>:7373`
  erreichbar. Die PWA über NetBird braucht HTTPS vor dem Hub und einen
  Zugangsweg in `hub.config.json`: [`zugang-netbird.md`](zugang-netbird.md).
- Adapter nur für CLIs, die dort installiert und angemeldet sind; das JSON
  entspricht `adapters` in `hub.config.json`.

## Koppeln

1. Auf dem neuen Rechner: `cd ~/AncientVoid && node apps/hubctl/src/cli.ts fleet invite --db ~/.local/share/ancientvoid/hub.db`
   (oder dessen PWA → Einstellungen → „Einladungscode erzeugen“).
2. In der PWA des Heim-Hubs → Einstellungen → „Host hinzufügen“:
   Adresse `http://<name>.<tailnet>.ts.net:7373` (über NetBird `http://<netbird-ip>:7373`), Code eingeben.

**Mit dem Handy (QR-Code):** In der PWA des neuen Rechners „Einladungscode
erzeugen“ — neben dem Code erscheint ein QR-Code mit Adresse und Code. In der
PWA des Heim-Hubs am Handy „QR-Code scannen“, Kamera auf den Bildschirm
halten: beide Felder sind ausgefüllt, dann „Host verbinden“. Die Kamera
braucht HTTPS (Heim-Hub über `tailscale serve`). Der QR-Code enthält die
Adresse, unter der die PWA des neuen Rechners gerade geöffnet ist — also diese
über die Tailnet-Adresse öffnen, nicht über `localhost`.

Der Code gilt 10 Minuten und einmal. Das Token, das der Heim-Hub dabei
bekommt, heißt auf dem anderen Hub `fleet:<heim-host-id>` und darf nur
Sessions, Events, Projekte, Skills, Suche, Freigaben und Meldungen erreichen.

## Aktualisieren

`scripts/fleet-deploy.sh` erneut ausführen. Der Neustart stoppt keine
Session; laufende Züge werden übernommen (ADR-0014). Das gilt erst, seit die Dienstdatei
`KillMode=process` setzt (BUG-0072): ältere Installationen bekommen es mit demselben Aufruf.

Historisch: Installationen aus der Zeit vor der Umbenennung (`uacc-hub`) wurden
am 13.11.2026 einmalig migriert — Hintergrund in ADR-0046/0047.

## Entfernen oder sperren

- Heim-PWA → Einstellungen → Host „Entfernen“: vergisst den Host und
  widerruft das Token dort.
- Nur sperren, auf dem anderen Rechner:
  `node apps/hubctl/src/cli.ts token revoke fleet:<heim-host-id> --db ~/.local/share/ancientvoid/hub.db`
  — neue Anfragen sofort abgelehnt, offene Streams binnen 5 s beendet.
- Dienst entfernen: `systemctl --user disable --now ancientvoid-hub`.

## Beispiel: Flotte aus drei Hosts

| Host | Adresse | Adapter |
|---|---|---|
| workstation (Heim) | `https://workstation.tailnet-example.ts.net` | claude, codex, opencode, aider, copilot, cursor-clip, deepseek |
| home-server | `http://home-server.tailnet-example.ts.net:7373` | — (keine CLI installiert) |
| gpubox | `http://gpubox.tailnet-example.ts.net:7373` | claude, codex, opencode, copilot, aider, deepseek (ACP), pi |

Welcher Stand auf einem Host läuft, zeigt `/api/health` (`deployment.pwaSha`).
