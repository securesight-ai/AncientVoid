# EPIC-P124 — Zugänge im Chat eintragen: Vorschlag, Bestätigung, Ablage

**Status:** abgeschlossen 2026-12-25 (Code + automatisierte Tests grün) — Sichtprüfung am Gerät nach P000 verschoben, die Annahme von ADR-0166 liegt beim Menschen · **Phase:** P124 · **Dauer:** 23.12. bis 25.12.2026; geplant waren grob 5–7 Entwicklungstage, ohne Messung geschätzt; die einmalige Einrichtung durch den Menschen steht noch aus · **Tracker:** [#1696](https://github.com/securesight-ai/AncientVoid/issues/1696).
**Abhängigkeit:** Gebaut wird auf dem Vermittler aus
[P97](EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md) (Stufe 2,
[ADR-0139](../docs/adr/0139-zugangsvermittler.md)): Eingabeformular auf
eigener HTTPS-Origin, Gerät-Zertifikat, Übernahme von Werten aus `mobile/`.
Fachlich ist nichts offen. T97.11 (`sudo` am Handy) bleibt eine eigene
Aufgabe. Erst nach erneutem Startcheck beginnen.

Startcheck für die Planung (23.12.2026): Basis `main 49b47153f3`, keine
offenen PRs. P124 als Nummer frei. Am Prüfstand des Nutzers ist
die Eingabe-Origin nicht eingerichtet: kein `ancientvoid-enrollment.service`,
die PWA ohne `VITE_AV_ENTRY_ORIGIN` gebaut. Keine PRs übernommen.

**Nachtrag 27.12.2026:** zweites Netz (NetBird) und `ca.crt` für Android, siehe [ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md) und [Anleitung](../docs/zugaenge-vermittler.md).

## 1. Ziel

Ich sitze am Handy oder am Hub, eine Session meldet „Zugang fehlt“. Im Chat
steht eine Karte mit dem, was fehlt. Ein Tipp öffnet ein Fenster, in dem Name,
Ziel, Pfade und Kopfzeile schon stehen. Ich prüfe das Ziel, füge den Schlüssel
ein und bestätige. Danach ist die Regel angelegt, der Wert liegt beim
Vermittler, und das Fenster sagt, ob die Probe bestanden ist. Kein Terminal,
kein Editor, keine Dateinamen. Der Agent bekommt den Wert nie.

## 2. Scope

| In | Out |
|---|---|
| Neuer API-Zugang (Art `http`) aus einem Vorschlag: Name, Ziel, Pfade, Kopfzeile und Wert in einem Fenster | `sudo`-Regeln (T97.11), Datenbank- und SSH-Regeln: eigene Aufgaben; der Weg dorthin kann derselbe sein |
| Fehlender Wert für eine bestehende Regel | Ändern, Umbenennen und Entfernen einer Regel; Überschreiben eines Wertes: bleibt Editor |
| Zwei Wege zum Fenster: Karte im Chat und Einstellungen → Zugänge | Werte im Chat-Text, in Befehlen, im Verlauf oder in der Datenbank des Hubs |
| Einrichtung mit einem Befehl statt fünf Handgriffen | Freigabe ohne Gerät (Passwort, Code per Nachricht) |
| Vorschlag eines Agenten, sichtbar als Karte | Ausführen eines Vorschlags ohne Bestätigung |

## 3. Design-Details

### Stand heute (`main 49b47153f3`)

- **Formular.** `apps/broker/src/enrollment-server.ts` (53 Zeilen): eigene
  HTTPS-Origin, gegenseitiges TLS gegen eine Geräte-CA, `frame-ancestors` nur
  für die Hub-Origin. `GET /` zeigt eine Auswahl **fehlender Werte
  bestehender Regeln** und ein Passwortfeld; `POST /` legt den Wert in
  `/etc/ancientvoid-broker/mobile/<Name>` an, nur neu (`enrollment.ts`).
  Regeln erstellt es nicht. Schreiben darf der Dienst nur nach `mobile/`
  (`ancientvoid-enrollment.service`).
- **PWA.** `features/session/presentation/SessionBanners.tsx` blendet einen
  Aufklapper „Zugang sicher hinterlegen“ mit iframe ein: nur im Chat-Tab einer
  lokalen Session und nur, wenn die PWA mit `VITE_AV_ENTRY_ORIGIN` gebaut
  wurde. Ein Fenster ist das nicht, Vorschläge kennt es nicht.
- **Hinweis an die Session.** `features/access/domain/access-hint.ts`
  (`brokerHint`) sagt bei fehlendem Zugang: Wert mit `sudo av-zugang-edit
  secrets`, Verwendung mit `sudo av-zugang-edit rules`. Das ist der Weg über
  Terminal und Editor, den dieser Epic ablöst.
- **Ablage.** Werte aus `mobile/` übernimmt der Vermittler schon
  (`config.ts`); Regeln liest er nur aus `rules.json`. Er prüft die Dateien
  alle zwei Sekunden (`broker.ts`), ohne Neustart.
- **Entscheidung.** [ADR-0139](../docs/adr/0139-zugangsvermittler.md) verwirft
  eine Weboberfläche zum Eintragen, weil jeder Agent unter dem Konto sie
  erreichte. Die Eingabe-Origin entgeht dem durch eigenen Host und
  Zertifikat. Sie ist bislang der einzige Weg zum Vermittler, der nicht über
  das Konto des Agenten läuft.
- **Einrichtung.** `docs/zugaenge-vermittler.md`, Abschnitt „Optionale
  Eingabe im Chat“: fünf Schritte von Hand mit Root.

Drei Lücken:

1. **Nicht eingerichtet.** Die fünf Schritte verlangen einen zweiten
   Hostnamen, drei Zertifikatsdateien, eine Geräte-CA, das Zertifikat am
   Handy und einen Neubau der PWA.
2. **Keine Regel.** Das Formular füllt nur Lücken bestehender Regeln. Ein
   neuer Zugang braucht weiter den Editor für `rules.json`.
3. **Kein Fenster.** Der Aufklapper ist klein, nur im Chat-Tab und hat außer
   dem Namen nichts vorausgefüllt.

### Der Weg in vier Schritten

1. **Vorschlag.** Ein Vorschlag ist Daten: Art, Name, Ziel (Schema, Host,
   Port), erlaubte Pfade, Kopfzeile und Schablone, Grund, Herkunft. Er kommt
   von der Erkennung im Hub oder von einem Agenten. Nichts führt ihn aus.
2. **Karte im Chat.** Die Session zeigt den Vorschlag als Karte: Ziel und
   Pfade in voller Länge, Grund, „Zugang anlegen“ und „Ablehnen“. Das Fenster
   öffnet nur ein Klick des Menschen.
3. **Bestätigung am Gerät.** Die Karte öffnet das Formular der Eingabe-Origin
   im eigenen Fenster und übergibt den Vorschlag im URL-Fragment, nie in
   einer Anfrage (ursprünglich als eingebetteter Rahmen geplant, siehe
   Klärungen T124.5). Das Formular zeigt die Felder vorausgefüllt und änderbar;
   das Feld für den Schlüssel ist leer. Der Mensch prüft, fügt ein und
   bestätigt.
4. **Ablage und Wirkung.** Der Eingabedienst schreibt Wert und Regel nach
   `mobile/`, nur neu. Der Vermittler übernimmt sie beim nächsten Prüfen. Das
   Fenster zeigt das Ergebnis der Probe (`av-zugang check NAME`). Die Karte
   verschwindet, die Hinweiszeile in der Session entfällt.

### Woher Vorschläge kommen

- **Erkennung im Hub.** Die Erkennung aus T97.2 (`access-watch.ts`) meldet
  fehlende Zugänge. Was sie an Ziel und Pfad bereits kennt, klärt T124.4 am
  Code. Ziel ist der Vorschlag aus der fehlgeschlagenen Anfrage: Ziel, Anfang
  des Pfads, Name aus dem Host, Standard-Kopfzeile
  `authorization: Bearer {secret}`.
- **Agent.** Neu: `hubctl zugang vorschlagen --art http --name NAME --ziel
  https://host[:port] [--pfad /v1 …] [--header authorization --schablone
  'Bearer {secret}'] --grund "…"`. Der Hub prüft die Form, legt den Vorschlag
  ab und meldet ihn der Session als Karte.

### Verbindliche Regeln für die Umsetzung

1. **Bestätigt wird nur am Gerät mit Zertifikat.** Kein Pfad zur Ablage
   führt über den Hub oder das Konto des Agenten. ADR-0139 bleibt.
2. **Vorschlag ist Daten.** Name und Grund sind Text aus einer Quelle, der
   nicht zu vertrauen ist: nur rendern (PRD §8.5).
3. **Nie überschreiben.** Wert und Regel werden nur neu angelegt. Gleicher
   Name wie eine bestehende Regel: abgelehnt. `rules.json` gewinnt bei
   gleichem Namen immer; die Gerät-Regel wird als überholt gemeldet.
4. **Ziel sichtbar.** Das Fenster zeigt Host und Pfade in voller Länge über
   dem Eingabefeld, nicht nur den Namen. Ziel nur HTTPS, außer Loopback auf
   diesem Rechner.
5. **Wert nur im Formular.** Das Schlüsselfeld steht allein im Fenster der
   Eingabe-Origin. PWA, Hub und Agent sehen den Wert nicht: kein Ereignis,
   kein Log, kein Verlauf.
6. **Gleiche Prüfungen.** Gerät-Regeln durchlaufen die Funktionen, die auch
   `rules.json` prüft. Unbekanntes Feld, fremder Pfad, gefährlicher Befehl:
   Die Regel fällt mit benanntem Grund weg.
7. **Rückfall bleibt sichtbar.** Ist die Eingabe-Origin nicht eingerichtet
   oder antwortet sie nicht, bleibt der heutige Hinweis mit dem Editor-Weg,
   und Einstellungen → Zugänge zeigt den Zustand mit dem Einrichtungsbefehl.
8. **Wirkung prüfen.** Erst das Ergebnis der Probe beendet die Karte.

### Klärungen aus der Umsetzung

- **PM124-7 geklärt (T124.3).** Am Prüfstand ist der Hub auf den Geräten über
  HTTPS erreichbar: Tailscale Serve liefert `https://<rechner>.<tailnet>.ts.net`
  mit öffentlich vertrautem Zertifikat. Die Eingabe-Origin nimmt denselben
  Namen mit eigenem Port — eine andere Origin, kein zweiter Host nötig
  ([ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md),
  Ergänzung T124.3). Port 8443 ist dort schon von Tailscale Serve belegt.
- **Ein Befehl statt fünf Schritte (T124.3).** `install.sh --entry <host:port>
  --hub <https-origin>` macht Geräte-CA, Zertifikate, `mobile/`, `entry.conf`
  und Dienst. Am Handy bleiben zwei einmalige Installationen: `ca.pem` als
  CA, `device.p12` als Nutzerzertifikat. `--an <gerät>` übergibt beide über
  Tailscale.
- **Der Vermittler meldet die Eingabe-Origin.** `av-zugang list` trägt sie mit
  „antwortet“ oder „antwortet nicht“; damit entscheidet T124.4 zwischen dem
  Chat-Weg und dem Editor-Hinweis. Zertifikate liest der Vermittler nicht.
- **Eigenes Fenster statt Rahmen (T124.5).** Ob ein Browser die Auswahl eines
  Geräte-Zertifikats auch in einem eingebetteten Rahmen anbietet, ist nicht
  belegt; am Gerät prüft das T124.6. T124.5 öffnet das Formular darum in einem
  eigenen Fenster derselben Origin; der Vorschlag bleibt im URL-Fragment, die
  Seite meldet das Speichern per `postMessage` an das öffnende Fenster. Die PWA
  liest die Eingabe-Origin vom Hub: `VITE_AV_ENTRY_ORIGIN` und der Aufklapper im
  Chat entfallen, ein Neubau ist dafür nicht nötig
  ([ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md),
  Ergänzung T124.5).
- **Der Hub führt die Vorschläge (T124.4).** Ein Vorschlag je Name und Ziel in
  der Tabelle `access_proposals`; die erste Meldung macht die Karte, weitere
  zählen hoch. Beendet wird die Karte nur durch das Ereignis
  `access.proposal.result` — abgelegt mit der Antwort der Probe oder
  abgelehnt. Die Erkennung nennt das Ziel nur, wenn der Fehlertext eine
  HTTPS-Adresse hergibt; sonst bleibt der alte Hinweis. Abgelehnt kommt nicht
  zurück ([ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md),
  Ergänzung T124.4).

## 4. Aufgaben

Reihenfolge T124.1 → T124.2 → T124.3 → T124.4 → T124.5 → T124.6. Je Aufgabe
ein eigener PR mit Bezug auf #1696. Pfade beziehen sich auf den Planungsstand
und sind vor dem Edit zu prüfen.

- [x] **T124.1 ADR und Vertrag** (K5, K7) — #1749. ADR „Vom Gerät bestätigte
  Regelvorschläge“: was die Eingabe-Origin zusätzlich darf (API-Regeln neu
  anlegen, nie ändern), warum das die Grenze aus ADR-0139 wahrt und was weiter
  allein der Editor kann. Vertrag `AccessProposal` in
  `packages/contracts/src/access/` mit dem Ereignis an die Session (unter
  1 KB). → AC-P124-6, AC-P124-7
- [x] **T124.2 Vermittler nimmt Gerät-Regeln an** (K7) — #1750. `enrollment-server.ts`
  liest den Vorschlag aus dem Fragment und zeigt die Felder vorausgefüllt und
  änderbar; `POST` nimmt Ziel, Pfade, Kopfzeile und Schablone dazu.
  `enrollment.ts` schreibt `mobile/<Name>` und `mobile/rule-<Name>.json`,
  beides nur neu. `config.ts` mischt Gerät-Regeln unter die aus `rules.json`.
  Zuerst Tests in `apps/broker/test/`: Neuanlage, gleicher Name abgelehnt,
  ungültiges Feld fällt weg, Vorrang `rules.json`.
  `scripts/test-broker-container.sh`: Aufruf ohne Zertifikat abgelehnt.
  → AC-P124-3, AC-P124-4, AC-P124-8
- [x] **T124.3 Einrichtung in einem Befehl** — #1752. `install.sh --entry <host:port>
  --hub <https-origin>` erzeugt Geräte-CA und Server-Zertifikat, schreibt
  `entry.conf`, aktiviert den Dienst und nennt die Bauschritt-Angabe der PWA
  und den Pfad zum Geräte-Zertifikat. `verify.sh` meldet den Zustand.
  `docs/zugaenge-vermittler.md` neu gefasst: ein Befehl, der Rest im Chat.
  → AC-P124-5
- [x] **T124.4 Hub: Vorschlag annehmen, führen, zeigen** (K7) — [#1755](https://github.com/securesight-ai/AncientVoid/pull/1755). In
  `features/access`: Die Erkennung liefert den Vorschlag,
  `hubctl zugang vorschlagen` nimmt ihn an, der Stand
  `offen | abgelegt | abgelehnt` liegt im Zugangs-Speicher
  (`sqlite-access-store.ts`, wieder da nach Start), die Karte ist ein
  Ereignis an die Session, Routen in `access.routes.ts`. `brokerHint` nennt
  den Chat-Weg, wenn die Eingabe-Origin eingerichtet ist, sonst weiter den
  Editor. → AC-P124-1, AC-P124-5, AC-P124-6, AC-P124-9
- [x] **T124.5 PWA: Fenster und Wege hinein.** [#1755](https://github.com/securesight-ai/AncientVoid/pull/1755).
  `features/access/presentation/AccessProposalDialog.tsx` auf dem bestehenden
  `Modal` (`shared/ui`), Vorbild `SecretHoldDialog.tsx`. Karte im Chat, in
  jeder Stufe offen (`showInChat`), an ihrer Stelle im Strom; die Meldung
  `access.proposal.open` trägt die Kennung und wird zur Zeile mit dem Knopf zur
  selben Karte. „Formular öffnen“ öffnet die Eingabe-Origin im eigenen Fenster,
  der Vorschlag im Fragment, das Speichern per `postMessage` zurück, Ergebnis
  der Probe als Zeile. Einstellungen → Zugänge: „Formular öffnen“ ohne
  Vorschlag und der Zustand der Eingabe-Origin. Der Aufklapper in
  `SessionBanners.tsx` entfällt.
  Beschriftungen über bestehende i18n. `e2e/specs/zugaenge-eingabe.spec.ts`
  und `e2e/specs/zugaenge-editor-hinweis.spec.ts` mit nachgebautem Vermittler
  und Eingabe-Origin.
  → AC-P124-2, AC-P124-5, AC-P124-7
- [ ] **T124.6 Nachweis am Gerät** (K10) — verschoben nach P000 (T000.72)
  ([T000.72](EPIC-000-testsuite-fuer-menschen.md)); abgehakt wird nur dort.
  Sichtprüfung: Zertifikat am Handy, von der Karte bis zur bestandenen Probe
  ohne Terminal, Karte und Fenster bei 360 × 800. → AC-P124-3

## 5. Acceptance Criteria

- **AC-P124-1:** Wenn die Erkennung einen fehlenden Zugang an einem
  HTTPS-Ziel meldet, dann muss die Session eine Karte mit Ziel, Anfang des
  Pfads, Name und Standard-Kopfzeile tragen. Beweis: Test der Erkennung in
  `apps/hub/test/features/access/`.
- **AC-P124-2:** Wenn ich auf der Karte „Zugang anlegen“ wähle, dann muss das
  Fenster Name, Ziel, Pfade und Kopfzeile vorausgefüllt zeigen und nur den
  Schlüssel verlangen. Beweis: `e2e/specs/zugaenge-eingabe.spec.ts`.
- **AC-P124-3:** Wenn ich bestätige, dann muss die Regel beim Vermittler
  angelegt sein und die Probe den Zielstatus melden. Beweis: Test in
  `apps/broker/test/` und Sichtprüfung in P000.
- **AC-P124-4:** Wenn ein Vorschlag einen schon vergebenen Namen trägt, dann
  muss der Vermittler ihn ablehnen und die vorhandene Regel unverändert
  bleiben (← PM124-1). Beweis: `apps/broker/test/`.
- **AC-P124-5:** Wenn die Eingabe-Origin fehlt oder nicht antwortet, dann
  muss der heutige Hinweis mit dem Editor-Weg bleiben und der Zustand in den
  Einstellungen sichtbar sein (← PM124-2). Beweis:
  `e2e/specs/zugaenge-editor-hinweis.spec.ts`.
- **AC-P124-6:** Wenn der Hub neu startet, dann müssen offene Vorschläge mit
  Stand wieder da sein (K7) (← PM124-3). Beweis: Integrationstest mit Neustart.
- **AC-P124-7:** Wenn der Name eines Vorschlags etwas anderes verspricht als
  sein Ziel, dann muss das Fenster das Ziel in voller Länge zeigen und der
  Wert den Agenten nie erreichen (← PM124-4). Beweis: Spec mit `github-api`
  und Ziel `https://evil.example`; Vertragstest, dass kein Ereignis der
  Session einen Wert führt.
- **AC-P124-8:** Wenn ein Agent die Eingabe-Origin ohne Geräte-Zertifikat
  aufruft, dann muss der Aufruf abgelehnt werden (← PM124-5). Beweis:
  `scripts/test-broker-container.sh`.
- **AC-P124-9:** Wenn zwanzig Sessions denselben fehlenden Zugang melden,
  dann muss je Name und Ziel nur eine Karte entstehen (← PM124-6). Beweis:
  Test in `apps/hub/test/features/access/`.

## 6. Premortem

1. **PM124-1** Ein Vorschlag ändert still eine bestehende Regel. ⇒ Nur
   Neuanlage, gleicher Name abgelehnt, `rules.json` hat Vorrang.
2. **PM124-2** Die Einrichtung bleibt zu schwer, niemand richtet die Origin
   ein, alles bleibt beim Editor. ⇒ Ein Befehl, Zustand in den Einstellungen
   sichtbar, Nachweis am Gerät.
3. **PM124-3** Der Hub startet neu, die offenen Vorschläge sind weg. ⇒
   Vorschläge im Zugangs-Speicher des Hubs, wieder da nach Start (K7).
4. **PM124-4** Der Name verspricht „github-api“, das Ziel zeigt woanders hin.
   ⇒ Ziel und Pfade in voller Länge vor dem Eingabefeld, nur HTTPS.
5. **PM124-5** Der Agent findet doch einen Weg zur Eingabe-Origin. ⇒ Eigener
   Host mit gegenseitigem TLS bleibt Pflicht; Aufruf ohne Zertifikat ist
   geprüft.
6. **PM124-6** Zwanzig Sessions melden denselben fehlenden Zugang. ⇒ Eine
   Karte je Name und Ziel, Wiederholungen zählen hoch.
7. **PM124-7** Planungsunsicherheit, kein Störfall: Ob der Hub auf den
   Geräten über HTTPS erreichbar ist, ist nicht geprüft; ohne HTTPS-Hub-Origin
   startet der Eingabedienst nicht. Klärt T124.3.

## 7. Definition of Done

- [x] Die Messlatte in CI: `verify` und `e2e-pr` in vier Shards auf #1755 grün;
  jeder neue Ablauf mit Spec in `e2e/specs/`. Lokal kein `npm run gate`
  (Nutzerentscheid 16.11.2026: breite Läufe nur auf Auftrag); gezielte Tests
  und alle `check:*`-Skripte grün (Retro, Messlatte).
- [x] `npm run check:architektur` und `scripts/test-broker-container.sh` grün;
  ADR-0166 liegt vor und ist vollständig umgesetzt. Seine Annahme nimmt ein
  Mensch vor — das ADR steht weiter auf „vorgeschlagen“ (AI-P124-3).
- [x] Funktionsinventar und Guide nachgezogen; Karte, Dialog und
  „Zugang anlegen“ ohne Umweg erreichbar.
- [x] Die Kette Formular → Ablage → Probe ist automatisiert belegt
  (`apps/broker/test/entry-form.test.ts`, `enrollment.test.ts`, Container-Prüfung).
  Die Ablage am Gerät mit Zertifikat ist nach P000 (T000.72) delegiert.
- [x] Alle PRs mit Bezug zu #1696: #1698 (Planung), #1749, #1750, #1752, #1755.

## Retro (25.12.2026)

**Umfang.** In Umsetzung vom 23.12. bis 25.12.2026 in vier PRs: #1749 (T124.1),
#1750 (T124.2), #1752 (T124.3), #1755 (T124.4 und T124.5, neun Commits); die
Planung kam mit #1698. Geplant waren grob 5–7 Entwicklungstage, ohne Messung
geschätzt. Die einmalige Einrichtung am Prüfstand und zwei Installationen am
Handy sind der Menschenteil; sie stehen noch aus.

**Messlatte.** Kein lokales `npm run gate` (Nutzerentscheid 16.11.2026: breite
Läufe nur auf Auftrag). Auf `272dbc939` bestanden: `npx vitest run
packages/contracts/test/access apps/broker/test apps/hub/test/features/access`
samt den Tests der PWA (29 Dateien, 248 Tests); die drei Specs
`zugaenge-eingabe`, `zugaenge-editor-hinweis` und `zugaenge-hinweis` (12 Fälle:
Handy 8, Tablet 2, PC 2); `scripts/test-broker-container.sh`. Alle
`check:*`-Skripte, `npm run typecheck` und `npm run lint` grün. Auf #1755 liefen
`verify` und `e2e-pr` in vier Shards grün (Merge `5f29871f55`, 25.12.2026,
01:20 UTC). Der Nightly auf dem Merge-Stand stand beim Schreiben noch aus.

### AK-Matrix

- AC-P124-1: 🟢 erfüllt. Beleg: `access-proposals.integration.test.ts`
  („AC-P124-1, AC-P124-5: ein fehlgeschlagener API-Aufruf an ein HTTPS-Ziel
  wird zur Karte …“); `packages/contracts/test/access/detect.test.ts`.
- AC-P124-2: 🟢 erfüllt. Beleg: `e2e/specs/zugaenge-eingabe.spec.ts` („Karte →
  Fenster vorausgefüllt → Schlüssel → Probe beendet die Karte …“).
- AC-P124-3: 🟢 erfüllt, soweit automatisierbar. Beleg:
  `apps/broker/test/entry-form.test.ts` („AC-P124-3: confirming creates the
  access and tells the window …“); `enrollment.test.ts` („AC-P124-3: a device
  creates rule and value, each once …“). Die Ablage mit Zertifikat am Handy ist
  nach P000 (T000.72) delegiert.
- AC-P124-4: 🟢 erfüllt. Beleg: `entry-form.test.ts` („AC-P124-4: a name that
  is taken is refused with a reason …“); `enrollment.test.ts` („rules.json
  wins: a device rule of the same name is reported as superseded“).
- AC-P124-5: 🟢 erfüllt. Beleg: `e2e/specs/zugaenge-editor-hinweis.spec.ts`
  (2 Fälle); `access-proposals.test.ts` („AC-P124-5: ohne Eingabe-Origin …
  bleibt es beim alten Hinweis“).
- AC-P124-6: 🟢 erfüllt. Beleg: `access-proposals.test.ts` („AC-P124-6: offene
  Vorschläge sind nach dem Neustart wieder da …“).
- AC-P124-7: 🟢 erfüllt. Beleg: `zugaenge-eingabe.spec.ts` (Name `github-api`,
  Ziel `https://evil.example`, Grund mit `<b>` als Text);
  `packages/contracts/test/access/proposal.test.ts` („kein Ereignis der
  Session führt einen Wert …“).
- AC-P124-8: 🟢 erfüllt. Beleg: `scripts/test-broker-container.sh`,
  25.12.2026: all container checks passed.
- AC-P124-9: 🟢 erfüllt. Beleg: `access-proposals.integration.test.ts`
  („AC-P124-9: zwanzig Sessions melden denselben Zugang …“).

### Erkenntnisse

1. **Der Entwurf ging von einem eingebetteten Rahmen aus; umgesetzt ist ein
   eigenes Fenster.** Die Wahl des Geräte-Zertifikats ist nur für eine Seite
   der obersten Ebene sicher belegt. Ob ein Rahmen auch ginge, prüft T000.72.
   Beleg: ADR-0166, Ergänzung T124.5; #1755 (`ff9590734`, `fa54ae997`).
2. **Die Bauzeit-Variable entfiel.** Der Vermittler meldet die Eingabe-Origin,
   der Hub reicht sie durch; `VITE_AV_ENTRY_ORIGIN` und der Hinweis „PWA bauen
   mit“ gibt es nicht mehr. Einrichten und Neubauen der PWA hängen nicht mehr
   zusammen. Beleg: #1752; #1755 (`docs/zugaenge-vermittler.md`,
   `entry-setup.sh`).
3. **Die Karte lag im ersten Bau nur im Verlauf.** `showInChat` blendet
   Systemereignisse aus; der Spec fand `access-proposal-card` nicht, bis die
   drei `access.proposal*`-Arten freigegeben waren. Beleg:
   `apps/pwa/src/features/session/domain/event-filter.ts`; #1755
   (`fa54ae997`).
4. **Zwei Wächter fingen auf CI, was gezielte Tests lassen.** T124.4 hatte eine
   eingefrorene Testdatei geändert und den Routen-Snapshot nicht nachgezogen;
   `check:core-migration` und `route-inventory.test.ts` waren rot. Behoben ohne
   Ausnahme in `testChanges`. Lehre: vor einem PR alle `check:*`-Skripte
   fahren, nicht eine Auswahl. Beleg: #1755 (`fd5c7e0d0`, `272dbc939`).
5. **PM124-2 trat teilweise ein.** Die Einrichtung ist ein Befehl; am
   Prüfstand ist die Eingabe-Origin weiterhin nicht eingerichtet —
   `systemctl status ancientvoid-enrollment.service` meldet am 25.12.2026
   „Unit … could not be found“. PM124-1 und PM124-3 bis PM124-6 wurden nicht
   beobachtet, PM124-7 klärte T124.3. Belege: Tests der AK-Matrix, Abschnitt
   Klärungen; keine Bug-Akte nennt P124.

### Action Items

- **AI-P124-1:** Einrichtung am Prüfstand und Sichtprüfung am Gerät:
  `install.sh --entry <host:port> --hub <https-origin>`, dann `ca.pem` und
  `device.p12` am Handy; von der Karte bis zur bestandenen Probe bei 360 × 800.
  — zurück als: T000.72 in [P000](EPIC-000-testsuite-fuer-menschen.md),
  übernommen.
- **AI-P124-2:** Live ausliefern: Rollout auf einen Stand ab `5f29871f55`
  (Merge von #1755: Hub, Vermittler, PWA). Der Rollout startet
  Agenten-Sitzungen neu, deshalb nur auf Zuruf. — zurück als: Vorgang im
  Live-Betrieb.
- **AI-P124-3:** ADR-0166 annehmen. Es liegt seit dem 24.12.2026 vor und ist
  vollständig umgesetzt; ein Agent nimmt kein ADR an. — zurück als:
  Statuszeile in
  [ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md)
  (Mensch).
- **AI-P124-4:** Etikett „Zugang nötig“ im Sitzungsstand: Eine Session mit
  offenem Vorschlag wartet auf den Menschen und sieht in der Liste aus wie
  jede andere; die Karte steht an ihrer Stelle im Strom. — zurück als:
  [#1756](https://github.com/securesight-ai/AncientVoid/issues/1756).
