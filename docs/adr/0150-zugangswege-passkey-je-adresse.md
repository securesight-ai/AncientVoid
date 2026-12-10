# ADR-0150 — Zugangsweg: der Hub unter mehreren Adressen, ein Passkey je Adresse

Status: angenommen (Nutzerauftrag 09.12.2026) · Bezug: EPIC-P2 T2.5 (Passkeys), EPIC-P111 M1, ADR-0017, PRD §8.

## Kontext

- Der Hub lauscht auf Loopback. Von außen erreicht ihn die PWA über genau einen
  Weg: `tailscale serve` liefert HTTPS auf dem MagicDNS-Namen. `webauthn.rpId`
  und `webauthn.origin` passen zu dieser einen Adresse.
- Ein zweiter Weg ist ein anderes privates Netz (NetBird): die Adresse des
  Rechners im Overlay, ein HTTPS-Proxy davor. Die Anmeldung mit dem
  Geräte-Token funktioniert dort ohne Änderung.
- WebAuthn nicht: Ein Passkey gehört zu genau einer rpId, und die muss zur
  Adresse passen, unter der die App geöffnet ist. Ein MagicDNS-Name und ein Name
  aus eigener Domain haben keine gemeinsame rpId. Über den zweiten Weg scheitert
  deshalb jede Passkey-Freigabe — die Prüfung der Herkunft ist der Schutz, kein
  Formfehler.
- Ein Android-Gerät kann nur ein VPN gleichzeitig aktiv haben. Welcher Weg benutzt
  wird, entscheidet sich am Gerät; der Hub muss beide gleichzeitig anbieten.

## Entscheidung

### Zugangsweg

- Neue Liste `server.accessPaths` in `hub.config.json`. Ein Eintrag ist
  `{ network, url, rpId? }`: `network` ist `tailscale`, `netbird` oder `https`;
  `url` ist ein Origin (Schema, Host, optional Port, ohne Pfad); `rpId` ist die
  WebAuthn-rpId dieses Wegs, ohne Angabe der Hostname.
- Die bisherige Einzeladresse aus `webauthn.rpId` und `webauthn.origin` bleibt der
  erste Zugangsweg. Eine Config ohne `accessPaths` verhält sich wie zuvor; ein
  Zugangsweg, der diese Adresse wiederholt, ändert sie nicht.
- `network` benennt den Weg für Einrichtung und Doku. Der Hub liest es in diesem
  Schritt nicht aus.

### Ein Passkey je Adresse

- `webauthn_credentials` führt die rpId mit; der Schlüssel ist Geräte-Marke und
  rpId (Migration 44). Nachweise von vor dieser Entscheidung gehören zur
  bisherigen rpId: die Zeile bleibt, der Hub trägt die rpId beim Start ein.
- Jede WebAuthn-Route wählt die Relying-Party aus der Anfrage: Der Origin-Kopf
  der Seite entscheidet, ohne ihn (Status-Abfrage per GET) der Host, und ist
  genau ein Weg konfiguriert, dieser. Kommt die Anfrage von einer Adresse ohne
  Zugangsweg, antwortet die Route mit 403 statt Optionen.
- Der Origin ist der Maßstab, weil ihn eine fremde Seite nicht fälschen kann; der
  Host schon.

### Einrichtung

- `scripts/fleet-deploy.sh --netz=netbird` nimmt einen Rechner über die
  NetBird-Adresse auf.
- `./setup.sh --netbird-url=<https-adresse>` trägt den Weg ein.
- [`zugang-netbird.md`](../zugang-netbird.md) beschreibt HTTPS-Proxy, Zertifikat
  und Policy.

## Verworfen

- **Alle Origins an die Prüfung übergeben** (die Bibliothek akzeptiert Listen):
  Die Optionen einer Registrierung brauchen genau eine rpId, und der gespeicherte
  Nachweis muss sagen, zu welcher er gehört.
- **Eine rpId für alle Wege:** Browser nehmen nur eine rpId, die zur jeweiligen
  Adresse passt; für zwei fremde Namen gibt es keine.
- **rpId vom Client mitgeben lassen:** Der Hub darf nur zwischen Wegen wählen, die
  in der Config stehen.
- **Ein Passkey je Geräte-Token, unabhängig von der Adresse:** Dann überschreibt
  die Registrierung auf der zweiten Adresse den Passkey der ersten.

## Folgen und Grenzen

- Auf jeder weiteren Adresse ist der Passkey neu zu registrieren — Browser
  speichern Token und Passkey je Adresse. Die Einstellungen zeigen den Stand der
  Adresse, unter der die App gerade offen ist.
- `enforceTailnetIdentity: true` verlangt den Tailscale-Kopf; über `netbird` und
  `https` kommt er nicht an, solche Anfragen bleiben bei 401. Eine Netz-Identität
  für NetBird ist nicht Teil dieser Entscheidung.
- Die Hub-Authentisierung ändert sich nicht: Token bleibt Pflicht, ein
  Zugangsweg erlaubt nichts.
- K7: Die rpId steht in der Zeile; der Starteintrag für den Altbestand ist
  wiederholbar und ändert nach dem ersten Start nichts mehr.
- Rückwärts läuft Migration 44 nicht: Die alte Fassung kann in der umgestellten
  Tabelle keinen Passkey mehr speichern.
- Beleg: `apps/hub/test/features/identity/`, `apps/hub/test/server.test.ts`
  (WebAuthn-Routen), `apps/hub/test/db-schema.test.ts` (Umbau ohne
  Datenverlust), `packages/core/test/platform/config.test.ts`.
