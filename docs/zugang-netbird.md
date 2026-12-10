# Hub über NetBird erreichen

**Art:** how-to

Der Hub bleibt, wo er ist: Er lauscht auf Loopback und ist über `tailscale serve`
erreichbar. Diese Seite ergänzt einen **zweiten Zugangsweg** über ein
WireGuard-Overlay auf NetBird — für Geräte, die dort statt im Tailnet sind
(ADR-0150). Tailscale und NetBird laufen danach gleichzeitig; jedes Gerät wählt
seinen Weg. Android kann nur ein VPN gleichzeitig aktiv haben.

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
	bind <netbird-ip>
	tls <zertifikat.crt> <schluessel.key>
	reverse_proxy 127.0.0.1:7373
}
```

Der Dienst startet erst, wenn `wt0` eine Adresse hat: das Startskript liest sie mit
`ip -4 -o addr show dev wt0`, bricht sonst ab, und `Restart=` versucht es erneut.
Zertifikat und Erneuerung (DNS-01, täglicher Timer) gehören zusammen in einen
Ordner unter `~/.local/share`; der Schlüssel und das Token für DNS-01 stehen nie
im Repo. Der DNS-Eintrag des Namens zeigt auf die NetBird-Adresse, ohne Proxy.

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
