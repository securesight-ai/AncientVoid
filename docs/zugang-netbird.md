# Hub über NetBird erreichen

**Art:** how-to

Diese Seite setzt einen Hub voraus, der auf **Loopback** lauscht, wie bei
`tailscale serve`: Der Proxy sitzt vor diesem Loopback-Hub und ergänzt einen
**zweiten Zugangsweg** über ein WireGuard-Overlay auf NetBird — für Geräte, die
dort statt im Tailnet sind (ADR-0150). Tailscale und NetBird laufen danach
gleichzeitig; jedes Gerät wählt seinen Weg. Android kann nur ein VPN
gleichzeitig aktiv haben.

Ein anderer Aufbau ist `scripts/fleet-deploy.sh --netz=netbird`: Dort bindet der
Hub **selbst** die NetBird-IP (HTTP, für Flottenverkehr), siehe
[`fleet.md`](fleet.md). Beides gleichzeitig braucht den Proxy vor dem
Loopback-Hub.

Voraussetzungen: der Hub-Rechner ist Peer im NetBird-Netz, es gibt einen
DNS-Namen für seine NetBird-Adresse, ein Zertifikat einer öffentlichen CA für
diesen Namen und eine NetBird-Policy, die den HTTPS-Port nur für die eigenen
Geräte freigibt.

## 1 · HTTPS vor dem Hub

Die PWA braucht HTTPS (Passkey, Push, Kamera), und die NetBird-Adresse ist privat.
Ein Proxy auf dem Hub-Rechner lauscht nur auf dieser Adresse und reicht an den
Hub weiter. Das Zertifikat holt er per DNS-01, weil die private Adresse von außen
niemand erreicht.

```bash
netbird status | grep 'NetBird IP'        # Adresse auf wt0
```

Beispiel mit Caddy als Benutzer-Dienst (`<hub-name>` ist der DNS-Name,
`<port>` der HTTPS-Port):

```caddyfile
{
	admin off
	auto_https off
	persist_config off
}
https://<hub-name>:<port> {
	bind {$NETBIRD_IP}
	tls <zertifikat.crt> <schluessel.key>
	reverse_proxy 127.0.0.1:7373
}
```

**Der `Host`-Kopf muss unverändert durchgehen.** Die Status-Abfrage der PWA
(„Passkey registriert?“) ist ein GET ohne `Origin`-Kopf; der Hub erkennt den
Zugangsweg dann am `Host`. Caddy und `tailscale serve` reichen ihn standardmäßig
durch — keine `header_up`-Zeile für `Host` setzen. Ein Proxy, der ihn
umschreibt, macht die Passkey-Zeile zu „nicht konfiguriert“ (403).

Startskript und Erneuerung als Systemd-User-Dienste (`<ordner>` liegt unter
`~/.local/share`, `<proxy-name>` ist ein frei gewählter Name). Der Dienst startet
erst, wenn `wt0` eine Adresse hat: Das Skript liest sie mit `ip -4 -o addr show
dev wt0`, bricht sonst ab, und `Restart=` versucht es erneut. Die Adresse geht
als `{$NETBIRD_IP}` an `bind` — Caddy setzt Umgebungsvariablen beim Laden der
Datei ein, deshalb steht im Skript kein `bind` mit fester Adresse.

```bash
#!/usr/bin/env bash
# <ordner>/proxy-start.sh
set -euo pipefail
NETBIRD_IP="$(ip -4 -o addr show dev wt0 | awk '{print $4}' | cut -d/ -f1 | head -n 1)"
[ -n "$NETBIRD_IP" ] || { echo "wt0 hat keine IPv4-Adresse" >&2; exit 1; }
export NETBIRD_IP
exec <caddy> run --config <ordner>/Caddyfile --adapter caddyfile
```

```ini
# ~/.config/systemd/user/<proxy-name>.service
[Service]
ExecStart=<ordner>/proxy-start.sh
Restart=always
RestartSec=15

[Install]
WantedBy=default.target
```

Caddy liest Zertifikat und Schlüssel nur beim Start: Die Erneuerung (DNS-01)
läuft als täglicher Timer, und das Erneuerungs-Skript startet den Proxy-Dienst
neu, wenn sich das Zertifikat geändert hat. Zertifikat, Skript und Timer liegen
zusammen in `<ordner>`; der Schlüssel und das Token für DNS-01 stehen nie im
Repo. Der DNS-Eintrag des Namens zeigt auf die NetBird-Adresse, ohne Proxy.

```ini
# ~/.config/systemd/user/<proxy-name>-cert.service
[Service]
Type=oneshot
ExecStart=<ordner>/zertifikat-erneuern.sh
```

```ini
# ~/.config/systemd/user/<proxy-name>-cert.timer
[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

## 2 · NetBird-Policy

Eine Gruppe für den Hub-Rechner, eine für die eigenen Geräte, eine Regel
„Geräte → Hub, TCP `<port>`“ und keine Regel, die alle mit allen verbindet.
`netbird status` auf dem Hub nennt unter „Peers“ nur Geräte, die eine Regel
verbindet — steht dort `0/0`, erreicht kein anderes Gerät den Port.

## 3 · Hub konfigurieren

```jsonc
"webauthn": {
  "rpId": "workstation.tailnet-example.ts.net",
  "rpName": "AncientVoid",
  "origin": "https://workstation.tailnet-example.ts.net"
},
"server": {
  "accessPaths": [
    { "network": "netbird", "url": "https://hub.example.org:7443" }
  ]
}
```

`webauthn` bleibt der erste Zugangsweg (Tailscale). Jeder Eintrag in
`accessPaths` ist ein weiterer; `rpId` ist ohne Angabe der Hostname der Adresse.
Denselben Eintrag schreibt `./setup.sh --netbird-url=https://hub.example.org:7443`.

## 4 · Prüfen

```bash
# auf dem Hub-Rechner: Zertifikatskette stimmt, nur über die NetBird-Adresse
curl --resolve hub.example.org:7443:<netbird-ip> https://hub.example.org:7443/api/health
curl -k --max-time 4 https://127.0.0.1:7443/api/health    # muss scheitern
```

Dann am Gerät über NetBird: Adresse öffnen, Device-Token eingeben, in den
Einstellungen „Passkey registrieren“. Der Passkey vom Tailscale-Weg gilt hier
nicht — er gehört zu einer Adresse.

## Was zu wissen ist

- **Ein Passkey je Adresse.** Browser speichern Token und Passkey je Adresse; auf
  der zweiten Adresse ist beides neu einzurichten.
- **`enforceTailnetIdentity: true`** verlangt den Tailscale-Kopf. Über diesen Weg
  kommt er nicht an, jede Anfrage bleibt bei 401.
- **Nur Flottenverkehr über NetBird** (Hub zu Hub) braucht kein HTTPS: Dafür
  genügt `scripts/fleet-deploy.sh --netz=netbird`, siehe [`fleet.md`](fleet.md).
- Was der Hub über den Weg prüft und was nicht, steht in
  [ADR-0150](adr/0150-zugangswege-passkey-je-adresse.md).

## Umstieg von Tailscale auf NetBird

Beide Netze laufen nebeneinander, bis alles hier geprüft ist.

**Muster je Rechner**

- Ein Dienst, der nur an der Tailscale-Adresse lauscht, bekommt eine zweite Tür: eine User-Unit
  `av-nb-<port>.socket` (`ListenStream=<NetBird-IP>:<port>`, `FreeBind=true`) mit
  `systemd-socket-proxyd <Tailscale-IP>:<port>`. Die Quelle bleibt eine Netzadresse, kein Loopback.
- HTTPS-Freigaben (`tailscale serve`) bildet ein Caddy an der NetBird-Adresse ab: DNS-Eintrag
  `<rechner>.nb.<domain>`, Zertifikat per DNS-01. Ohne Recht auf Port 443 steht er auf 7443.
- Was über Tailscale gesperrt ist, bleibt auch über NetBird gesperrt.
- **Funnel** (öffentlich aus dem Internet) kann NetBird nicht ersetzen. Dafür braucht es vorher
  einen öffentlichen Weg, etwa einen Cloudflare-Tunnel.
- Passkeys gelten je Adresse (ADR-0150): unter der NetBird-Adresse einen eigenen anlegen.

**Am Abschalttag**

1. Dienste auf die NetBird-Adresse (oder `127.0.0.1` hinter dem Proxy) binden und die
   `av-nb-*`-Weiterleitungen entfernen. Der Hub selbst vertraut Loopback anders: ihn nicht hinter
   eine Weiterleitung auf `127.0.0.1` stellen.
2. `sshd`: `ListenAddress` und Wartebedingung für Tailscale entfernen, vorher die NetBird-Anmeldung
   per SSH prüfen und eine Sitzung offen lassen.
3. In `server.accessPaths` und `webauthn` die NetBird-Adresse an die erste Stelle setzen.
4. `av-netbird-spiegel` (liest `tailscale serve`) abschalten und das Caddyfile von da an von Hand
   pflegen.
5. Erst dann Tailscale stoppen, nicht deinstallieren, und eine Woche beobachten.
