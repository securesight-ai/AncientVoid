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
