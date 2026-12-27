# EPIC-P97 — Zugänge: nutzen ohne preiszugeben, Neues wird gemeldet

**Status:** abgeschlossen 27.12.2026 (Nutzerauftrag; Stufe 1 und 2 umgesetzt, T97.11 als Menschen-Abnahme nach P000 verschoben, T000.77) · **Phase:** P97 · **Dauer:** Stufe 1: 1–2 Agenten-Wochen, Stufe 2: 2–3 Agenten-Wochen · **Tracker:** [#619](https://github.com/securesight-ai/AncientVoid/issues/619)
**Abhängigkeit:** keine blockierende (Quer-Epic wie P80–P95); baut auf der Schwärzung aus [BUG-0320](../bugs/bug-0320-geheimnisse-im-klartext-im-journal.md) / [ADR-0136](../docs/adr/0136-geheimnisse-nicht-ablegen.md). Stufe 2 startet erst, wenn die AC der Stufe 1 grün sind und der Nutzer die einmalige Einrichtung mit Root-Rechten freigibt. P96 ist [Dark Fabric](EPIC-P96-dark-fabric-entire.md) (Nummer wiederverwendet nach geschlossenem PR #572).

## 1. Ziel

Agenten brauchen vier Arten von Zugängen: `sudo`, SSH auf Server, API-Schlüssel
und Datenbanken. Alle vier sollen nutzbar bleiben, ohne dass ein Wert in Chat,
Journal oder Log steht.

- Es gibt **einen festen Ort**, an dem der Nutzer neue Werte von Hand einträgt.
  Der Chat nennt dessen **direkten Pfad** und den vorgeschlagenen Eintragsnamen.
- **Sobald etwas Neues auftaucht** — ein Passwort in einer Nachricht, ein
  fehlender Zugang in einer Sitzung, eine neue Zugangsdatei oder ein neuer
  SSH-Host auf dem Rechner —, erkennt der Hub das selbst und weist den Nutzer
  darauf hin (Chat und Benachrichtigung).
- Am Ende der Stufe 2 **kann** ein Agent die hinterlegten Werte nicht lesen,
  nicht nur soll er nicht.

Heute: Werte stehen verstreut in Projekt- und Werkzeugdateien; wer einen
braucht, tippt ihn in den Chat. ADR-0136 schwärzt die Ablagen des Hubs, erkennt
aber nur, was nach Form oder Wortlaut auffällt, und vergisst gelernte Werte beim
Neustart.

## 2. Scope (In / Out)

### In
- **Stufe 1:** Zugangsdatei, Erkennung und Meldung, Anhalten vor dem Senden,
  Überwachung auf neue Zugänge, Aufruf mit Eintragsnamen statt Wert, Ansicht
  „Zugänge“ in der PWA.
- **Stufe 2:** Vermittler unter eigenem Betriebssystem-Konto mit festen
  Aktionen für API-Schlüssel, SSH, Datenbanken und `sudo`; Umzug der Werte.

### Out
- Kein Passwort-Manager mit Weboberfläche zum Eintragen oder Anzeigen von
  Werten: eingetragen wird von Hand in der Datei, angezeigt werden nur Namen.
- Keine automatische Änderung fremder Konfigurationsdateien: Funde werden
  gemeldet, umgezogen wird nur auf ausdrückliche Bestätigung.
- Keine Passwort-Rotation bei Anbietern.
- Was Harness-Programme selbst speichern und an ihre Provider senden, ändert
  dieses Epic nicht (Grenze aus ADR-0136). Stufe 2 verkleinert nur, was dort
  ankommen kann.
- Bereinigung früherer Verläufe: erst nach Abschluss der Stufe 1, eigener
  Auftrag.

## 3. Design-Details

### 3.1 Was Stufe 1 leistet und was nicht

Hub und Agenten laufen unter demselben Betriebssystem-Konto. Eine Datei, die der
Hub lesen kann, kann in Stufe 1 auch ein Agent lesen. Stufe 1 verhindert, dass
Werte **versehentlich** wandern (getippt, protokolliert, angezeigt); sie ist
**keine** Sperre. Oberfläche, ADR und Guide sagen das ausdrücklich. Die Sperre
liefert Stufe 2.

### 3.2 Zugangsdatei

- Standardpfad `~/.config/ancientvoid/secrets.env`, in der Hub-Konfiguration
  änderbar. Verzeichnis `0700`, Datei `0600`; der Hub legt eine leere Datei mit
  Erklärung an, wenn keine da ist, und überschreibt nie eine vorhandene.
- Format: `NAME=wert` je Zeile, `#`-Kommentare. Namen `[A-Za-z_][A-Za-z0-9_]*`.
- Der Hub liest die Datei bei Änderung neu und gibt die Werte an die
  Schwärzung (`SecretGuard`) weiter — damit gilt sie auch nach Neustarts.
- API, Oberfläche, Journal und Logs kennen **nur Namen**, nie Werte.
- Zu offene Rechte, unlesbare Datei oder fehlerhafte Zeile: sichtbare Meldung
  mit Zeilennummer, ohne den Zeileninhalt.

### 3.3 Erkennung und Meldung

| Auslöser | Erkennung | Meldung |
|---|---|---|
| Nachricht enthält einen unbekannten Wert | Formen und Wortlaute aus ADR-0136 | Nachricht wird vor dem Senden angehalten (§3.4) |
| Sitzung scheitert an einem Zugang | Ausgabemuster: `sudo` verlangt ein Passwort, SSH `Permission denied (publickey…)`, HTTP 401 / „invalid API key“, Datenbank-Anmeldefehler, fehlende Schlüssel-Variable | Hinweis im Chat und Benachrichtigung mit Pfad und Namensvorschlag |
| Unbekannter Wert in einer Ausgabe | Formen aus ADR-0136 | derselbe Hinweis |
| Neues auf dem Rechner | §3.5 | Benachrichtigung mit Fundort |

Je Sitzung und Eintragsname gibt es **einen** Hinweis, nicht einen je Zeile. Der
Hinweis ist ein Systemereignis mit Katalogschlüssel (ADR-0101) und trägt Pfad
und Namensvorschlag, nie den auslösenden Wert oder die auslösende Zeile.

### 3.4 Anhalten vor dem Senden

Der Hub prüft Startauftrag, Nachricht und Warteschlange **vor** jeder Ablage. Bei
einem Fund wird nichts gespeichert und nichts zugestellt; die Antwort nennt Pfad
und Namensvorschlag, der Entwurf bleibt im Eingabefeld. Der Nutzer trägt den
Wert in die Datei ein und schreibt den Namen. „Trotzdem senden“ ist eine
bewusste zweite Handlung (Fehlalarme); die Schwärzung der Ablagen gilt weiter.
Die Prüfung sitzt im Hub, damit sie für jeden Client gilt (PWA, `hubctl`,
Automatismen, Issue-Bridge). Maschinelle Absender ohne Rückfrage-Möglichkeit
bekommen einen benannten Fehler.

### 3.5 Überwachung auf neue Zugänge

Der Hub prüft in Abständen und beim Start, nur Namen, Pfade und Rechte:
`.env`-artige Dateien mit Zugangsvariablen in konfigurierten Wurzeln,
SSH-Konfigurationshosts und private Schlüssel (mit/ohne Passphrase),
Anmeldedateien bekannter Werkzeuge. Der erste Lauf legt den Bestand an (eine
Übersicht, keine Meldungsflut); danach wird jede Neuerung einmal gemeldet.
Für alle gefundenen Dateien gibt es Hinweise bei zu offenen Rechten und
Schlüsseln ohne Passphrase. Werte werden weder gespeichert noch verglichen.
Abgebrochene oder unvollständige Läufe werden als solche angezeigt.

### 3.6 Nutzen ohne Eintippen (Stufe 1)

`hubctl secrets run NAME[,NAME…] -- <befehl>` reicht genau die genannten Werte
an diesen einen Prozess und schwärzt sie in dessen Ausgabe. Sitzungen erfahren
Pfad, verfügbare Namen und diesen Aufruf. Die Werte werden **nicht** pauschal in
die Umgebung jeder Sitzung gelegt.

### 3.7 Vermittler (Stufe 2)

Ein kleiner Dienst unter eigenem Konto besitzt die Zugangsdatei; der Hub und die
Agenten sprechen ihn über einen lokalen Socket an. Er gibt **keine Werte heraus
und führt keine beliebigen Befehle mit ihnen aus**, sondern nur je Eintrag
festgelegte Aktionen:

| Art | Aktion |
|---|---|
| API-Schlüssel | lokaler Weiterreicher, der den Schlüssel nur an das eingetragene Ziel anhängt (keine Weiterleitungen) |
| SSH | Schlüssel bleibt beim Vermittler; Anmeldung nur an eingetragene Hosts |
| Datenbank | Anmeldung durch den Vermittler (Verfahren je Datenbank im ADR, mit Probelauf) |
| `sudo` | **kein Passwort**: feste Befehlsliste, alles andere läuft nur mit dem Passwort des Menschen (Handy-Freigabe: T97.11) |

Die Einrichtung braucht einmalig Root-Rechte; sie liegt als lesbares Skript vor,
das der Nutzer selbst ausführt. Der Pfad zum Eintragen ändert sich mit dem
Umzug; der Chat nennt immer den gültigen. Ist der Vermittler nicht erreichbar,
scheitern Aktionen sichtbar — kein Rückfall auf direktes Lesen.

## 4. Aufgaben

### Stufe 1
- [x] **T97.1** ADR (Datei, Format, Grenzen der Stufe 1) + Zugangsdatei im Hub:
  anlegen, lesen, neu laden, Rechteprüfung, Werte an die Schwärzung, API mit
  Pfad und Namen. → AC-P97-1
- [x] **T97.2** Erkennung fehlender Zugänge und neuer Werte in Sitzungen:
  Hinweis im Chat, Benachrichtigung, Push, mit Pfad und Namensvorschlag.
  → AC-P97-2
- [x] **T97.3** Anhalten vor dem Senden (Hub + Eingabefeld), „Trotzdem senden“.
  → AC-P97-3
- [x] **T97.4** Überwachung auf neue Zugänge mit Bestand, Meldung und
  Rechte-Hinweisen. → AC-P97-4
- [x] **T97.5** `hubctl secrets run` und Mitteilung an Sitzungen. → AC-P97-5
- [x] **T97.6** Ansicht „Zugänge“ (Pfad mit Kopieren, Namen, Funde, offene
  Hinweise), i18n, E2E-Spec, Guide-Eintrag, P000-Eintrag. → AC-P97-6

### Stufe 2
- [x] **T97.7** ADR + Probeläufe: Vermittler, Konto, Protokoll, Datenbank-
  Verfahren; Einrichtungs- und Rückbau-Skript. → AC-P97-7
- [x] **T97.8** Aktionen API-Schlüssel und SSH. → AC-P97-8
- [x] **T97.9** Aktionen Datenbank und `sudo`. → AC-P97-9
- [x] **T97.10** Geführter Umzug der Werte, Prüfliste „alte Fundorte“. → AC-P97-10
- [ ] **T97.11** Freigabe am Handy für `sudo`-Befehle außerhalb der Liste, auf → nach P000 verschoben (T000.77)
  einem Weg, den ein Agent unter dem Nutzerkonto nicht selbst bedienen kann
  (Hub-Freigaben genügen dafür nicht, ADR-0139). → AC-P97-9

## 5. Acceptance Criteria

- **AC-P97-1:** Ein in die Datei geschriebener Wert erscheint ohne Neustart und
  nach einem Neustart nirgends in Journal, Blobs, Worker-Logs, Datenbank oder
  API-Antworten; die API nennt Pfad und Namen. Eine vorhandene Datei wird nie
  überschrieben.
- **AC-P97-2:** Je Zugangsart (`sudo`, SSH, API, Datenbank) erzeugt eine
  nachgestellte Fehlausgabe genau einen Hinweis mit Pfad und Namensvorschlag und
  eine Benachrichtigung; eine unauffällige Ausgabe erzeugt keinen.
- **AC-P97-3:** Eine Nachricht mit Passwort wird über jeden Eingang angehalten
  und steht danach in keiner Ablage; „Trotzdem senden“ stellt zu; der Entwurf
  geht nicht verloren.
- **AC-P97-4:** Eine neu angelegte Zugangsdatei, ein neuer SSH-Host und ein neuer
  Schlüssel werden im nächsten Lauf genau einmal gemeldet; der erste Lauf meldet
  nur eine Übersicht; kein Wert wird gespeichert.
- **AC-P97-5:** Der Aufruf reicht nur die genannten Werte weiter, gibt sie nicht
  aus und nennt bei unbekanntem Namen den Pfad zum Eintragen.
- **AC-P97-6:** Ansicht auf Handy und Desktop erreichbar, offline mit letztem
  Stand und Zeitstempel (K10), Spec grün; die Grenze der aktiven Stufe steht
  sichtbar da.
- **AC-P97-7:** Unter dem Agenten-Konto schlägt jeder Leseversuch auf die
  Zugangsdatei und den Prozessspeicher des Vermittlers fehl (als Test belegt);
  Rückbau-Skript stellt den Vorzustand her.
- **AC-P97-8:** API-Anfrage und SSH-Anmeldung gelingen, ohne dass der Agent den
  Wert erhält; ein fremdes Ziel oder eine Weiterleitung wird abgelehnt.
- **AC-P97-9:** Datenbankzugriff gelingt ohne Passwort beim Agenten; ein
  `sudo`-Befehl außerhalb der Liste läuft nur nach Freigabe.
- **AC-P97-10:** Jeder umgezogene Zugang ist über den Vermittler belegt, bevor
  der alte Fundort als erledigt gilt; nichts wird ohne Bestätigung gelöscht.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P97-11:** Wenn Stufe 1 wird für eine Sperre gehalten. Dann bleibt Stufe 2 liegen, obwohl jeder Agent die Datei lesen kann, dann muss das System (laut Epic-Scope) sicherstellen: Grenze in der Ansicht sichtbar, Stufe 2 mit eigenen AC, die das Gegenteil prüfen (← PM97-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P97-12:** Wenn Fehlalarme beim Anhalten machen „Trotzdem senden“ zum Reflex. Nur Funde mit hoher Trefferschärfe halten an; die Muster werden an nachgestellten Sätzen geprüft (halten / durchlassen), Fehlalarme werden zu Testfällen, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM97-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P97-13:** Wenn Hinweisflut oder Stille. Ein Anmeldefehler in einer Testausgabe meldet fälschlich, ein neues Fehlerformat gar nicht. Entprellen je Sitzung und Name, Muster als Datentabelle mit Positiv- und Negativfällen, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM97-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P97-14:** Wenn Der Vermittler wird zum Abflussrohr. Beliebige Befehle, freie Ziele oder Weiterleitungen würden die Werte herausgeben. Nur feste Aktionen, Ziel im Eintrag festgeschrieben, Missbrauchsfälle als Tests, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM97-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P97-15:** Wenn Der Vermittler fällt aus und blockiert alle Agenten. Sichtbarer Zustand und benannter Fehler; kein stiller Rückfall auf direktes Lesen, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM97-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P97-16:** Wenn Testdaten verraten Echtes. Das Repository ist öffentlich: Tests und Doku nutzen nur erfundene Namen, Pfade in Wegwerf-Verzeichnissen und erfundene Werte (`check:secrets`), dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM97-6). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

## 6. Premortem

1. **PM97-1 Stufe 1 wird für eine Sperre gehalten.** Dann bleibt Stufe 2 liegen, obwohl
   jeder Agent die Datei lesen kann. Gegenmittel: Grenze in der Ansicht
   sichtbar, Stufe 2 mit eigenen AC, die das Gegenteil prüfen.
2. **PM97-2 Fehlalarme beim Anhalten** machen „Trotzdem senden“ zum Reflex. Nur Funde
   mit hoher Trefferschärfe halten an; die Muster werden an nachgestellten
   Sätzen geprüft (halten / durchlassen), Fehlalarme werden zu Testfällen.
3. **PM97-3 Hinweisflut oder Stille.** Ein Anmeldefehler in einer Testausgabe meldet
   fälschlich, ein neues Fehlerformat gar nicht. Entprellen je Sitzung und Name,
   Muster als Datentabelle mit Positiv- und Negativfällen.
4. **PM97-4 Der Vermittler wird zum Abflussrohr.** Beliebige Befehle, freie Ziele oder
   Weiterleitungen würden die Werte herausgeben. Nur feste Aktionen, Ziel im
   Eintrag festgeschrieben, Missbrauchsfälle als Tests.
5. **PM97-5 Der Vermittler fällt aus** und blockiert alle Agenten. Sichtbarer Zustand
   und benannter Fehler; kein stiller Rückfall auf direktes Lesen.
6. **PM97-6 Testdaten verraten Echtes.** Das Repository ist öffentlich: Tests und
   Doku nutzen nur erfundene Namen, Pfade in Wegwerf-Verzeichnissen und
   erfundene Werte (`check:secrets`).

## 7. Definition of Done

AC der abgeschlossenen Stufe durch benannte Tests belegt; `lint`, `typecheck`,
`check:context`, `check:arch`, `check:secrets` grün; `npm run gate` lokal grün
und GitHub-Actions-Lauf (`verify`) auf dem Abschluss-PR grün; jede neue Ansicht
und jeder Ablauf mit Spec in `e2e/specs/`; Geräte- und Menschen-Abnahme nach
P000 verschoben (Eintrag dort); Guide-Eintrag und Erreichbarkeit über die
Navigation; Tracker-Issue gesichtet (`docs/issues.md`). Stufe 1 darf einzeln
abgenommen werden; das Epic schließt erst mit Stufe 2 oder einem ausdrücklichen
Nutzerentscheid, sie auszugliedern.

**Abschlussvermerk 27.12.2026:** T97.1–T97.10 umgesetzt und belegt; T97.11
(Freigabe am Handy für `sudo`-Befehle außerhalb der Liste) ist eine reine
Menschen-Abnahme und lebt in P000 (T000.77) — abgehakt wird sie nur dort.
Der Abschluss-PR läuft durch `verify`; `gate` wurde für diesen reinen
Abschluss nicht erneut gefahren (kein Produktcode geändert).
