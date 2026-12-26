# ADR-0166 — Vom Gerät bestätigte Regelvorschläge: Zugang anlegen ohne Terminal

Status: vorgeschlagen (EPIC-P124 T124.1, 24.12.2026; ein ADR nimmt ein Mensch an, nicht der Agent) ·
Bezug: [EPIC-P124](../../epics/EPIC-P124-zugaenge-im-chat-eintragen.md), [ADR-0139](0139-zugangsvermittler.md)
(Vermittler unter eigenem Konto), [ADR-0137](0137-zugangsdatei.md), PRD §8.5.

## Kontext

Ein Agent meldet „Zugang fehlt“. Bis heute endet das am Terminal: `sudo av-zugang-edit secrets`
und `sudo av-zugang-edit rules`. Die Eingabe-Origin (P97, Stufe 2) war der erste Weg, der nicht
über das Konto des Agenten läuft: eigener Host, gegenseitiges TLS gegen eine Geräte-CA, Schreiben
nur nach `mobile/`. Sie füllt aber nur Lücken bestehender Regeln, kennt keine Vorschläge und ist
am Prüfstand nicht eingerichtet.

ADR-0139 verwirft eine Weboberfläche zum Eintragen, weil jeder Agent unter dem Konto des Hubs sie
erreichte. Diese Grenze bleibt maßgeblich.

## Entscheidung

1. **Vorschlag ist Daten.** `AccessProposal` in `@ancientvoid/contracts`
   (`packages/contracts/src/access/proposal.ts`): Name, Name des Werts, Ziel, erlaubte
   Pfadanfänge, Kopfzeile, Schablone mit `{secret}` genau einmal, Pfad der Probe, Grund, Herkunft.
   Streng: ein Feld `value`, `token` oder Ähnliches ist kein Vorschlag. Nichts führt ihn aus.
   Name und Grund sind Text aus einer Quelle, der nicht zu vertrauen ist; sie werden gerendert,
   nie befolgt.
2. **Die Karte ist ein Ereignis.** Sie reist als `system`-Ereignis mit
   `payload.kind === "access.proposal"` durch die Session, unter 1 Kilobyte: Name, Ziel, Pfade,
   Kopfzeile, Schablone, Grund, Kennung. Kein Ereignis der Session führt einen Wert.
3. **Bestätigt wird nur am Gerät mit Zertifikat.** Das Fenster bettet das Formular der
   Eingabe-Origin ein und übergibt den Vorschlag im URL-Fragment, nie in einer Anfrage. Das
   Formular zeigt Ziel und Pfade in voller Länge über dem Feld, alle Felder vorausgefüllt und
   änderbar; das Feld für den Schlüssel ist leer. Das Fenster öffnet nur ein Klick des Menschen.
4. **Was die Eingabe-Origin zusätzlich darf:** eine API-Regel neu anlegen. Sie schreibt den Wert
   nach `mobile/<Name>` und die Regel nach `mobile/rule-<Name>.json`, beides nur neu. Der
   Vermittler mischt Gerät-Regeln unter die aus `rules.json`.
5. **Nie ändern, nie überschreiben.** Gleicher Name wie eine bestehende Regel — aus `rules.json`
   oder von einem anderen Gerät — wird abgelehnt, die vorhandene Regel bleibt unverändert. Bei
   gleichem Namen gewinnt `rules.json`; die Gerät-Regel wird als überholt gemeldet. Ein Wert wird
   nie ersetzt.
6. **Gleiche Prüfungen.** Eine Gerät-Regel durchläuft dieselben Funktionen wie eine Regel aus
   `rules.json` (`apps/broker/src/config.ts`): unbekanntes Feld, fremder Pfad, Kopfzeile, die die
   Verbindung steuert — die Regel fällt mit benanntem Grund weg. Ziel nur HTTPS, außer Loopback
   auf diesem Rechner.
7. **Was weiter allein der Editor kann:** Ändern, Umbenennen und Entfernen einer Regel,
   Überschreiben eines Werts, `rules.json` selbst, Regeln für `sudo`, Datenbanken und SSH. Der
   Vorschlag kennt nur die Art `http`.

## Warum die Grenze aus ADR-0139 hält

- Die Eingabe-Origin bleibt ein eigener Host mit gegenseitigem TLS. Ein Agent unter dem Konto des
  Hubs hat kein Geräte-Zertifikat und erreicht das Formular nicht. Das prüft
  `scripts/test-broker-container.sh` ab T124.2 (Aufruf ohne Zertifikat abgelehnt).
- Der Hub bekommt keinen schreibenden Weg zum Vermittler. Er legt nur den Vorschlag und seinen
  Stand ab (`offen | abgelegt | abgelehnt`) und meldet die Karte. Weder Ereignis noch Log noch
  Verlauf der Session führen den Wert.
- Der Vermittler bleibt bei den Rechten aus ADR-0139: Werte und Regeln liest er nur, ändern kann
  sie weiterhin nur `av-zugang-edit`. Die Eingabe-Origin schreibt ausschließlich neu in `mobile/`.

## Folgen

- Vertrag additiv: `AccessProposal`, `AccessProposalRecord` (Zustand mit Wiederholungen, K7) und
  `AccessProposalCard`. Kein bestehendes Feld ändert Bedeutung.
- Ein Agent kann Vorschläge häufen. Je Name und Ziel entsteht eine Karte, Wiederholungen zählen
  hoch (AC-P124-9). Der Mensch liest das Ziel, nicht den Namen (PM124-4).
- Bleibt die Eingabe-Origin unaufgebaut oder antwortet sie nicht, gilt der heutige Hinweis mit dem
  Editor-Weg weiter (PM124-2).
- Tests: `packages/contracts/test/access/proposal.test.ts`; ab T124.2
  `apps/broker/test/`, ab T124.5 `e2e/specs/zugaenge-eingabe.spec.ts`.

## Ergänzung T124.3 (24.12.2026): Einrichtung in einem Befehl

- **Eine eigene Origin genügt, ein eigener Host ist nicht nötig.** Der Hub ist
  hinter einem Namen erreichbar, zu dem es kein zweites Zertifikat gibt (etwa
  über Tailscale). Derselbe Name mit anderem Port ist eine andere Origin. Ein
  Host teilt seine Cookies über Ports hinweg; der Hub setzt keine, und die
  Eingabe-Origin setzt keine und liest keine.
- **Ein Befehl.** `install.sh --entry <host:port> --hub <https-origin>` erzeugt
  die Geräte-CA, das Zertifikat der Origin und ein Geräte-Zertifikat, legt
  `mobile/` an, schreibt `entry.conf` und startet den Dienst. Ein zweiter Lauf
  überschreibt nichts davon; die Argumente prüft er, bevor etwas geändert wird.
  Ein anderer Host unter `--entry` bekommt ein anderes Zertifikat der Origin,
  CA und Geräte-Zertifikat bleiben.
- **Zertifikatmaterial** liegt unter `/etc/ancientvoid-broker/entry/`: Geräte-CA
  (`ca.key`, `ca.pem`), Zertifikat der Origin (`server.key`, `server.pem`),
  Geräte-Zertifikat (`device.p12`, `device.pass`). Nur root hält CA-Schlüssel
  und Geräte-Zertifikat; das Konto des Vermittlers liest nur, was sein Dienst
  braucht. `verify.sh` prüft, dass das Konto der Agenten das Verzeichnis nicht
  lesen kann.
- **Der Vermittler liest nur die zwei Originen** aus `entry.conf` und meldet in
  seiner Liste, ob die Eingabe-Origin antwortet. Zertifikate liest er nicht. Ein
  nicht lesbarer oder sinnloser `entry.conf` steht als Problem in der Liste.
- **Jede Adresse des Namens.** Der Eingabedienst lauscht auf jeder Adresse, zu
  der der Name auflöst; welches ein Gerät versucht, entscheidet es selbst.
- **Grenze: keine Sperrliste.** Die Geräte-CA kann ein einzelnes Gerät nicht
  ausschließen. Gerät verloren: `--reset-device` macht eine neue CA, alle alten
  Geräte-Zertifikate gelten nicht mehr.

## Ergänzung T124.4 (25.12.2026): der Hub führt die Vorschläge

- **Die Erkennung nennt das Ziel.** `detectAccessNeeds` trägt bei einem
  scheiternden API-Aufruf `target` und `path`, wenn der Text eine HTTPS-Adresse
  nennt: zuerst auf der Zeile des Fehlers, sonst die einzige HTTPS-Origin des
  Textes. Mehrere Kandidaten ohne Zeile, klare HTTP-Adresse oder Loopback: kein
  Ziel — dann bleibt der alte Hinweis. Name der Regel ist der Host ohne `api`,
  `www` und Top-Level-Domain (`api.github.com` → `github`).
- **Ein Vorschlag je Name und Ziel** (AC-P124-9). Die erste Meldung macht die
  Karte (`system`-Ereignis `access.proposal`, Vertrag `AccessProposalCard`);
  jede weitere zählt `repeats` hoch und nennt der Session nur
  `access.proposal.open`. Der Zustand liegt in der Tabelle `access_proposals
  (id, name, target, state, updated_at, record)` der Hub-Datenbank, ein Name mit
  einem Ziel genau einmal; er übersteht einen Neustart (AC-P124-6).
- **Was den Vorschlag beendet.** Nur ein Ereignis `access.proposal.result`
  (Vertrag `AccessProposalResult`): `stored` mit der Antwort der Probe
  (`av-zugang check NAME`, einmal nach der Ablage) oder `rejected`. Die Probe
  ist der Maßstab (Regel 8): abgelegt mit scheiternder Probe steht in der
  Session als gescheitert, nicht still.
- **Zwei Türen.** Die Erkennung im Zug der Session (`AccessNotices`) und
  `hubctl zugang vorschlagen <sessionId> …` über `POST /api/access/proposals`
  (Vertrag `AccessProposalCreate`). Ablehnen: `POST
  /api/access/proposals/:id/reject`, nur ein offener Vorschlag. Alles mit Token;
  die Anfrage ist streng, ein Feld für einen Wert ist kein Vorschlag.
- **Chat-Weg nur mit Eingabe-Origin.** Der Vermittler meldet sie (T124.3); der
  Hub reicht sie als `broker.entry` weiter. Antwortet sie nicht, gibt es keine
  Karte, `brokerHint` nennt weiter den Editor und die Route antwortet
  `entry_not_ready` (AC-P124-5).
- **Abgelehnt bleibt abgelehnt.** Was die Person ablehnte, kommt durch keine
  Erkennung und keinen Befehl zurück; der Datensatz bleibt stehen.

## Ergänzung T124.5 (25.12.2026): Fenster statt Rahmen, Origin vom Hub

- **Punkt 3 gilt anders: eigenes Fenster statt eingebetteter Rahmen.** Nach
  dem Stand der Quellen vom Dezember 2026 — am Gerät nicht geprüft, das ist
  T124.6 — bietet ein Browser die Wahl eines Geräte-Zertifikats verlässlich
  nur bei einer Seite der obersten Ebene; in einem fremden Rahmen bleibt sie
  vielleicht aus. Das Formular öffnet darum mit `window.open` in einem eigenen
  Fenster: der Weg, der in beiden Fällen führt. Der Vorschlag reist weiter im
  URL-Fragment (`#p=<base64url>`), in keine Anfrage. Nach dem Speichern meldet
  die Seite es dem Öffner per `postMessage` (`{"source":"av-entry",
  "type":"access.stored","name":…}`); die PWA zählt nur eine Meldung von genau
  dieser Origin.
- **Die PWA liest die Eingabe-Origin vom Hub, nicht aus einer Bauzeit-Variablen.**
  Der Vermittler meldet sie (T124.3), der Hub reicht sie als `broker.entry`
  weiter. `VITE_AV_ENTRY_ORIGIN` und der Aufklapper im Chat entfallen. Ein
  Neubau der PWA ist für die Einrichtung nicht nötig; die Origin wechselt ohne
  Bau.
- **Drei Orte in der PWA.** Die Karte im Chat (Feature `session`) zeigt Ziel,
  Pfade, Kopfzeile und Grund — alles Text — mit „Zugang anlegen“ und
  „Ablehnen“; Ablehnen braucht den zweiten Tipp. Der Dialog (Feature `access`)
  zeigt dasselbe und öffnet das Fenster; er nennt das Ergebnis der Probe.
  Einstellungen → Zugänge: „Formular öffnen“ ohne Vorschlag, der Zustand der
  Eingabe-Origin und die Vorschläge. Die Features bleiben getrennt: die App
  verbindet sie über einen Hafen (öffnen, ablehnen).
- **Was die Karte beendet.** Ein späteres Ereignis `access.proposal.result`
  derselben Kennung im geladenen Verlauf der Session; das Ereignis kommt aus
  dem Stream und bleibt im Protokoll (K7). Die Karte selbst speichert nichts.
- **Wo die Karte steht.** Im Chat an ihrer Stelle im Strom, in jeder Stufe —
  wie die Hinweise aus P97 (`access.needed`) zählt sie zu den Systemzeilen,
  die der Chat offen zeigt; sonst läge sie nur im Verlauf. Sie ist kein
  dauerhafter Banner: versinkt sie im Verlauf, meldet der Hub den Zugang beim
  nächsten Fehlschlag wieder.
- **Keine zweite Karte, aber ein Weg dorthin.** Die Meldung
  `access.proposal.open` an eine weitere Session trägt seit T124.5 die
  Kennung des Vorschlags (`AccessProposalRepeat`). Die PWA zeigt sie als
  eine Zeile mit dem Knopf zur selben Karte; nach dem Ergebnis bleibt der Text
  ohne Knopf.
- **Ablage: kein Formular mehr.** Ist die Regel angelegt, bietet der Dialog das
  Formular nicht erneut an — es würde den Namen nur ablehnen. Abgelehnt darf
  die Person es von Hand dennoch öffnen (Einstellungen → „Anzeigen“).

## Ergänzung 27.12.2026 — zweites Netz

Die Eingabe-Origin darf mehrere Paare aus Formular- und App-Adresse tragen (Auftrag des
Nutzers: dasselbe über NetBird). Jedes Formular lässt sich nur von seiner App-Adresse
einbetten und meldet nur an sie; Geräte-CA und Geräte-Zertifikat sind für alle gleich.
An den Grenzen dieser Entscheidung ändert sich nichts.

