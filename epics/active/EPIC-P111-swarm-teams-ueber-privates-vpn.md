# EPIC-P111 — Team-Sessions über das private VPN: eigenes Netz, Partner-Netze, sichtbar verwaltet

**Status:** offen (Planungsentwurf 09.12.2026, überarbeitet 13.12.2026 nach Nutzerauftrag; Start M1 nach Infrastruktur-Gate §3.8) · **Phase:** P111 · **Dauer:** M1 1–2 Agenten-Wochen, M2 2–3 Wochen, M3 2 Wochen (grobe Schätzung, ohne die P83-Anteile) · **Abhängigkeit:** Infrastruktur-Gate §3.8 (NetBird läuft; Betrieb **außerhalb** dieses Repos). Baut auf: [P83](EPIC-P83-team-kollaboration.md) Team-Verbindung (ADR-0118, ADR-0119; T83.0–T83.3 fertig), ADR-0150 Zugangswege (#982), ADR-0139 Vermittler, [P6](EPIC-P6-multi-host-fleet.md) Flotte, Swarm-Koordinator (P102). **Tracker:** wird bei Freigabe angelegt ([`docs/issues.md`](../docs/issues.md)).

## 1. Ziel

Nutzerauftrag 09.12.2026: *„Ich möchte das VPN bald hier im AncientVoid nutzen, um unseren Swarm zu nutzen, um in Teams zu arbeiten, z. B. mit Kai über das VPN Agents miteinander zu verbinden. So können wir exakt abstecken, wer mit wem reden darf und was!“*

Präzisiert 13.12.2026: *„Innerhalb meines aktuellen Netzwerks alles erlauben, also ja auch SSH. Ich möchte außerdem die Möglichkeit haben, skalierbar und automatisch neue VPN-Verbindungen aufsetzen zu können. […] Wenn ich z. B. mit Kai oder mehreren Maschinen von mir gemeinsam an einer Aufgabe in einer Session arbeiten möchte, möchte ich eine saubere Verbindung zu seinem AncientVoid-Hub über unser VPN haben, sodass unsere Agents über A2A sauber kommunizieren können und Kai und ich alles transparent mitlesen können. Es muss aber sicher über unser VPN laufen, mit eigenen Regeln, neben unserem eigenen Netz (mehrere Verbindungen müssen parallel möglich sein!). Das Ganze muss sichtbar im AncientVoid verwaltbar sein, wenn man eine neue Teams-/Swarm-Session startet.“*

Daraus folgen fünf Anforderungen:

| # | Anforderung | Wo sie gelöst wird |
|---|---|---|
| A1 | **Eigenes Netz:** Alle eigenen Geräte erreichen sich vollständig (alle Ports, auch SSH). | NetBird-Gruppe „eigene Geräte“, eine Allow-All-Policy nur innerhalb dieser Gruppe (Infra, Gate V9). |
| A2 | **Partner-Netze parallel und getrennt:** je Team eine eigene Netzzone; Partner erreichen nur den Team-Port der beteiligten Hubs, nie das eigene Netz, nie andere Teams. | NetBird je Team: Gruppe + Policy, automatisch angelegt (§3.3). |
| A3 | **Automatisch und skalierbar:** Eine neue Team-Verbindung entsteht aus der PWA heraus, ohne Dashboard-Handarbeit, und wird beim Ende wieder abgebaut. | Neue Vermittler-Regelart `netbird-team` mit fester Operationsliste (ADR-0152), Assistent in der PWA (§3.5). |
| A4 | **A2A mit Mitlesen:** Agents beider Hubs sprechen miteinander, beide Menschen sehen jede Nachricht. | Kein eigener Kanal: A2A läuft über die P83-Team-Verbindung (signierte Ereignisse, ADR-0119), sichtbar in der geteilten Session (T83.14). P111 liefert nur das Netz darunter. |
| A5 | **Sichtbar verwaltbar beim Session-Start:** Partner wählen/einladen, Netz-Ist sehen, entziehen. | Schritt „Team“ im Dialog „Neue Session“ und Seite „Team“ (§3.5). |

**Drei Schichten, je eine Regel:**

| Frage | Schicht | Durchsetzung |
|---|---|---|
| Wer erreicht wen (Gerät, Port)? | NetBird-Policy (L3/L4), Default-Deny | NetBird; angelegt über den Vermittler, nie direkt vom Hub |
| Wer ist die Gegenstelle wirklich? | P83-Team-Verbindung | TLS 1.3 beidseitig mit gepinnten Zertifikaten, `instanceId` (ADR-0118) |
| Was darf die Gegenstelle und ihr Agent? | Hub (L7) | Rollen, Aufgabenzustände, Agentengrenze, Freigaben beim Repo-Eigentümer (ADR-0119) |

Das VPN ist die äußere Hülle, nie die einzige Grenze: Ein Peer im richtigen NetBird-Netz ohne gültigen Pin erreicht nichts, und ein gültiger Pin über das falsche Netz auch nicht.

## 2. Scope (In / Out)

### In

- **Team-Netz je Team:** NetBird-Gruppe `av-team-<teamKurz>` und Policy `av-team-<teamKurz>` (nur TCP `team.listen`-Port, beidseitig, nur zwischen Mitgliedern dieser Gruppe). Ein Hub kann in mehreren Team-Gruppen sein; Teams sehen sich gegenseitig nicht.
- **Bereitstellung über den Vermittler** (ADR-0152): neue Regelart `netbird-team` mit fester Liste erlaubter Operationen und Namensbindung an das Präfix `av-team-`. Hub und Agents bekommen nie den NetBird-Token, und der Vermittler kann nichts außerhalb des Präfixes ändern, insbesondere nicht die Gruppe „eigene Geräte“.
- **Einladung in einem Stück:** Die P83-Einladung (`avteam1.…`) wird um einen Einmal-Beitrittsschlüssel für NetBird erweitert (einmal nutzbar, kurze Laufzeit, landet automatisch in `av-team-<teamKurz>`, nie in „eigene Geräte“). Der Partner tritt mit einem Schritt bei (`hubctl team join` bzw. PWA): NetBird beitreten, dann P83-Kopplung mit Code-Vergleich.
- **Team-Port auf der Overlay-Adresse:** `team.listen` an die NetBird-Adresse des Hubs binden (ADR-0118 §3 erlaubt RFC 1918 und `fc00::/7` schon). Fehlt das Overlay-Interface beim Start, bleibt der Team-Server sichtbar „wartet auf VPN“ und startet nach, statt auf eine andere Adresse auszuweichen.
- **Netz-Identität je Zugangsweg** (ADR-0151, auf ADR-0150): Für eigene Geräte, die die Hub-API über NetBird nutzen, prüft der Hub Overlay-Herkunft **und** Token. Das betrifft nur den Zugangsweg `netbird`, nicht den ganzen Hub.
- **PWA:** Schritt „Team“ im Dialog „Neue Session“ (vorhandenen Partner wählen oder neu einladen) und Seite „Team“ mit Netz-Ist je Team (Gruppe, Policy, Peer online, letzte Verbindung), Kopplungszustand aus P83 und „Entziehen“.
- **Entzug in beiden Schichten:** P83-Widerruf (fail-closed, ADR-0118 §9) zuerst, danach Team-Gruppe und Policy über den Vermittler löschen. Schlägt der Netzteil fehl, bleibt der Entzug wirksam und die Seite zeigt „Netz-Reste aufräumen“.
- **Audit:** Jede Netz-Operation wird ein Event (`team.net.*`: Team, Operation, Ergebnis; nie Schlüsselwerte).

### Out (bewusst)

- **Eigener A2A-Kanal neben P83:** Es gibt keinen zweiten Weg (kein `team:`-Token auf `/api`, kein Agent-Bus über Hubgrenzen). A2A, Chat, Aufgaben und geteilte Session sind P83 (T83.4–T83.14). Der frühere Plan mit Team-Token und Fähigkeitenkatalog entfällt, denn er hätte P83 als zweite Vertrauensdomäne verdoppelt.
- Betrieb des NetBird-Servers, die Policy „eigene Geräte“, Backup, PQ-Härtung, MFA: **privates Infrastruktur-Repo**. Dieses Repo ist öffentlich: keine Hostnamen, Domains, IPs oder echten Policies.
- Kein NetBird-Admin-Token beim Hub oder bei Agents. Kein Zugriff des Vermittlers auf Objekte ohne Präfix `av-team-`.
- Tailscale wird nicht abgelöst; die eigene Flotte läuft weiter wie bisher (ADR-0150-Zugangswege).
- Kein öffentlicher Endpunkt, kein Cloudflare-Pfad für Hub- oder Team-Verkehr.
- Keine Scans oder Proben gegen Geräte des Partners (P110-Regel).
- Partner-Hubs auf einem **fremden** NetBird-Server (Föderation zweier Server): später, eigenes Epic. Hier treten Partner dem eigenen Server als Nutzer bei.

## 3. Design-Details

### 3.1 Bestand (geprüft 13.12.2026)

| Baustein | Ort | Befund |
|---|---|---|
| Team-Verbindung, Kopplung | `packages/contracts/src/team/` (`envelope`, `identity`, `pairing`), `apps/hub/src/features/team/`, `apps/pwa/src/features/team/`, ADR-0118 | Instanz, Listener/Dialer, Adressprüfung, Pins, Kopplung über PWA und `hubctl` fertig (T83.0–T83.3). Journal/Umschlag begonnen (T83.4 S1/S2). |
| Aufgaben, Agentengrenze, geteilte Session | ADR-0119, T83.6/T83.8/T83.14 | Entschieden, nicht gebaut. Trägt A4. |
| Zugangswege | ADR-0150, `server.accessPaths`, `apps/hub/src/features/identity/infrastructure/config-access-paths.ts` | Hub unter mehreren Adressen, ein Passkey je Adresse; NetBird-Zugang für eigene Geräte läuft über einen Proxy auf der Overlay-Adresse. |
| Vermittler | `apps/broker/`, ADR-0139 | HTTP-Regeln kennen nur Pfadanfänge, keine Methoden und keine Inhaltsprüfung. Ein NetBird-Token darüber wäre faktisch Admin → neue Regelart nötig (ADR-0152). |
| Netz-Identität | Hub-Auth, `enforceTailnetIdentity` | Mit `true` fehlt über NetBird der Tailscale-Header → 401. Für den Zugangsweg `netbird` fehlt eine eigene Prüfung (ADR-0151). |

### 3.2 Netzmodell (Soll; die echten Policies leben im Infra-Repo)

| Quelle | Ziel | Was | Angelegt von |
|---|---|---|---|
| eigene Geräte | eigene Geräte | alles (alle Protokolle und Ports, auch SSH) | Mensch, einmalig im Dashboard (V9) |
| `av-team-<x>` | `av-team-<x>` | nur TCP Team-Port | Vermittler `netbird-team` |
| Quarantäne (neue Peers, neue Nutzer) | — | nichts | Mensch, einmalig (V7) |
| alle anderen | alle anderen | nichts (keine Default-Policy) | — |

Der eigene Hub tritt einer Team-Gruppe **zusätzlich** bei; er bleibt in „eigene Geräte“. Der Partner-Hub ist nur in `av-team-<x>`. Damit erreicht der Partner von allen eigenen Geräten genau den Team-Port des eigenen Hubs. Eigene Maschinen in einer Team-Session brauchen kein Team-Netz: Sie sind schon im eigenen Netz und koppeln über die Flotte bzw. P83.

Mehrere Teams parallel: Jede Gruppe hat ihre eigene Policy. Ein Hub in `av-team-a` und `av-team-b` ist für beide erreichbar, aber Mitglieder von a erreichen keine Mitglieder von b. Die L7-Trennung je `teamId` (ADR-0119) bleibt trotzdem Pflicht, denn auf Netzebene teilen sich beide Teams denselben Team-Port.

### 3.3 Bereitstellung (ADR-0152)

Der Vermittler erhält eine Regelart `netbird-team` (statt `http`). Sie kennt genau diese Operationen und prüft jede vor dem Weiterreichen:

| Operation | NetBird-Wirkung | Prüfung im Vermittler |
|---|---|---|
| `team.create(teamKurz)` | Gruppe + Policy anlegen | Name = `av-team-` + `[a-z0-9-]{3,24}`; Policy nur TCP, nur der konfigurierte Team-Port, Quelle = Ziel = diese Gruppe |
| `team.invite(teamKurz)` | Beitrittsschlüssel anlegen | einmal nutzbar, Laufzeit ≤ 1 h, Auto-Gruppe nur `av-team-<teamKurz>`, nicht flüchtig |
| `team.addHub(teamKurz)` | eigenen Hub-Peer der Gruppe hinzufügen | Peer = der in der Regel fest eingetragene eigene Hub, nichts anderes |
| `team.status(teamKurz)` | Gruppe, Policy, Peers lesen | nur Objekte mit Präfix; Antwort gekürzt auf Name, Online, letzte Verbindung |
| `team.delete(teamKurz)` | Policy, Gruppe, offene Schlüssel, Partner-Peers der Gruppe löschen | nur Peers, die ausschließlich in dieser Gruppe sind |

Alles andere lehnt der Vermittler ab, und kein Pfad wird durchgereicht. Der NetBird-Token gehört einem eigenen Dienstnutzer. Die kleinste NetBird-Rolle, die Gruppen, Policies und Schlüssel anlegen kann, wird in T111.5 geprüft; die eigentliche Grenze ist die Operationsliste im Vermittler, nicht die Rolle.

Die Admin-API von NetBird ist von außen gesperrt (V8). Der Vermittler erreicht sie nur über den LAN-Weg (Gate V10).

### 3.4 Ablauf „Neue Team-Session“

1. **Session anlegen** (PWA „Neue Session“ → Schritt „Team“): „nur ich“ (Standard), „eigene Geräte“ (Flotte) oder „mit Partner“.
2. **Partner vorhanden** (gekoppelt, Team existiert): Netz-Ist prüfen (`team.status`), Session als P83-Team-Session anlegen (T83.14). Ist der Partner offline, steht dort „Partner offline seit …“ (K10) und die Session startet trotzdem lokal.
3. **Partner neu:** `team.create` + `team.addHub` + `team.invite`, danach P83-Einladung mit eingebettetem Beitrittsschlüssel. Die PWA zeigt den Text einmal zum Kopieren; gespeichert wird nur der Hash, nie der Schlüssel.
4. **Partner tritt bei:** `hubctl team join <einladung>` (oder PWA): NetBird-Beitritt mit dem Schlüssel, warten auf Overlay-Adresse, dann P83-Kopplung mit beidseitigem Code-Vergleich (ADR-0118 §7). Erst danach fließen Daten.
5. **Arbeit:** Agents beider Seiten tauschen Nachrichten und Aufgaben über die Team-Verbindung (ADR-0119). Jede Nachricht ist ein signiertes Ereignis im Team-Journal, und beide PWAs zeigen dieselbe Spur (T83.14 „verfolgen“, später „steuern“).
6. **Ende / Entzug:** „Team beenden“ oder „Entziehen“: P83-Widerruf, dann `team.delete`. Ein Team bleibt über Sessions hinweg bestehen, bis jemand es beendet. Eine Session allein baut das Netz nicht ab.

### 3.5 PWA

- **Dialog „Neue Session“:** Schritt „Team“ mit den drei Optionen aus §3.4. Ohne Vermittler-Regel `netbird-team` ist „Partner neu einladen“ ausgegraut und erklärt, was fehlt (K10, kein stiller Ausfall).
- **Seite „Team“:** je Team eine Karte mit Mitgliedern, Kopplungszustand (P83), Netz-Ist (Gruppe/Policy vorhanden, Peer online, letzte Verbindung), Sessions, „Einladen“, „Entziehen“. Netz-Reste nach fehlgeschlagenem Abbau werden rot mit „Aufräumen“ gezeigt.
- Keine Schlüsselwerte in der UI außer dem einmaligen Einladungstext.

### 3.6 Netz-Identität (ADR-0151)

- Je Zugangsweg (`server.accessPaths`, ADR-0150) ein `network`: `tailscale | netbird | off`, bei `netbird` mit `overlayCidr`.
- `netbird`: Anfrage über diesen Weg muss aus dem Overlay kommen **und** ein gültiges Token tragen. Andere Wege unverändert.
- Overlay überlappt Tailnet → Startabbruch mit benannter Meldung.
- Gilt für die Hub-API (eigene Geräte). Der Team-Port hat seine eigene Prüfung (ADR-0118 §3/§4).

### 3.7 Sicherheit

- **Eigenes Netz bleibt unerreichbar für Partner:** Der Vermittler kann „eigene Geräte“ weder lesen noch ändern, und Beitrittsschlüssel landen nur in `av-team-*`. Ein Test belegt, dass `team.invite` keinen Schlüssel mit anderer Auto-Gruppe erzeugen kann.
- **Kompromittierter Hub oder Agent:** Er kann über den Vermittler höchstens Team-Netze anlegen oder löschen, also Verfügbarkeit stören, aber sich keinen Zugang zum eigenen Netz verschaffen. Netz-Operationen von Agents sind `approve` (Mensch bestätigt), die von Menschen `allow`.
- **Einladung abgefangen:** Der Beitrittsschlüssel allein bringt nur in die Team-Gruppe, und dort hilft er ohne P83-Kopplung mit Code-Vergleich nichts. Er ist einmal nutzbar und läuft nach ≤ 1 h ab.
- **Prompt-Injection über den Partner:** Alles vom Partner ist untrusted Daten (ADR-0119 Agentengrenze, `teamTaint`). Freigaben bleiben beim Menschen auf der eigenen Seite.
- **Secrets:** NetBird-Token nur beim Vermittler; Beitrittsschlüssel nur im einmaligen Einladungstext; Events tragen Team, Operation, Ergebnis.

### 3.8 Infrastruktur-Gate (Voraussetzung, abgehakt im Infra-Repo; hier nur Status)

- **V1** NetBird-Server und Dashboard fest gepinnt (≥ v0.85.0). — grün (13.12.2026, v0.85.1)
- **V2** Default-Policy All→All entfernt, Negativtest (Quarantäne-Peer erreicht nichts). — umgesetzt (14.12.2026, Mensch im Dashboard; eigene Geräte erreichen sich danach weiter). Negativtest mit einem Quarantäne-Peer offen → T111.4.
- **V3** Anonyme Server-Metriken aus. — grün
- **V4** Backup des NetBird-Zustands mit bestandenem Restore-Test. — teilweise (tägliches Backup läuft; Restore-Test offen)
- **V5** Präfix-Wächter für die IPv6-DNS-Einträge. — grün
- **V6** Overlay überlappt nicht mit dem Tailnet. — grün
- **V7** Partner bekommen eigene NetBird-Nutzer mit MFA, neue Peers und Nutzer starten in der Quarantäne. — Quarantäne eingerichtet (14.12.2026, Mensch); Partner-Nutzer mit MFA entsteht erst beim ersten Partner. Nachtrag 29.12.2026: Der erste Partner ist eingeladen und hat auf Entscheidung des Menschen die Rolle Network Admin. Diese Rolle verwaltet die Zugriffsregeln des ganzen Kontos, nicht nur die der eigenen Gruppe; die Trennung der Geräte ist damit für diesen Partner eine Vertrauens-, keine technische Grenze. MFA-Stand ungeprüft.
- **V8** Dashboard und Admin-API nicht über den öffentlichen Pfad erreichbar. — grün (13.12.2026: von außen nur Steuerkanal, Relay und Anmeldung)
- **V9** Gruppe „eigene Geräte“ mit Allow-All nur innerhalb der Gruppe; Partner nie darin. — grün (14.12.2026; geprüft über das Overlay: Ping zwischen allen drei eigenen Geräten, SSH und Hub-Port erreichbar).
- **V10** Dienstnutzer mit Token für `netbird-team`, Admin-API für den Vermittler nur über das LAN erreichbar. — offen (M2-Voraussetzung, nicht M1)

Stand 29.12.2026. Die P83-Einstellungen zeigen gekoppelten Partner, Zeitpunkt und
Fingerprint (`team-pairing.spec.ts`). Das ist kein Netzbeleg. V2, V4, V7 und V10
sind nicht vollständig nachgewiesen. Der Vermittler listet keine Regel `netbird-team`.
M1 und M2 bleiben gesperrt.

## 4. Aufgaben (Checkliste T111.m)

**M1 — Netz unter P83 (Gate V1–V9):**
- [ ] **T111.1** Gate V1–V9 mit Datum und Beleg-Verweis (Infra-Repo) in §3.8 eintragen.
- [ ] **T111.2** ADR-0151 „Netz-Identität je Zugangsweg“; Contract je `accessPaths`-Eintrag `network`; Unit-Tests für drei Modi und Überlapp-Abbruch; ein Test muss ohne Fix scheitern.
- [ ] **T111.3** `team.listen` auf der Overlay-Adresse: Zustand „wartet auf VPN“, Nachstart, kein Ausweichen auf andere Adressen. Integrations-Test mit fehlendem und spät erscheinendem Interface. **K7/K10**
- [ ] **T111.4** Handbetrieb belegen: zwei Hubs, Team-Gruppe von Hand angelegt, P83-Kopplung über das Overlay; Negativtest „Quarantäne-Peer erreicht nichts“ (V2) und Negativtest „Partner erreicht SSH/Hub-API/LAN des anderen nicht“. Protokoll ohne Hostdaten.

**M2 — automatische Bereitstellung (Gate V10):**
- [ ] **T111.5** ADR-0152 abnehmen; kleinste NetBird-Rolle für den Dienstnutzer prüfen und eintragen.
- [ ] **T111.6** Vermittler-Regelart `netbird-team` mit den fünf Operationen aus §3.3. Tabellentest: jede Operation mit gültigen Daten erlaubt; falsches Präfix, andere Auto-Gruppe, zu lange Laufzeit, fremder Peer, jede andere Methode/jeder andere Pfad → abgelehnt. Fake-NetBird im Test, kein echter Server.
- [ ] **T111.7** Hub-Client für `netbird-team` (Port im Team-Modul, Adapter über den Vermittler), Events `team.net.*`, Policy `team.net.*`: agent = approve, human = allow.
- [ ] **T111.8** Einladung mit eingebettetem Beitrittsschlüssel (Contract-Erweiterung von `pairing`, additiv, alte Einladungen bleiben gültig) und `hubctl team join` (NetBird-Beitritt → Overlay abwarten → Kopplung). **K1**
- [ ] **T111.9** Entzug in beiden Schichten: Reihenfolge P83 zuerst, dann `team.delete`; Fehler im Netzteil lässt den Entzug wirksam und zeigt „Aufräumen“. **K7**

**M3 — sichtbar verwalten:**
- [ ] **T111.10** PWA Schritt „Team“ im Dialog „Neue Session“ (§3.4/§3.5), mit Zustand ohne Vermittler-Regel. **K10**
- [ ] **T111.11** PWA Seite „Team“: Karten je Team mit Netz-Ist, Kopplung, Sessions, Einladen, Entziehen, Aufräumen.
- [ ] **T111.12** E2E `team-netz.spec.ts`: zwei Hubs, Fake-NetBird hinter dem Vermittler, Einladen → Beitreten → Kopplung → Session → Entziehen; zwei Teams parallel, die sich nicht erreichen.
- [ ] **T111.13** Erster Echtlauf mit Kai: Team anlegen, Kai tritt bei, gemeinsame Session (sobald T83.14 da ist), Entzug, Neuanlage. Protokoll unter `docs/` ohne Hostdaten; → nach P000 verschoben (T000.78).
- [ ] **T111.14** Abschluss: AC-P111-1 bis -9 belegt; `docs/team.md` (How-to: Team anlegen, Partner einladen, entziehen; was der Mensch einmalig im Dashboard tut) im Guide-Inventar; `docs/zugang-netbird.md` verweist darauf.

Reihenfolge: T111.1 → T111.2/T111.3 → T111.4 → T111.5 → T111.6 → T111.7 → T111.8/T111.9 → T111.10/T111.11 → T111.12 → T111.13 → T111.14. A4 (A2A mit Mitlesen) ist erst mit P83 T83.4–T83.8 und T83.14 vollständig; P111 blockiert diese nicht und wartet nicht auf sie, außer bei T111.13.

## 5. Acceptance Criteria (AC-P111-k)

- **AC-P111-1:** Wenn über einen Zugangsweg `netbird` eine Anfrage mit gültigem Token von außerhalb des Overlays kommt, dann muss der Hub mit 401 antworten (← PM111-1). Beweis: Unit-Test.
- **AC-P111-2:** Wenn der Overlay-Bereich das Tailnet überlappt, dann muss der Hub den Start mit benannter Meldung abbrechen (← PM111-2). Beweis: Unit-Test Konfig.
- **AC-P111-3:** Wenn der Vermittler eine `netbird-team`-Anfrage erhält, die ein Objekt ohne Präfix `av-team-` berührt, eine andere Auto-Gruppe setzt, eine Laufzeit über 1 h verlangt oder keine der fünf Operationen ist, dann muss er ablehnen, ohne NetBird zu kontaktieren (← PM111-3). Beweis: Tabellentest T111.6.
- **AC-P111-4:** Wenn zwei Teams parallel bestehen, dann darf ein Mitglied des einen kein Mitglied des anderen erreichen, und keines erreicht ein Gerät aus „eigene Geräte“ außer dem Team-Port des eigenen Hubs (← PM111-4). Beweis: Policy-Prüfung in T111.12 gegen den Fake, Negativtest im Echtlauf T111.4/T111.13.
- **AC-P111-5:** Wenn ein Team entzogen wird, dann muss jede folgende Nachricht des Partners abgelehnt werden (`revoked`), auch wenn `team.delete` fehlschlägt; die Seite zeigt dann „Aufräumen“ (← PM111-5). Beweis: E2E T111.12 mit Fehler-Fake.
- **AC-P111-6:** Wenn das Overlay-Interface beim Hub-Start fehlt, dann muss der Team-Server „wartet auf VPN“ zeigen und nach dessen Erscheinen ohne Neustart lauschen; er bindet nie an eine andere Adresse (← PM111-6). Beweis: Integrations-Test T111.3.
- **AC-P111-7:** Wenn der Hub Teamdaten verarbeitet, dann darf kein Event, Log, Plan, Bericht oder Snapshot einen NetBird-Token oder Beitrittsschlüssel enthalten. Ein Secret-Scan über die Testläufe findet nichts (← PM111-7). Beweis: Scan in T111.12/T111.13.
- **AC-P111-8:** Wenn ein Agent eine Netz-Operation anstößt, dann muss eine Freigabe für einen Menschen entstehen, und ohne sie passiert nichts (← PM111-8). Beweis: Unit-Test Policy + E2E.
- **AC-P111-9:** Wenn die Vermittler-Regel `netbird-team` fehlt, dann zeigt der Dialog „Neue Session“ „Partner neu einladen“ ausgegraut mit Begründung, und lokale sowie Flotten-Sessions funktionieren unverändert (← PM111-9). Beweis: E2E.

## 6. Premortem

1. **PM111-1 Overlay-Vertrauen zu breit:** Der Hub vertraut jeder Anfrage aus dem Overlay. ⇒ Overlay ist notwendig, nie hinreichend; Token bzw. Pin bleibt Pflicht.
2. **PM111-2 Adresskonflikt NetBird/Tailscale:** ⇒ Gate V6, Startabbruch bei Überlappung.
3. **PM111-3 Vermittler wird zum Admin-Schlüssel:** Eine weite Regel lässt Agents die Gruppe „eigene Geräte“ ändern. ⇒ Eigene Regelart mit Operationsliste statt Pfad-Allowlist, Präfixbindung, Tabellentest (ADR-0152).
4. **PM111-4 Teams sehen sich gegenseitig:** Eine Policy nimmt mehrere Gruppen auf oder einen Partner in „eigene Geräte“. ⇒ Policy-Form im Vermittler fest, Auto-Gruppe fest, Negativtest mit zwei Teams.
5. **PM111-5 Entzug halb:** Netz weg, Pin noch da, oder umgekehrt. ⇒ P83-Widerruf zuerst (fail-closed), Netz danach, Reste sichtbar.
6. **PM111-6 Team-Port auf falscher Adresse:** Bei fehlendem VPN bindet der Hub an LAN oder Wildcard. ⇒ Kein Ausweichen, Zustand „wartet auf VPN“.
7. **PM111-7 Schlüssel-Leck:** Beitrittsschlüssel in Events, Logs oder im Chat-Verlauf. ⇒ Nur im einmaligen Einladungstext, Hash gespeichert, Secret-Scan.
8. **PM111-8 Agent baut sich ein Netz:** Ein Agent lädt eigenmächtig einen Fremden ein. ⇒ Netz-Operationen von Agents sind `approve`; Kopplung braucht ohnehin den Menschen (Code-Vergleich).
9. **PM111-9 Ohne VPN geht nichts mehr:** Fehlt NetBird oder der Vermittler, fallen auch lokale Sessions aus. ⇒ Team ist optional, Standard „nur ich“, sichtbare Degradation.
10. **PM111-10 Doppelbau mit P83:** Planungsunsicherheit, kein Störfall. P111 und P83 bauen beide Team-Verbindung oder Chat. ⇒ P111 baut nur Netz, Bereitstellung und Verwaltung; alles ab dem Team-Port ist P83. Gleiche Dateien im Team-Modul vorher abstimmen.

## 7. Definition of Done

- AC-P111-1 bis -9 belegt (Test- bzw. Spec-Verweise in den Abschluss-PRs).
- `npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün; jede neue UI-Funktion und jeder neue Ablauf hat eine Spec in `e2e/specs/`. Rote CI allein wegen der Umgebung wird benannt, nie als Pass gezählt.
- ADR-0151 und ADR-0152 abgenommen; `docs/team.md` im Guide-Inventar; Schritt „Team“ und Seite „Team“ in der PWA erreichbar.
- Echtlauf mit Kai protokolliert (T111.13); Menschen-Abnahme in EPIC-000.
- Keine Hostnamen, Domains, IPs, Tokens oder echten Policies im Repo.
