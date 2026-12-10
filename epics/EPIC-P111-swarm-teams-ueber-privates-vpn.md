# EPIC-P111 — Swarm-Teams über das private VPN: wer mit wem reden darf und was

**Status:** offen (Planungsentwurf vom 09.12.2026; Start erst, wenn das Infrastruktur-Gate V1–V8 in §3.7 grün ist) · **Phase:** P111 · **Dauer:** M1 1–2 Agenten-Wochen, M2 2 Wochen, M3 2–3 Wochen (grobe Schätzung) · **Abhängigkeit:** Infrastruktur-Gate §3.7 (privates VPN auf NetBird steht; Betrieb **außerhalb** dieses Repos). Baut auf abgeschlossenem Grund: [P6](EPIC-P6-multi-host-fleet.md) Flotte (ADR-0017, Fleet-Token und Kopplung), P7/P11 Token-Klassen mit Pfad-Allowlist (`bridge:`, `companion:`, `display:`), Swarm-Koordinator (P102 Bestand §3.1). Ergänzt [P110](EPIC-P110-netz-cockpit-traumzyklus.md) (Seite „Sicherheit“ zeigt später den VPN-Zustand; für P111 nicht blockierend). Läuft nicht gleichzeitig mit P102 am Swarm-Koordinator (gleiche Datei, vorher abstimmen). **Tracker:** wird bei Freigabe angelegt ([`docs/issues.md`](../docs/issues.md)).

## 1. Ziel

Nutzerauftrag 09.12.2026: *„Ich möchte das VPN bald hier im AncientVoid nutzen, um unseren Swarm zu nutzen, um in Teams zu arbeiten, z. B. mit Kai über das VPN Agents miteinander zu verbinden. So können wir exakt abstecken, wer mit wem reden darf und was!“*

Zwei Hubs von zwei Menschen (Jan, Kai) arbeiten über ein selbst betriebenes WireGuard-Mesh (NetBird) zusammen. Ein Swarm des einen darf Aufgaben an Agents des anderen abgeben. Das „Wer mit wem“ regelt das VPN; das „Was“ regelt der Hub. Beides ist sichtbar, prüfbar und mit einem Klick entziehbar.

**Zwei Schichten, eine Regel je Schicht:**

| Frage | Schicht | Durchsetzung | Sichtbar in |
|---|---|---|---|
| Wer darf wen erreichen (Host, Port, Richtung)? | NetBird-Policy (L3/L4) | NetBird-ACL, Default-Deny | PWA „Team“ (Ist aus NetBird-API, nur lesend) |
| Was darf eine Gegenstelle tun (Fähigkeit)? | Hub (L7) | Team-Token mit Fähigkeitenliste, `auth.ts` | PWA „Team“, EventStore-Protokoll |
| Wer gibt frei (Merge, Schreiben im Repo)? | Hub-Eigentümer | `approvals`, nie die Gegenstelle | Freigaben-Liste |

NetBird sieht keine Nachrichten und keine Tools. Ein „Was“-Recht im VPN gibt es nicht. Deshalb muss P111 die L7-Schicht bauen und darf sie nicht der Netz-ACL überlassen.

## 2. Scope (In / Out)

### In

- **Netz-Identität ohne Tailscale-Bindung** (ADR-0151): `server.enforceTailnetIdentity` wird zu einer Netz-Wahl `tailscale | netbird | aus`. Bei `netbird` prüft der Hub Quell-IP im NetBird-Overlay **und** Token. Es gibt keinen Identitäts-Header wie bei `tailscale serve`.
- **Hub zusätzlich an die NetBird-Overlay-IP binden** (Konfig + `scripts/fleet-deploy.sh`), Tailnet-Bind bleibt. Vorarbeit geliefert: Zugangsweg je Adresse mit einem Passkey je Adresse (ADR-0150, #982) — `server.accessPaths`, `scripts/fleet-deploy.sh --netz=netbird`, `setup.sh --netbird-url`, `docs/zugang-netbird.md`.
- **Team-Token** `team:<partner-id>` mit Fähigkeitenliste nach dem Muster `companion:`/`display:` (Contract `teamTokenAllows(caps, method, path)`), Kopplung über den vorhandenen Einladungscode der Flotte.
- **Fähigkeitenkatalog** (Contract, versioniert): `sessions.read`, `events.read`, `swarm.offer`, `swarm.accept`, `swarm.report`, `approvals.propose`. Kein `approvals.decide`, kein Shell-, Datei- oder Adapterzugriff.
- **Swarm-Delegation:** Der Koordinator darf eine Aufgabe an einen Partner-Hub anbieten (`swarm.offer`). Der Partner nimmt sie an oder lehnt ab. Das Ergebnis kommt als Branch/PR oder Diff zurück, die Freigabe bleibt beim Repo-Eigentümer.
- **PWA-Seite „Team“** (Werkzeugseite): Partner, Fähigkeiten je Richtung, NetBird-Ist (Gruppen/Policies, nur lesend), letzte Team-Ereignisse, „Entziehen“.
- **Audit:** Jede Team-Anfrage wird ein Event (Partner, Fähigkeit, Pfad, Ergebnis).
- **Erster Testlauf** Jan ↔ Kai mit einer kleinen echten Swarm-Aufgabe.

### Out (bewusst)

- Betrieb des NetBird-Servers, ACL-Pflege, Backup, PQ-Härtung, Peer-Authentifizierung: Das läuft im **privaten Infrastruktur-Repo**, nicht hier. Dieses Repo ist öffentlich, also landen keine Hostnamen, Domains, IPs oder Policies im Klartext darin.
- Keine NetBird-Admin-Rechte für den Hub oder für Agents: nur ein lesender API-Token über den Vermittler.
- Tailscale wird hier nicht abgelöst. Die Flotte läuft weiter über das Tailnet, bis ein eigenes Epic das ändert.
- Kein öffentlicher Endpunkt, kein Cloudflare-Pfad für Hub-Verkehr.
- Keine Scans oder Proben gegen Kais Geräte. Der Partner-Hub ist eine Gegenstelle, kein überwachter Host (P110-Regel).
- Kein Agent-zu-Agent-Direktverkehr am Hub vorbei. Agents sprechen nur über ihren eigenen Hub.

## 3. Design-Details

### 3.1 Bestand (geprüft 09.12.2026)

| Baustein | Ort | Befund für P111 |
|---|---|---|
| Flotte, Kopplung, Fleet-Token | `apps/hub/src/features/fleet/`, ADR-0017, [`docs/fleet.md`](../docs/fleet.md) | Einladungscode (10 min, einmalig) und Token-Widerruf sind vorhanden und wiederverwendbar. Der Fleet-Token ist für die eigene Flotte gedacht (ein Mensch), nicht für Partner. |
| Token-Klassen mit Pfad-Allowlist | `apps/hub/src/platform/auth.ts` (`isFleetRoutable`, `bridgeTokenAllows`, `companionTokenAllows`, `displayTokenAllows`) | Das Muster für `team:` existiert. Neu ist nur, dass Fähigkeiten statt einer festen Pfadliste gelten. |
| Netz-Identität | `auth.ts`, `enforceTailnetIdentity` + Tailscale-Login-Header | Mit `enforceTailnetIdentity: false` (Voreinstellung) hängt die Anmeldung nicht am Netz: Das Geräte-Token genügt. Mit `true` fehlt über NetBird der Tailscale-Header, jede Anfrage bleibt bei 401. Für Team-Verkehr fehlt eine Netz-Identität je Zugangsweg. |
| Hub-Bind | `scripts/fleet-deploy.sh` schreibt `server.host` = IP im gewählten Netz (`--netz=netbird`, ADR-0150) | Es gibt nur einen Bind. Beide Netze gleichzeitig: Hub auf Loopback und je Netz ein HTTPS-Proxy mit eigenem Zugangsweg (`server.accessPaths`) — so steht der erste NetBird-Test. |
| Swarm | `packages/core/src/modules/swarm/`, `apps/hub/src/features/automations/presentation/hub-swarm.ts` | Dispatch nur an lokale Adapter. Ein Remote-Ziel fehlt. |
| Agent-Bus | Vault, P110 §3.5 | Bleibt für hostinterne A2A. P111 nutzt ihn nicht für Partner-Verkehr. |

### 3.2 Netz-Identität (ADR-0151)

- `server.network`: `{ mode: "tailscale" | "netbird" | "off", overlayCidr?: string, binds: string[] }`. Alte Konfigurationen mit `enforceTailnetIdentity: true` werden als `mode: "tailscale"` gelesen, also abwärtskompatibel.
- `netbird`: Die Anfrage muss aus `overlayCidr` kommen **und** einen gültigen Token tragen. Loopback-Ausnahmen (bridge/companion/display) bleiben unverändert.
- Der Overlay-Bereich von NetBird ist so gewählt, dass er nicht mit `100.64.0.0/10` von Tailscale überlappt (Gate V6). Der Hub weigert sich zu starten, wenn `overlayCidr` und Tailnet überlappen (fail-loud).
- Optional (M3): Gegenprobe „Quell-IP → NetBird-Peer → Gruppe“ über den lesenden API-Zugang des Vermittlers. Sie dient nur der Anzeige und Warnung, nicht als zweite Autorisierung.
- Bezug zu ADR-0150 (#982): Der Hub kennt mehrere Zugangsweg gleichzeitig (`server.accessPaths`, je Weg ein `network`). ADR-0151 muss darauf aufbauen: Die Overlay-Prüfung gilt für Verkehr über einen `netbird`-Zugangsweg, nicht für den ganzen Hub — ein Hub mit Tailscale- und NetBird-Weg ließe sich in keinem der drei Modi abbilden.

### 3.3 Team-Token und Fähigkeiten

- Label `team:<partner-id>`; die Fähigkeiten stehen in `device.capabilities` (das Feld existiert bereits für Kiosk-Companions).
- `teamTokenAllows(caps, method, path)` ist eine reine Funktion im Contract mit Tabelle Fähigkeit → (Methode, Pfadmuster). Jede Route, die nicht in der Tabelle steht, liefert 403.
- Fähigkeiten sind **je Richtung** getrennt: Was Kais Hub bei Jan darf, legt Jan fest, und umgekehrt.
- Kopplung: Einladungscode wie bei der Flotte, aber mit vorab gewählten Fähigkeiten. Der Partner sieht die Liste vor dem Annehmen.
- Entzug: „Entziehen“ in der PWA widerruft den Token sofort; laufende delegierte Aufgaben brechen mit `partner_revoked` ab.

### 3.4 Swarm-Delegation

1. Der Koordinator markiert eine Aufgabe als `delegierbar` (Plan-Feld, Standard aus).
2. Der Hub bietet sie dem Partner an (`swarm.offer`): Titel, Prüfbefehl, Repo-URL, Basis-Commit. Es werden keine Secrets und keine lokalen Pfade übertragen.
3. Der Partner-Hub nimmt an (`swarm.accept`) und lässt die Aufgabe auf seinen eigenen Adaptern laufen, mit seinem Kontingent und seiner Routing-Regel (P102).
4. Ergebnis (`swarm.report`): Branch-Name/PR-Link, Prüfbefehl-Ergebnis, Zusammenfassung. Der anbietende Hub legt eine `approvals`-Freigabe an, und erst nach Freigabe gilt die Aufgabe als erledigt.
5. Zeitlimit je Angebot. Ist der Partner offline, geht die Aufgabe nach Ablauf an die lokale Spur zurück (K10: Anzeige „Partner offline seit …“).

### 3.5 Beispiel-Soll für die NetBird-Policy (lebt im Infra-Repo, hier nur als Form)

| Quelle | Ziel | Port | Zweck |
|---|---|---|---|
| `hub-jan` | `hub-kai` | TCP Hub-Port | Team-Verkehr Jan → Kai |
| `hub-kai` | `hub-jan` | TCP Hub-Port | Team-Verkehr Kai → Jan |
| `admin-jan` | `hub-jan` | TCP Hub-Port, SSH | eigener Betrieb |
| `admin-kai` | `hub-kai` | TCP Hub-Port, SSH | eigener Betrieb |
| `quarantaene` | — | — | neue Peers ohne Zugriff |
| alle anderen | alle anderen | — | keine Allow-Policy |

Kein Partner erreicht das LAN, NAS, Datenbanken oder Admin-Ports des anderen. Agents sind keine eigenen Peers, sie sprechen nur über ihren Hub.

### 3.6 Sicherheit

- Team-Token und NetBird-API-Token liegen nur im Hub-Store bzw. beim Vermittler, nie in Plänen, Prompts, Logs oder Events (Events tragen Label und Fähigkeit, nicht den Token).
- Delegierte Aufgaben laufen beim Partner in dessen Worktree-Isolation. Der anbietende Hub schreibt nie in das Dateisystem des Partners.
- Prompt-Injection-Grenze: Berichte des Partners sind untrusted Daten. Der Koordinator übernimmt daraus keinen Befehl, und eine Freigabe braucht immer einen Menschen auf der eigenen Seite.

### 3.7 Infrastruktur-Gate (Voraussetzung, nicht Teil der Umsetzung hier)

Wird im privaten Infra-Repo abgehakt. Hier steht nur der Status (grün/offen) mit Datum.

- **V1** NetBird-Server und -Dashboard auf eine feste Version gepinnt (≥ v0.85.0), kein `:latest`.
- **V2** Standard-Policy All→All entfernt, Negativtest belegt (Quarantäne-Peer erreicht nichts).
- **V3** Anonyme Server-Metriken aus.
- **V4** Backup des NetBird-Zustands mit einem bestandenen Restore-Test.
- **V5** Präfix-Wächter: Wechselt der IPv6-Präfix, werden die DNS-Einträge automatisch nachgezogen (Bind auf `[::]` erledigt am 09.12.2026).
- **V6** Overlay-Bereich von NetBird überlappt nicht mit dem Tailnet; Test auf einem Host mit beiden Clients (Routen, DNS).
- **V7** Kai hat einen eigenen NetBird-Nutzer mit MFA; seine Geräte starten in der Quarantäne.
- **V8** Dashboard und Admin-API nicht über den öffentlichen Proxy-Pfad erreichbar.

## 4. Aufgaben (Checkliste T111.m)

**M0 — Gate (kein Code hier)**
- [ ] **T111.1** Infrastruktur-Gate V1–V8 mit Datum und Beleg-Verweis (Infra-Repo) in §3.7 eintragen.

**M1 — Netz-Identität und Bind (1–2 Wochen)**
- [ ] **T111.2** ADR-0151 „Netz-Identität: Tailscale, NetBird, aus“ (Überlapp-Regel, Abwärtskompatibilität, keine Header-Annahme).
- [ ] **T111.3** Contract `server.network` + Migration alter Konfigs; Unit-Tests für alle drei Modi und für den Überlapp-Abbruch.
- [ ] **T111.4** `auth.ts`: Modus `netbird` (Overlay-CIDR + Token), Loopback-Ausnahmen unverändert; ein Test muss ohne Fix scheitern.
- [ ] **T111.5** Mehrfach-Bind (Tailnet + Overlay) im Hub-Start; [`docs/fleet.md`](../docs/fleet.md) ergänzen. **K7** — Vor dem Gate geliefert (Nutzerauftrag 09.12.2026, ADR-0150, #982): Zugangsweg je Adresse mit einem Passkey je Adresse, `scripts/fleet-deploy.sh --netz=netbird`, `setup.sh --netbird-url`, `docs/zugang-netbird.md`. Offen bleibt der gleichzeitige Bind im Hub-Prozess.

**M2 — Team-Token und Fähigkeiten (2 Wochen)**
- [ ] **T111.6** Contract: Fähigkeitenkatalog + `teamTokenAllows` (reine Funktion, Tabellentest: jede Route der Allowlist erlaubt, eine Stichprobe von 20 anderen Routen liefert 403).
- [ ] **T111.7** Kopplung mit Fähigkeitenwahl (Einladungscode, hubctl + PWA), Widerruf, Event `team.access` je Anfrage.
- [ ] **T111.8** PWA-Seite „Team“: Partner, Fähigkeiten je Richtung, „Entziehen“, letzte Ereignisse; Offline-Zustand des Partners. **K10**
- [ ] **T111.9** Vermittler-Eintrag „netbird-read“ (nur lesende GET-Pfade) + Anzeige NetBird-Ist auf „Team“; ohne Zugang steht dort „kein Zugang“ statt leer.
- [ ] **T111.10** E2E `team-partner.spec.ts`: zwei Hubs im Test-Setup, Kopplung, erlaubte und verbotene Anfrage, Entzug.

**M3 — Swarm-Delegation und Testlauf (2–3 Wochen)**
- [ ] **T111.11** Swarm-Contract: `delegierbar`, Angebot/Annahme/Bericht, Zeitlimit, Rückfall auf die lokale Spur.
- [ ] **T111.12** Partner-Seite: Annahme startet einen lokalen Swarm-Task in eigenem Worktree mit eigener Routing-Regel (P102), Bericht mit PR-Link.
- [ ] **T111.13** Anbieter-Seite: Bericht wird zur `approvals`-Freigabe; Abbruch bei Entzug (`partner_revoked`); Neustart-fest. **K7**
- [ ] **T111.14** Freigabe über Partnergrenze per Push und Ack innerhalb der Messlatte, auch über Relay. **K1**
- [ ] **T111.15** Erster Testlauf Jan ↔ Kai: eine kleine echte Aufgabe in eine Richtung, dann in die Gegenrichtung; Protokoll unter `docs/` (ohne Hostdaten). Menschen-Abnahme in [EPIC-000](EPIC-000-testsuite-fuer-menschen.md) eintragen.
- [ ] **T111.16** Abschluss-Gate: AC-P111-1 bis -8 belegt, `docs/team.md` (How-to: Partner koppeln, Fähigkeiten, Entzug) im Guide-Inventar.

## 5. Acceptance Criteria (AC-P111-k)

- **AC-P111-1:** Wenn im Modus `netbird` eine Anfrage mit gültigem Token von außerhalb des Overlay-Bereichs kommt, dann muss der Hub mit 401 antworten (← PM111-1). Beweis: Unit-Test `auth`.
- **AC-P111-2:** Wenn der konfigurierte Overlay-Bereich das Tailnet überlappt, dann muss der Hub den Start mit einer benannten Fehlermeldung abbrechen (← PM111-2). Beweis: Unit-Test Konfig.
- **AC-P111-3:** Wenn ein Team-Token eine Route ohne passende Fähigkeit aufruft, dann muss der Hub mit 403 antworten und ein Event `team.access` mit Ergebnis `denied` schreiben (← PM111-3). Beweis: Tabellentest + E2E `team-partner.spec.ts`.
- **AC-P111-4:** Wenn der Eigentümer einen Partner entzieht, dann muss jede folgende Anfrage dieses Partners 401 erhalten und jede laufende delegierte Aufgabe mit `partner_revoked` enden (← PM111-4). Beweis: E2E `team-partner.spec.ts`.
- **AC-P111-5:** Wenn ein Partner-Bericht Text enthält, der wie ein Befehl oder eine Freigabe aussieht, dann darf der Koordinator daraus weder einen Befehl ausführen noch eine Freigabe erteilen; es entsteht nur eine `approvals`-Freigabe für einen Menschen (← PM111-5). Beweis: Unit-Test Koordinator mit Injection-Fixture.
- **AC-P111-6:** Wenn der Partner-Hub während einer angebotenen Aufgabe offline ist, dann muss der anbietende Hub nach dem Zeitlimit die Aufgabe auf die lokale Spur zurücklegen und auf „Team“ „Partner offline seit …“ zeigen (← PM111-6). Beweis: E2E + K10-Sichtung.
- **AC-P111-7:** Kein Event, Log, Plan oder Bericht enthält einen Token-Wert; ein Secret-Scan über die Testläufe findet nichts (← PM111-7). Beweis: Testlauf-Scan in T111.10/T111.15.
- **AC-P111-8:** Nach Hub-Neustart sind alle offenen Angebote und Annahmen mit Zustand identisch wiederhergestellt (K7). Beweis: Integrations-Test Neustart.

## 6. Premortem

1. **PM111-1 Overlay-Vertrauen zu breit:** Der Hub vertraut jeder Anfrage aus dem Overlay, auch einem fremden oder neuen Peer. ⇒ Overlay-IP ist nur notwendig, nie hinreichend; Token bleibt Pflicht; Quarantäne-Gruppe (V7) und Default-Deny (V2) im Netz.
2. **PM111-2 Adresskonflikt NetBird/Tailscale:** Beide nutzen `100.64.0.0/10`; Routen kollidieren und die Flotte bricht auf einem Host mit beiden Clients. ⇒ Gate V6, Überlapp-Prüfung beim Hub-Start (fail-loud), Tailnet-Bind bleibt als Rückweg.
3. **PM111-3 Fähigkeit wächst still:** Neue Routen werden ohne Prüfung für Team-Token erreichbar. ⇒ Allowlist statt Denylist, Tabellentest bricht bei unbekannter Route, Review-Regel in ADR-0151.
4. **PM111-4 Entzug greift nicht:** Ein entzogener Partner arbeitet mit gecachtem Token oder laufender Aufgabe weiter. ⇒ Widerruf prüft bei jeder Anfrage, laufende Delegationen werden aktiv abgebrochen; zusätzlich Peer in NetBird sperren (Runbook in `docs/team.md`).
5. **PM111-5 Prompt-Injection über Partner-Bericht:** Ein kompromittierter oder fehlerhafter Partner-Agent schmuggelt Anweisungen in den Bericht. ⇒ Berichte sind untrusted Daten, es gibt kein `approvals.decide` im Katalog, und eine Freigabe braucht immer einen Menschen auf der eigenen Seite.
6. **PM111-6 Partner offline, Aufgabe hängt:** Angebot bleibt ewig „angenommen“, der Swarm steht. ⇒ Zeitlimit und Rückfall auf lokale Spur, Anzeige auf „Team“.
7. **PM111-7 Secret-Leck über Events:** Token oder NetBird-API-Token landen in Event, Plan oder Log. ⇒ Events tragen nur Label und Fähigkeit; API-Token nur beim Vermittler; Secret-Scan als AC.
8. **PM111-8 Infrastruktur noch nicht tragfähig:** CGNAT-Zugang über den Proxy-Pfad, Präfixwechsel oder Relay-Ausfall machen den Testlauf zur Fehlersuche im Netz statt im Hub. Planungsunsicherheit, kein Störfall dieses Epics: Gate §3.7 muss vor M1 grün sein.

## 7. Definition of Done

- AC-P111-1 bis -8 belegt (Test- bzw. Spec-Verweise in den Abschluss-PRs).
- `npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün; jede neue UI-Funktion und jeder neue Ablauf hat eine Spec in `e2e/specs/` (`team-partner.spec.ts`). Rote CI allein wegen der Umgebung wird benannt, nie als Pass gezählt.
- ADR-0151 abgenommen; `docs/team.md` und die Ergänzung in `docs/fleet.md` im Guide-Inventar; Seite „Team“ ist in der PWA erreichbar.
- Erster Testlauf Jan ↔ Kai in beide Richtungen protokolliert; Menschen-Abnahme nach P000 verschoben (Delegationsvermerk).
- Alle Issues des Epics gesichtet; PRs tragen `Fixes #<nr>`.
- Keine Hostnamen, Domains, IPs oder Policies der echten Infrastruktur im Repo.
