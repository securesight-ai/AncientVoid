# EPIC-P128 — Arbeitsplatz für parallele Sessions

**Status:** abgeschlossen am 29.12.2026 (am Gerät abgenommen, T000.82 bis T000.86) · **Phase:** P128 · **Dauer:** je Paket vor dem Start schätzen
**Abhängigkeit:** fachlich keine offene. [P127](EPIC-P127-modellwechsel-jede-kombination.md) ist geplant und berührt nur Paket 6 (Provider). Der offene Entwurf PR #1820 ändert `main.tsx`, `App.tsx`, `route.ts` und `PopoutShell.tsx`, vor Paket 1 und 3 abgleichen.

Startcheck am 27.12.2026 auf main 8d8ddc450. PR #1820 betrifft die Chat-Oberfläche, #1857 die Prüfungen. Die parallele Epic-Planung, aktive Sessions und Arbeitsbäume vor jedem Paket erneut abgleichen. Keine Änderung am Chat-Profil in diesem Entwurf.

## 1. Ziel

Eine offene Frage finden, die Session wechseln und zurückkehren, ohne Eingabe, Scrollposition oder Terminalfokus zu verlieren. Wer die App täglich nutzt, soll dafür mit der Zeit Tastatur und Stimme statt Maus nehmen, weil die App den schnelleren Weg im richtigen Moment zeigt. Die [Entwürfe](../docs/mockups/2026-12-27_arbeitsplatz/DESIGN.md) legen für sieben Ansichten je zwei Varianten zur Wahl vor, dazu eine Einstellungsseite und den weiteren Bildschirm. Die Auswahl vom 28.12.2026 steht unter „Entschieden“. Der Merge dieses Plans ist keine Freigabe der Oberfläche.

## 2. Scope

Seitenmenü, Sessionwechsel, mehrere Bildschirme, Tastenkürzel, Sprachbefehle, Terminal, Textdateien, Notizen, Provider und Automationen. Bestehende Rechte, Ausführungswege, Shortcuts und Direktlinks bleiben erhalten. Keine neue Shell, kein Ersatz für vim oder nano und keine automatische Ausführung. Keine Änderung an Zugangsdaten, Modellrouting oder Zeitplanlogik.

## 3. Design-Details

### Navigation und Sessionwechsel

Für neue Installationen gilt diese Reihenfolge im Seitenmenü.

1. Übersicht
2. Sessions
3. Neue Session
4. Suchen
5. Projektbaum
6. Terminal
7. Notizen
8. Entwürfe
9. Provider-Status
10. Automationen

Stand 28.12.2026: Bestandsaufnahme ist das [Funktionsinventar](../docs/funktionsinventar.md), G94 und G95 sind neu. Die offenen mobilen Fokusfälle liegen in `sim/P0002` und `sim/P0003` und gehören zu T128.4. Verborgene Seiten nennt am Handy weiter das Blatt „Mehr“, am PC die Suche. Angepasste Leisten behalten ihre sichtbare Folge, „Sessions“ kommt vor ihren Bereich.

„Weiterer Bildschirm“ und Einstellungen bleiben als fester Fuß erreichbar. Alle weiteren Einträge sind zunächst verborgen. Unter Einstellungen → Seitenmenü kann man sie einblenden, verschieben und die Vorgabe wiederherstellen. Bestehende manuelle Sortierung und Sichtbarkeit erhalten. Ausgeblendete Seiten bleiben über die Suche erreichbar. Bei offener Freigabe bleibt ein Hinweis im Sessionraster sichtbar.

Vorgabe vom 27.12.2026: Die Übersicht bleibt im Kern, wie sie ist. Leiste, Liste und seltene Aktionen lassen sich einklappen und erscheinen beim Überfahren oder per Tastatur, auf Touch bleiben sie erreichbar.

Stand 28.12.2026 (T128.23): Kopf der Übersicht (Ansichten, Archiv, Gefunden, Filter) und Kachelleiste sind ab Werk eingeklappt. Überfahren oder Tastaturfokus klappt sie schwebend auf, nichts verschiebt sich. Der Schalter hält sie offen, je Gerät gemerkt; am Handy ist er der Weg. Wer die Kachelleiste früher selbst ausgeklappt hat, behält sie offen.

Entscheidung vom 28.12.2026 (T128.24): Seitenleiste und Sessionliste blenden sich ab Werk nicht von selbst aus, die Liste klappt der Knopf ein. Unter Einstellungen → Sidebar schaltet „Linken Rand automatisch ausblenden“ es ein: Dann kommen Leiste und eingeklappte Liste, sobald die Maus den linken Rand berührt oder die Tastatur hineinspringt. Eine offene Liste bleibt stehen. Ohne Maus wirkt der Schalter nicht.

**Sessions ist ein Modal, keine Seite.** Es öffnet über ein eigenes Icon in der Seitenleiste oder per Kürzel und zeigt alle Karten in einem Raster. Der Knopf besteht schon, öffnet heute aber eine Textliste (`SessionPicker`). Diese wird ersetzt. Das Raster nutzt die Karte aus der Seitenliste (`SessionRow`) unverändert. Kein zweiter Einstieg in Kopfzeile oder Dock. Am Handy zeigt die Startseite bereits alle Karten.

**Ziel ist das zuletzt gewählte Layout-Fenster** (`ws.focus`). Das Modal nennt es im Kopf und ändert den Fokus beim Öffnen nicht.

| Fall | Verhalten |
|---|---|
| Karte anklicken oder Enter | Session erscheint im zuletzt gewählten Fenster, das Modal schließt, der Fokus geht ins Antwortfeld |
| Session liegt schon in einem anderen Fenster | Beide Fenster tauschen den Inhalt, keine doppelte Karte |
| Ein anderes Fenster ist leer | Trotzdem das gewählte Fenster. Heute füllt `openInNewTile` zuerst das leere |
| Strg+Enter oder Strg+Klick | Zusätzliches Fenster wie heute (`openAdditionalTile`) |
| Alt+1 bis Alt+4 im Modal | Zielfenster ändern, Modal bleibt offen |
| Session läuft im eigenen Browserfenster | Dieses kommt nach vorn wie heute (P34) |
| Verdrängte Session | Läuft weiter und bleibt im Raster. Ihr Entwurfstext bleibt erhalten |

Die neue Regel gilt für das Modal und für Klicks in der Seitenliste. Nur wer das Raster ausdrücklich gelöst hat, bekommt für eine neue Session weiter eine zusätzliche Kachel.

Auf Desktop sofort tippen, am Touchgerät die Softwaretastatur erst nach Tipp ins Feld öffnen. Lokal nach Titel, Projekt, Pull Request und Agent filtern. Den Branch kennt die Sessionliste des Hubs nicht. Archiv per Schalter einschließen. Laufende Eingabekomposition respektieren. Pfeile navigieren im Raster, Escape leert erst den Filter und schließt dann, der Fokus kehrt zum Auslöser zurück. Laufende Updates verschieben die fokussierte Karte nicht. Auswahl, „Du bist dran“, „Arbeitet“, „Ruhig“ und ungelesen sind getrennte Signale nach [P123](EPIC-P123-sitzungsstand-auf-einen-blick.md). Kurze Bewegung beim Öffnen, bei reduzierter Bewegung ohne Animation.

### Mehrere Bildschirme

Vorgabe vom 28.12.2026: Nicht nur einzelne Sessions, sondern die gesamte Übersicht samt Layout und Seitenleiste lässt sich herauslösen. So zeigt jeder Bildschirm eigene Sessions und bietet alle Werkzeuge.

**Heute.** Eigene Fenster (ADR-0053) zeigen genau eine Session oder ein Werkzeug, ohne Liste, Leiste und Kacheln. Wer die App zweimal öffnet, hat zwar zwei Übersichten, beide speichern aber in `ancientvoid.workspace`. Nach einem Neuladen gewinnt die letzte Änderung.

**Ziel.** „Weiterer Bildschirm“ unten in der Leiste (Vorschlag Alt+Umschalt+B, Sprache „öffne weiteren Bildschirm“) öffnet die volle App in einem neuen Browserfenster. Es trägt eine Nummer, zum Beispiel „Bildschirm 2“, übernimmt das aktuelle Layout und startet mit freien Fenstern. Das erste Fenster ändert sich nicht. Die Zahl der Bildschirme ist nicht begrenzt.

| Bereich | Regel |
|---|---|
| Je Bildschirm eigen | Layout, Fenstergrößen, offene Sessions, zuletzt gewähltes Fenster, eingeklappte Liste und Leiste |
| Überall gleich | Anmeldung, Sessionliste, Reihenfolge der Seitenleiste, Thema, Hintergrund, Kürzel und Lernstand |
| Session wählen | Erscheint im zuletzt gewählten Fenster des Bildschirms, auf dem geklickt wird |
| Session liegt auf einem anderen Bildschirm | Die Karte zeigt dessen Nummer. Beim Wählen tauschen beide Fenster den Inhalt, auch wenn eines leer ist. Entwurfstext und Reiter wandern mit |
| Anderer Bildschirm antwortet nicht binnen einer Sekunde | Die Session öffnet trotzdem hier. Kurz doppelt ist besser als verloren |
| Fenstermenü | „Auf Bildschirm … verschieben“ mit Liste der offenen Bildschirme und „Neuer Bildschirm“ |
| Einzelne Session herauslösen | Bleibt wie heute, von jedem Bildschirm aus |
| Freigabe auf einem Bildschirm erteilt | Verschwindet auf allen. Der Hub nimmt sie nur einmal an |
| Ton und Systemmeldung | Nur ein Bildschirm meldet, auch wenn der bisherige geschlossen wird |
| Bildschirm schließen | Sessions laufen weiter. Das Layout bleibt gespeichert und lässt sich wieder öffnen oder verwerfen |
| Browser-Neustart | Die vorhandene Leiste bietet je Bildschirm einen Knopf an, denn Browser erlauben je Klick nur ein Fenster |

Wo das Fenster erscheint, bestimmen Browser und Fenstermanager. Man zieht es selbst dorthin. Die Bildschirmwahl von Chromium (braucht eine Erlaubnis) ist nicht gebaut. Der Knopf erscheint ab 1280 px Breite. Handy und Tablet bleiben unverändert.

**Technik.** Eigene Adresse `/?desk=<n>`, die `Main` statt `PopoutShell` rendert. Bildschirm 1 behält `ancientvoid.workspace`, weitere nutzen `ancientvoid.workspace.<n>` und einen eigenen Schlüssel für die eingeklappte Liste. Vor dem Öffnen wird die Nummer reserviert, damit zwei Fenster nie dieselbe tragen. Der Kanal `ancientvoid.windows` bekommt das Ziel `desk` und die Nachrichten `swap` und `put`, alles streng geprüft. Welche Session wo liegt, lesen die Bildschirme aus dem gemeinsamen Speicher (Umsetzung 28.12.2026, statt einer Liste im Kanal). Ein neues ADR ergänzt ADR-0053. Kein neuer Zustand am Hub. Token und Zugangsdaten stehen nie in Adresse oder Kanal.

### Marke: überall der echte Würfel

Vorgabe vom 28.12.2026: Wo ein Logo steht, ist es der Runenwürfel aus `logo.webp` und `logo-mask.webp`. Keine nachgezeichneten oder vereinfachten Würfel.

- Ein gemeinsamer Baustein für alle Stellen: Kopfzeile neben dem Schriftzug, Sessions-Modal, Übungsblatt, Automationen, Terminal, freie Fenster und Hintergrund. Auf der Kopplungsseite bleibt die animierte Fassung.
- In der Kopfzeile 40 statt 28 px. Heute liegt die Maske im dunklen Thema einfach und wirkt klein zu blass. Unter 96 px liegt sie dreifach, dazu ein leichtes Leuchten.
- Farbe folgt `--accent`. Im hellen Thema eigene Werte ohne Leuchten.
- Zustände wie Fehler stehen als Text und Farbe daneben, nie nur am Würfel.

### Hintergrund der App

Vorgabe vom 28.12.2026: Würfel und Farbverlauf liegen sehr dezent hinter der ganzen App. Beide sind ab Werk an und unter Einstellungen → Darstellung einzeln abschaltbar.

- Eine feste Ebene hinter allem, kein Würfel je Fenster. Sie scrollt nicht mit, bewegt sich nicht und fängt keine Klicks ab.
- Würfel aus `--brand-logo-mask` mit höchstens 9 % Deckkraft und rund zwei Dritteln der Fensterhöhe (Nachtrag vom 28.12.2026: dezenter und kleiner). Verlauf in `--accent` oben rechts mit höchstens 10 %, ein kühler Ton unten links mit höchstens 5 %. Beides folgt Thema und Akzentfarbe, im hellen Thema eigene Werte.
- Fenster und Karten sind leicht durchscheinend. Terminalausgabe, Editor und aufklappende Menüs bleiben deckend. Im Modal liegt derselbe Hintergrund, die Seite darunter scheint nicht durch.
- Bei `prefers-contrast: more` und `forced-colors` entfällt die Ebene.
- Die Wahl gilt je Gerät (`ancientvoid.bgCube`, `ancientvoid.bgGradient`, nur `"0"` heißt aus) und wirkt sofort ohne Neuladen.

### Tastatur und Sprache lernen

**Befund vom 27.12.2026.** Die Einstellung „Shortcut-Hinweise“ (P51 T51.8) arbeitet wie gebaut. Sie ist ab Werk an und unter Einstellungen → Darstellung abschaltbar. 15 Unit-Tests und 20 E2E-Tests sind grün. Als Lernhilfe trägt sie trotzdem kaum. Messung in der Demo bei 1440 × 900 px:

| Beobachtung | Folge |
|---|---|
| 5 von 72 sichtbaren Knöpfen kennen ein Kürzel | Die meisten Klicks lehren nichts |
| Neue Session, Projektbaum, Terminal, Notizen und Einstellungen in der Leiste bleiben still | Der Projektbaum hat Strg+Umschalt+E, der Knopf nennt es nicht |
| Hinweis bei Klick 1, 4 und 10, danach nie wieder | Wer nur klickt, wird nach zehn Klicks nicht mehr erinnert |
| Eine einzige Nutzung gilt als gelernt | Zufall zählt als Können |
| Der Stand liegt nur im Speicher und fällt beim Neuladen weg | Gelerntes erscheint wieder, Vergessenes wird nicht erkannt |
| Am Handy zeigt die Lupe „Strg+K“ | Hinweis ohne Tastatur ist nutzlos |
| Der Hinweis nennt nur die Taste | Weder Aktion noch Sprachweg |
| Alt+N diktiert nur Text ins Feld | Ein gesprochener Befehl braucht Strg+K, Alt+N, Sprechen, Alt+N, Enter |
| Der Befehlskatalog kennt weder Fenster, Layout, Sessions-Modal noch „nächste Frage“ | Die häufigsten Wege gehen nicht per Stimme |

**Ein Katalog für alle Wege.** Jede Aktion hat eine ID mit Name, Kürzel und Sprachbeispiel. Knöpfe, `?`-Übersicht, Hinweise und die Beispiele der Befehlsleiste lesen daraus. `shortcut-registry.ts` bleibt die Quelle der Kürzel, `COMMANDS` (ADR-0027) die der Befehle. Ein Test hält beide zusammen. Keine zweite Ausführung.

**Lernstand je Aktion, nur auf dem Gerät** (`ancientvoid.shortcutLearning.v1`). Er enthält Zähler und Datum je Aktions-ID, keine Texte und keine Inhalte, und geht nicht an den Hub.

| Stand | Bedingung | Hinweis |
|---|---|---|
| Neu | Noch keine Nutzung per Taste oder Stimme | Klick 1, 4, 10, danach jeder 25. |
| Übt | 1 oder 2 Nutzungen | Klick 1, 4, 10 seit der letzten Nutzung |
| Sitzt | 3 Nutzungen an mindestens 2 Tagen | Keiner |
| Vergessen | Saß schon, dann 3 Klicks in Folge ohne Taste oder Stimme | Sofort einer, danach wieder „Übt“ |

Höchstens ein Hinweis zugleich, 30 Sekunden Abstand, sechs je Stunde. Keiner während Diktat oder Tippen.

**Der Hinweis ist ein kleines Pop-up von unten** (Vorgabe vom 28.12.2026). Er kommt nur, wenn für den Klick ein Kürzel existiert, gleitet dezent ein und verschwindet nach gut 3 Sekunden von selbst. Eine Zeile mit Aktion, Taste und Sprachbeispiel, zum Beispiel „Sessions öffnen Alt+S oder „zeig alle Sessions““. Er steht über dem Eingabefeld, verdeckt weder Senden noch Freigabe-Knöpfe und fängt keine Klicks ab. Bei reduzierter Bewegung blendet er nur ein und aus.

**Passend zum Gerät.** Mit Maus oder erkannter Tastatur zeigt er die Taste. Bei Touch zeigt er den Sprachbefehl, sofern eine Erkennung eingerichtet ist, sonst nichts.

**Keine dauerhafte Anzeige.** Leiste, Modal und Knöpfe zeigen ab Werk keine Kürzel. Als Zusatzoption gibt es „Kürzel an Knöpfen“ mit den Stufen Aus (Vorgabe), Alt halten und Immer. „Alt halten“ zeigt sie nach 400 ms, Loslassen oder Fensterwechsel blendet sie aus, Alt+Tab und Alt-Kombinationen lösen nichts aus. Am Touchgerät entfällt die Option.

**`?` wird zum Übungsblatt** mit Suche, Lernstand, Sprachbeispielen und drei Vorschlägen. Vorn stehen die Aktionen, die am häufigsten geklickt werden.

**Einstellung.** „Kürzel lernen“ ist ab Werk an und steht in einer eigenen Gruppe „Tastatur und Sprache“. Aus heißt: keine Hinweise, alle Kürzel wirken weiter. Ein bestehendes „aus“ (`ancientvoid.shortcutHints = 0`) bleibt aus. Darunter ein Beispiel des Hinweises, „Kürzel an Knöpfen“, Sprachvorschläge und „Lernstand zurücksetzen“.

**Vorschlag für neue Kürzel.** Bestehende bleiben unverändert. Jede Zeile wird vor dem Bau gegen Firefox, Chromium, macOS, Windows, Omarchy und das Terminal geprüft und in [`tastatur-kollisionen.md`](../docs/tastatur-kollisionen.md) eingetragen. Alt+M ist am Entwicklungsrechner vergeben.

| Aktion | Kürzel | Sprachbeispiel |
|---|---|---|
| Sessions öffnen | Alt+S | „zeig alle Sessions“ |
| Nächste offene Frage | Alt+J | „nächste Frage“ |
| Antwortfeld | Alt+A | „antworte: …“ |
| Neue Session | Alt+Umschalt+N | „neue Session“ |
| Befehl sprechen | Alt+B | alles aus dem Katalog |
| Terminal | Alt+T | „öffne Terminal“ |
| Notizen | Alt+O | „öffne Notizen“ |
| Liste einklappen | Alt+G | „Liste ausblenden“ |
| Weiterer Bildschirm | Alt+Umschalt+B | „öffne weiteren Bildschirm“ |
| Fenster 1 bis 4 (besteht) | Alt+1–4 | „Fenster zwei“ |
| Layout wechseln (besteht) | Alt+L | „nächstes Layout“ |

Im fokussierten Terminal gehören Alt-Kombinationen der Shell (Alt+B springt dort ein Wort zurück). Nur Alt+1–4 und Alt+S sollen die App erreichen. Heutiges Verhalten zuerst messen.

**Befehl sprechen.** Alt+B öffnet die Befehlsleiste und hört sofort zu. Lesende Schritte wie Seite, Fenster oder Session öffnen laufen direkt. Schreibende zeigen den Plan und brauchen Enter. Der erkannte Text bleibt sichtbar und änderbar, Escape bricht ab. Bei mehreren Treffern fragt die App nach. Alt+N bleibt Diktat, beide sind sichtbar verschieden. **Freigaben, Passkeys und Zugangsdaten gehen nie per Stimme** (ADR-0007, `USER_ONLY_FLOWS`). „Nächste Frage“ springt nur hin, entschieden wird mit Taste oder Tipp.

**Entschieden am 28.12.2026**

1. Varianten nach Empfehlung: Übersicht A, Sessions-Modal A, Lernen A und B, Terminal A mobil und B am Desktop, Notizen B am Desktop und A mobil, Provider B, Automationen A.
2. Die Kürzelliste gilt, vorbehaltlich der Kollisionsprüfung in T128.12.
3. Ein Klick in der Seitenliste öffnet ebenfalls im zuletzt gewählten Fenster. Beide Listen wirken gleich.
4. Firefox behält Alt+1–4 für seine Tabs. Stimme und Modal sind dort der Ausweg.

### Terminal und Notizen

Host und Pfad fest anzeigen. Nur die Ausgabe scrollt. Eingabe und Sondertasten bleiben oberhalb der Bildschirmtastatur. Fokus und Terminalinstanz bei Größenwechsel erhalten. Ausgabe als markierbaren Text öffnen, Kopiererfolg erst nach Bestätigung anzeigen. Mehrzeiliges Einfügen zeigt Ziel und Zeilenumbrüche. Ohne sicheren Einfügemodus nur in einen editierbaren Puffer übernehmen. Keine automatische Eingabetaste.

Datei über Projektbaum oder expliziten Pfad am verifizierten Host öffnen. Editor mit Pfad, Kodierung, Zeilenenden, Einrückung und Diff. Projektformatter nur auf Wunsch mit Vorschau. Speichern nur über autorisierten Dateizugriff mit Versionsprüfung, nie durch simulierte Tastendrücke. Bei fehlendem Zugriff nur Entwurf. [P49](EPIC-P49-knowledge-vault-notizen.md) um zuletzt genutzte Ordner, angeheftete Notizen, echte Markdown-Vorschau und sichtbaren Speicherzustand ergänzen. Konflikte erhalten beide Fassungen.

Stand 28.12.2026: gebaut, mit Grenzen. „Formatieren“ ordnet JSON im Hub selbst an und startet sonst den Formatter der Sprache (T128.21). Welcher das ist, steht unter Einstellungen → Formatter für 15 Sprachen: automatisch, fest gewählt oder aus (T128.22). PowerShell, Swift, Kotlin, C#, Svelte und XML haben keinen. Programme aus dem Projekt laufen erst nach dessen Freigabe, derselben wie für `tsc` ([ADR-0058](../docs/adr/0058-projekt-explorer-dateizugriff.md) §9). Der Hub installiert keinen Formatter, die Einstellung nennt den Befehl. sql-formatter kennt ohne eigene Konfiguration nur Standard-SQL, `$1::text` lehnt er ab. Speichern hält bei Syntaxfehlern in JSON und Python an und formatiert automatisch nur, was vorher schon sauber war. Änderungen von Agenten laufen nicht durch den Editor. Ist der Einfügemodus der Shell aus, geht nur eine einzelne Zeile hinaus. Texte über 100 000 Zeichen lehnt das Terminal ab, sie gehören in eine Datei. Der Dateieditor schreibt nur auf dem Rechner des Hubs.

### Provider und Automationen

Pro eindeutiger Anbieter-, Konto- und Hostkennung Katalog, Konfiguration und Messquellen abgleichen. Eine Prüftabelle dokumentiert je Feld Quelle, Einheit, Zeitraum, Abrufzeit und Gültigkeit. Erreichbarkeit, Anmeldung, Modellverfügbarkeit und Restkontingent separat zeigen. Unbekannt, veraltet, offline, nicht konfiguriert und gemessene Null unterscheiden. [P118](EPIC-P118-lokale-modelle-zustand.md) liefert den lokalen Bezug. Keine Geheimnisse im Diagnosebereich.

Automationen zeigen Ziel, nächste Ausführung mit Zeitzone, letzte Ergebnisse und Pause. A stellt Fehler nach oben, B sortiert nach Uhrzeit. Details öffnen Laufprotokoll und Wiederholung mit Bestätigung. Erstellen oder Bearbeiten öffnet rechts einen Editor, mobil eine eigene Ansicht. Vor Speichern zwei tatsächliche Folgetermine zeigen. Leerer Bestand bietet ein inaktives Beispiel.

Stand 28.12.2026: gebaut. Prüftabelle der Provider-Seite, dieselben Spalten stehen je Karte unter „Herkunft der Angaben“:

| Angabe | Quelle | Einheit | Zeitraum | Gilt als alt |
|---|---|---|---|---|
| Verbindung, Programm | Versionsabfrage auf dem Hub | – | – | nur ohne Hub-Verbindung |
| Verbindung, Endpoint | Anfrage des Hubs ohne Schlüssel | HTTP-Status | – | nach 1 Stunde |
| Verbindung, lokale Engine | Inferenz-Abfrage des Hubs | – | – | nach 2 Minuten |
| Anmeldung | Fehler des Modellkatalogs oder Kontingentmeldung | – | – | nach 1 Stunde |
| Modelle | Modellkatalog des Programms, sonst Einstellungen | Anzahl | – | nur ohne Hub-Verbindung |
| Kontingent | Meldung aus einer Session | Prozent verbraucht | Fenster des Anbieters | nach 1 Stunde oder am Fensterende |

Grenzen: Kein Programm meldet seinen Anmeldestand selbst, ohne Beleg steht dort „unbekannt“. Der Hub kennt vom Endpoint-Schlüssel nur den Hash und kann ihn nicht prüfen. Kontingente stehen im Speicher des Hubs und fehlen nach dessen Neustart bis zur nächsten Meldung. Den Zustand je lokalem Modell bringt erst P118. Die Vorschau der Automationen rechnet der Hub mit der Funktion des Schedulers.

## 4. Aufgaben

Umsetzung in sechs Paketen, je Paket eigene PRs und eine Abnahme am Gerät. Jedes Paket ist für sich nutzbar.

| Paket | Inhalt | Aufgaben |
|---|---|---|
| 1 Fenster und Sessions | Öffnen im zuletzt gewählten Fenster, Modal, Menüvorgabe | T128.1, T128.9, T128.3, T128.2 |
| 2 Aussehen | Würfel überall, Hintergrund mit Schaltern | T128.20, T128.15 |
| 3 Mehrere Bildschirme | Eigener Arbeitsplatz je Bildschirm, Tausch, Last | T128.16 bis T128.19 |
| 4 Tasten und Sprache | Katalog, Lernstand, Kürzel, Hinweis, Befehl sprechen | T128.10 bis T128.14 |
| 5 Terminal und Notizen | Terminalfehler, Dateien, Notizen | T128.4 bis T128.6, T128.21, T128.22 |
| 6 Provider und Automationen | Messquellen, Zeitpläne | T128.7, T128.8 |

Paket 3 braucht Paket 1. Die Pakete 2, 5 und 6 sind unabhängig. Das Kürzel für „Weiterer Bildschirm“ folgt mit Paket 4.

Schon vorhanden, hier nur erhalten: direktes Löschen im Drei-Punkte-Menü der Karte, eine laufende Session wird vorher gestoppt, und die Sortierung nach Zustand aus [P123](EPIC-P123-sitzungsstand-auf-einen-blick.md).

- [x] T128.1 Bestehende Funktionen und mobile Fokusfälle inventarisieren, ausgewählte Variante ausarbeiten (K2, K10).
- [x] T128.2 Menüvorgabe, Migration und Rücksetzen isoliert testen (K7).
- [x] T128.3 `SessionPicker` durch das Modal mit Kartenraster ersetzen, samt Tastatur, Touch, Status und Archiv (K2, K8).
- [x] T128.4 Terminalfehler reproduzieren, Viewport und Kopieren getrennt beheben. An sim/P0002 und P0003 anschließen (K2, K10).
- [x] T128.5 Dateiänderungen und Einfügen separat absichern, große Inhalte über vorhandene Blob-Pfade führen (K5, K7).
- [x] T128.6 Notizen mit Vorschau, Konflikt- und Wiederaufnahmefall testen (K7, K10).
- [x] T128.7 Fehlende Provider und fehlerhafte Felder zuerst mit anonymisierten Daten belegen, dann Zuordnung und Anzeige korrigieren (K10).
- [x] T128.8 Automationen samt Leerzustand, Fehler, Pause und Sommerzeitwechsel testen (K7, K10).
- [x] T128.9 Öffnen im zuletzt gewählten Fenster als reine Funktion in `tiles.ts` mit den Fällen der Tabelle, dann in Modal und Seitenliste nutzen (K2, K7).
- [x] T128.10 Gemeinsamer Aktionskatalog und Test gegen Lücken. Vorhandene Kürzel an alle passenden Knöpfe binden (K10).
- [x] T128.11 Lernstand mit „vergessen“, Gerätebezug, Obergrenze und Übernahme der alten Einstellung (K7).
- [x] T128.12 Neue Kürzel nach Kollisionsprüfung und Messung im Terminal (K2).
- [x] T128.13 Hinweis als Pop-up von unten, Übungsblatt in `?`, Einstellungsgruppe „Tastatur und Sprache“ samt Zusatzoption „Kürzel an Knöpfen“ (K2, K10).
- [x] T128.14 Befehl sprechen und Katalog um Fenster, Layout, Modal und nächste Frage erweitern. ADR-0027 ergänzen (K6).
- [x] T128.15 Hintergrundebene mit Würfel und Farbverlauf, zwei Schalter unter Darstellung, helles Thema und Kontrast prüfen (K10).
- [x] T128.16 ADR zu mehreren Bildschirmen. Arbeitsplatz je Bildschirm speichern, Nummer reservieren, alten Stand als Bildschirm 1 übernehmen (K7).
- [x] T128.17 „Weiterer Bildschirm“ in Leiste und Befehlen, volle App unter `/?desk=<n>`, Nummer im Kopf, Wiederherstellen nach Neustart (K2, K7). Nach T128.16.
- [x] T128.18 Sessions zwischen Bildschirmen tauschen und verschieben, Nummer an der Karte, bestätigte Nachricht mit Rückfall (K2, K7). Nach T128.9 und T128.17.
- [x] T128.19 Ton und Meldungen nur einmal, Last mit drei Bildschirmen zu je vier Sessions messen (K2).
- [x] T128.20 Baustein für den Würfel, alle Logo-Stellen umstellen, Kopfzeile auf 40 px, helles Thema prüfen (K10).
- [x] T128.21 Text im Editor prüfen und mit den Regeln des Projekts formatieren, Projektwerkzeuge erst nach Freigabe (K7).
- [x] T128.22 Formatter je Sprache mit Einstellung, fehlende Programme samt Befehl nennen (K7). Nach T128.21.
- [x] T128.23 Kopf der Übersicht und Kachelleiste ab Werk einklappen, Aufklappen beim Überfahren, Schalter für Handy und PC (K7).
- [x] T128.24 Linken Rand auf Wunsch ausblenden, ab Werk aus, Schalter unter Einstellungen → Sidebar (K7).
- [x] T128.25 Notizen im gewählten Aufbau: Kopf der Sammlung, Index und Blatt, am PC nebeneinander, schmal nacheinander (K10).

## 5. Acceptance Criteria

- **AC-P128-1:** Wenn ein angepasstes Gerät aktualisiert wird, dann bleiben Reihenfolge und ausgeblendete Einträge erhalten (← PM128-1). Beweis durch Migrationstest mit zweitem Start und frischem Profil.
- **AC-P128-2:** Wenn 20 Sessions aktualisiert werden, dann bleibt der aktive Treffer stabil und der lokale Filter zeigt binnen 200 ms das Ergebnis (← PM128-2). Beweis durch Playwright mit 30 Events/s, Escape und Fokusprüfung.
- **AC-P128-3:** Wenn die Tastatur fünfmal öffnet und schließt, dann bleiben Eingabe und mindestens 44 × 44 px große Tasten erreichbar (← PM128-3). Beweis durch Viewport-Spec, Kopierfehler und dokumentierten Gerätetest in P000.
- **AC-P128-4:** Wenn sich die Datei extern ändert oder der Host wechselt, dann bleibt der Entwurf erhalten und es erfolgen weder Schreibzugriff noch Shell-Eingabe (← PM128-4). Beweis durch Konflikttest für Terminal und Notizen sowie mehrzeilige Einfügeprobe.
- **AC-P128-5:** Wenn eine Quelle ausfällt, dann bleiben alle konfigurierten Anbieter sichtbar und fehlende Werte erscheinen nie als Null (← PM128-5). Beweis durch Fixture mit zwei Konten, echtem Nullwert, fehlender und alter Messung.
- **AC-P128-6:** Wenn die Uhr umgestellt wird, dann entsprechen beide Vorschautermine dem Scheduler, pausierte Aufgaben versprechen keinen Start (← PM128-6). Beweis durch Zeitfixtures für beide Wechsel in Europe/Berlin und automations.spec.ts.
- **AC-P128-7:** Wenn eine Karte im Modal gewählt wird, dann erscheint die Session im zuletzt gewählten Fenster, auch bei leerem Nachbarfenster oder wenn sie schon anderswo offen ist, und keine Session steht doppelt (← PM128-7). Beweis durch Unit-Tests für jede Tabellenzeile und E2E mit zwei und vier Fenstern samt erhaltenem Entwurfstext.
- **AC-P128-8:** Wenn eine Aktion saß und dreimal in Folge geklickt wird, dann kommt genau ein Hinweis, auch nach einem Neuladen. Bei „aus“ kommt keiner, ein frisches Profil steht auf „an“, ein altes „aus“ bleibt aus (← PM128-8). Beweis durch Unit-Tests mit gestellter Uhr und E2E mit Neuladen.
- **AC-P128-9:** Wenn eine der elf Aktionen aus der Kürzeltabelle einen sichtbaren Knopf hat, dann nennt der Hinweis nach dem Klick sein Kürzel und ist nach 4 Sekunden weg. Ab Werk steht kein Kürzel dauerhaft an einem Knopf, und am Touchgerät erscheint nie eine Taste (← PM128-8). Beweis durch Katalogtest und E2E mobil und Desktop. Ausgangswert 5 von 72 Knöpfen.
- **AC-P128-10:** Wenn ein Kürzel im Terminal oder Textfeld gedrückt wird, dann geht keine Eingabe verloren und keine Shell-Taste wird umgedeutet (← PM128-9). Beweis durch E2E mit Terminalfokus und die ergänzte Kollisionstabelle.
- **AC-P128-11:** Wenn ein Befehl gesprochen wird, dann läuft ein lesender Schritt ohne weitere Taste, ein schreibender erst nach Enter und eine Freigabe nie (← PM128-10). Beweis durch Parser-Tests, E2E mit gestellter Erkennung und K6-Messung.
- **AC-P128-12:** Wenn eine offene Freigabe in einer anderen Session wartet, dann ist sie mit höchstens zwei Tastendrücken sichtbar und mit höchstens drei beantwortet (← PM128-9). Beweis durch E2E ohne Maus.
- **AC-P128-13:** Wenn Würfel und Verlauf an sind, dann bleibt Text in hellem und dunklem Thema bei mindestens 4,5 : 1, und jeder Schalter entfernt nur seine Ebene, auch nach Neuladen (← PM128-11). Beweis durch Kontrastmessung über der hellsten Stelle, E2E für beide Schalter und Scrollmessung mit vier Fenstern vorher und nachher.
- **AC-P128-14:** Wenn drei Bildschirme offen sind und jeder ein anderes Layout hat, dann behält jeder nach Neuladen und Browser-Neustart sein Layout und seine Sessions, und Seitenleiste, Suche, Terminal und Modal arbeiten auf jedem (← PM128-12). Beweis durch E2E mit drei Seiten und Übernahme eines alten Stands.
- **AC-P128-15:** Wenn eine Session gewählt wird, die auf einem anderen Bildschirm liegt, dann tauschen beide Fenster den Inhalt, ungesendeter Text bleibt erhalten und keine Session geht verloren, auch wenn der andere Bildschirm nicht antwortet (← PM128-13). Beweis durch Unit-Tests des Protokolls und E2E mit abgeschnittenem Kanal.
- **AC-P128-16:** Wenn drei Bildschirme je vier Sessions zeigen, dann bleibt K2 eingehalten, und eine neue Frage löst genau einen Ton und eine Systemmeldung aus (← PM128-14). Beweis durch Messlauf und E2E, auch nach Schließen des meldenden Bildschirms.
- **AC-P128-17:** Wenn ein Logo erscheint, dann ist es der Runenwürfel aus der gemeinsamen Quelle, in der Kopfzeile bei 360 bis 1440 px mindestens 40 px groß und in beiden Themen erkennbar (← PM128-15). Beweis durch Test auf den gemeinsamen Baustein und Bildvergleich je Thema.
- **AC-P128-18:** Wenn eine Datei im Editor gespeichert wird, dann hält kaputtes JSON oder Python das Speichern an, eine vorher saubere Datei bleibt sauber, eine unsaubere ändert sich nur dort, wo getippt wurde, und kein Programm des Projekts läuft vor dessen Freigabe (← PM128-4). Beweis durch Unit-Tests, Vergleich über alle JSON-Dateien des Repos und E2E.
- **AC-P128-19:** Wenn für eine Sprache ein Formatter gewählt oder abgeschaltet wird, dann gilt das sofort im Editor und nach Neuladen. „Automatisch“ nimmt zuerst den des Projekts, und ein fehlendes Programm wird mit Installationsbefehl genannt (← PM128-4). Beweis durch Unit-Tests, E2E und Probe jeder Sprache mit dem echten Programm.
- **AC-P128-20:** Wenn ein frisches Profil die Übersicht öffnet, dann zeigt ihr Kopf ein Bedienelement und die Kachelleiste zwei. Überfahren oder Fokus zeigt den Rest, ohne Karten oder Kacheln zu verschieben, und der Schalter wirkt auch nach Neuladen, am Handy per Tipp (← PM128-1). Beweis durch E2E mobil und Desktop.
- **AC-P128-21:** Wenn „Linken Rand automatisch ausblenden“ aus ist (Vorgabe), dann bleibt alles wie bisher. Ist es an, dann sind Seitenleiste und eingeklappte Liste verborgen und kommen beim Berühren des Rands, ohne Kacheln zu verschieben, auch nach Neuladen (← PM128-1). Beweis durch Unit-Tests und E2E.
- **AC-P128-22:** Wenn ein Notizen-Ordner offen ist, dann zeigt die Seite Kopf mit Anzahl und „Neue Notiz“, die angehefteten zuerst und die Notiz als Blatt. Ab 1280 px stehen Liste und Notiz nebeneinander, am Handy hat der Text die ganze Breite (← PM128-1). Beweis durch E2E mobil und Desktop.

## 6. Premortem

1. **PM128-1** Neue Vorgaben verdrängen persönliche Menüs. Nur unangepasste Profile migrieren.
2. **PM128-2** Statuswechsel verschieben die angezielte Karte. Auswahl per ID stabilisieren.
3. **PM128-3** Tastaturwechsel baut das Terminal neu auf. Nur die sichtbare Höhe anpassen.
4. **PM128-4** Einfügen führt Befehle aus oder überschreibt fremde Änderungen. Puffer, Zielprüfung und Versionsvergleich trennen.
5. **PM128-5** Ein fehlender Messpunkt wirkt wie verbrauchtes Kontingent. Herkunft und Alter erhalten.
6. **PM128-6** Lokale Uhrzeit täuscht einen Lauf vor. Vorschau aus dem Scheduler beziehen.
7. **PM128-7** Die Auswahl landet im falschen Fenster oder verdrängt ungesendeten Text. Ziel im Modal nennen, Fokus beim Öffnen einfrieren, Entwurf je Session halten.
8. **PM128-8** Hinweise nerven und werden abgeschaltet. Obergrenze, Ruhe nach Können, Hinweis passend zum Gerät.
9. **PM128-9** Neue Kürzel kollidieren mit Browser, Fenstermanager oder Shell. Erst Tabelle und Messung, dann Bindung.
10. **PM128-10** Ein Verhörer löst eine Aktion aus. Schreibendes nur nach Enter, Freigaben nie per Stimme, Text sichtbar halten.
11. **PM128-11** Der Hintergrund stört beim Lesen oder kostet Bildrate am Handy. Obergrenze der Deckkraft, eine Ebene ohne Unschärfe und Bewegung, einzeln abschaltbar.
12. **PM128-12** Bildschirme überschreiben sich gegenseitig das Layout. Ein Speicherplatz je Nummer, Nummer vor dem Öffnen reservieren.
13. **PM128-13** Eine Session verschwindet beim Tausch zwischen zwei Fenstern. Erst hier zeigen, dann dort nach Bestätigung ersetzen.
14. **PM128-14** Viele Fenster vervielfachen Töne, Verbindungen und Last. Ein meldendes Fenster, Verbindungen je Fenster zählen, vor der Freigabe messen.
15. **PM128-15** Neue Ansichten bringen wieder eigene Logos mit. Ein Baustein, Test gegen Kopien.

## 7. Definition of Done

Je Paket gezielte Tests, Lint, Typecheck und passende E2E-Fälle. Abnahme bei 360, 390, 820, 1180 und 1440 px mit Tastatur, Touch und reduzierter Bewegung. Vorher und nachher dieselben Aufgaben messen. Keine verlorene Funktion, keine verdeckte Primäraktion. Echte Gerätetermine bei Umsetzung in P000 aufnehmen.

## 8. Retro

**Zeitraum:** 27. bis 28.12.2026. **Pull Requests:** #1887 (Plan), #1890, #1892, #1893, #1894, #1895, #1897 und das Paket aus T128.7/T128.8. Die ADRs kamen mit #1898.

### AC-Matrix

| AC | Stand | Beleg | Bemerkung |
|---|---|---|---|
| AC-P128-1 | 🟢 | `apps/pwa/test/app/shell/sidebar.test.ts`, `e2e/specs/seitenmenue.spec.ts` | |
| AC-P128-2 | 🟢 | `sessions-modal.spec.ts`, 20 Sessions bei 30 Meldungen je Sekunde | |
| AC-P128-3 | 🟡 | `terminal-eingabe.spec.ts`, `use-terminal-clipboard.test.ts` | Echte Softwaretastatur offen, T000.85 |
| AC-P128-4 | 🟢 | `use-file-editor.test.ts`, `use-vault-hooks.test.ts`, `paste.test.ts`, `terminal-eingabe.spec.ts` | |
| AC-P128-5 | 🟢 | `provider-facts.test.ts`, `use-providers.test.ts`, `provider-status.spec.ts` | Echte Zugänge in T000.86 |
| AC-P128-6 | 🟢 | `apps/hub/test/features/automations/preview.test.ts`, `automations.spec.ts` | Beide Umstellungen, Vorschau gleich Scheduler |
| AC-P128-7 | 🟢 | `workspace/tiles.test.ts`, `sessions-modal.spec.ts` | |
| AC-P128-8 | 🟢 | `key-learning.test.ts`, `kuerzel-lernen.spec.ts` | |
| AC-P128-9 | 🟢 | `key-actions.test.ts`, `kuerzel-lernen.spec.ts` | 23 von 67 sichtbaren Knöpfen tragen ein Kürzel, vorher 5 von 72 |
| AC-P128-10 | 🟢 | `kuerzel-lernen.spec.ts`, `docs/tastatur-kollisionen.md` | |
| AC-P128-11 | 🟡 | `taught-phrases.test.ts`, `listen-once.test.ts`, `kuerzel-lernen.spec.ts` | K6 mit echtem Mikrofon nicht gemessen, T000.84 |
| AC-P128-12 | 🟢 | `next-question.test.ts`, `kuerzel-lernen.spec.ts` | |
| AC-P128-13 | 🟡 | `backdrop.test.ts`, `backdrop.spec.ts`, [Messbericht](../docs/messlauf/2026-12-28-p128-bildschirme-hintergrund.md) | Kontrast und Schalter erfüllt. Gemessen ist die Zeit vom Ereignis bis zur Anzeige, das Scrollen selbst nicht, T000.82 |
| AC-P128-14 | 🟢 | `desks.test.ts`, `bildschirme.spec.ts` | |
| AC-P128-15 | 🟢 | `desks.test.ts`, `bildschirme.spec.ts`, auch ohne Antwort des anderen Bildschirms | |
| AC-P128-16 | 🟡 | `sound-leader.test.ts`, `bildschirme.spec.ts`, Messbericht | Ton und Meldung erfüllt. Drei mal vier dauernd schreibende Sessions hielten 200 ms nicht: 2,7 bis 4,8 % darüber, ein Lauf 42 %, bei belastetem Rechner. T000.83 |
| AC-P128-17 | 🟢 | `brand-logo.test.ts`, `branding.spec.ts` | Aussehen am Gerät in T000.82 |
| AC-P128-18 | 🟢 | `format.test.ts`, `use-file-editor.test.ts`, `file-viewers.spec.ts` | Nachtrag, dazu Probe mit echtem ruff, black, prettier und biome |
| AC-P128-19 | 🟢 | `format.test.ts`, `diagnostics.routes.test.ts`, `formatter-settings.spec.ts` | Alle 11 Programme echt geprüft, JSON ist eingebaut |
| AC-P128-20 | 🟢 | `uebersicht-einklappen.spec.ts`, `prefs.test.ts` | Nachtrag. Kachelleiste 2 statt 15, Kopf 1 statt 6 Bedienelemente |
| AC-P128-21 | 🟢 | `edge-hide.test.ts`, `linker-rand.spec.ts` | Nachtrag |
| AC-P128-22 | 🟢 | `vault.spec.ts` | Nachtrag, der Aufbau fehlte bis zur Rückmeldung (`sim/P0028`) |

17 erfüllt, 4 teilweise, 0 offen.

### Premortem

Eingetreten ist PM128-14, Last mit vielen Fenstern: K2 hält mit einem Verlauf je Bildschirm, nicht sicher mit vier. PM128-11 traf nur ohne Grafikkarte und nur leicht zu. Für die übrigen Risiken gibt es Tests, im Alltag sind sie noch nicht geprüft.

### Erkenntnisse

1. Erst messen, dann bauen half bei Provider-Seite und Kürzeln: `sim/P0016`, `sim/P0020` und `sim/P0021` belegen das Fehlbild vor der Änderung.
2. Betroffene Specs reichen nicht immer. Der volle Lauf vor #1897 fand zwei rote Tests, einer stammte aus #1894 (`media-hub.spec.ts`, neuer Knopf in knapper Breite). Pull Requests nach main fahren kein E2E.
3. Die neue Provider-Karte zeigte zuerst nur ein Kontingentfenster und keine Adapterversion. Das fiel erst durch zwei ältere Tests auf (`harness.spec.ts`, `navigation.spec.ts`), beides ist wieder da.
4. Die Vorgabe vom 27.12.2026, seltene Aktionen einzuklappen, stand nur im Text und hatte weder Aufgabe noch AC. Deshalb fiel erst bei der Nutzung auf, dass sie fehlte (`sim/P0026`).

### Action Items

- **AI-P128-1:** K2 mit drei Bildschirmen zu je vier Sessions auf ruhigem Rechner messen. Zurück als T000.83.
- **AI-P128-2:** K6 mit echtem Mikrofon messen. Zurück als T000.84.
- **AI-P128-3:** Projektformatter: erledigt mit T128.21 und T128.22, auf der vorhandenen Projekt-Freigabe.
