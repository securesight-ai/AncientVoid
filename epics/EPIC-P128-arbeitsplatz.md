# EPIC-P128 — Arbeitsplatz für parallele Sessions

**Status:** geplant 2026-12-27 · **Phase:** P128 · **Dauer:** nach Auswahl schätzen
**Abhängigkeit:** [P127](EPIC-P127-modellwechsel-jede-kombination.md) ist geplant. Vor Implementierung Exit-Kriterien und DoD erneut prüfen. Hier nur Entwurf und Planung.

Startcheck am 27.12.2026 auf main 8d8ddc450. PR #1820 betrifft die Chat-Oberfläche, #1857 die Prüfungen. Die parallele Epic-Planung, aktive Sessions und Arbeitsbäume vor jedem Paket erneut abgleichen. Keine Änderung am Chat-Profil in diesem Entwurf.

## 1. Ziel

Eine offene Frage finden, die Session wechseln und zurückkehren, ohne Eingabe, Scrollposition oder Terminalfokus zu verlieren. Wer die App täglich nutzt, soll dafür mit der Zeit Tastatur und Stimme statt Maus nehmen, weil die App den schnelleren Weg im richtigen Moment zeigt. Die [Entwürfe](../docs/mockups/2026-12-27_arbeitsplatz/DESIGN.md) legen für sieben Ansichten je zwei Varianten zur Wahl vor, dazu eine Einstellungsseite. Die Freigabe erfolgt pro Ansicht in Entwürfe. Der Merge dieses Plans ist keine Freigabe der Oberfläche.

## 2. Scope

Seitenmenü, Sessionwechsel, Tastenkürzel, Sprachbefehle, Terminal, Textdateien, Notizen, Provider und Automationen. Bestehende Rechte, Ausführungswege, Shortcuts und Direktlinks bleiben erhalten. Keine neue Shell, kein Ersatz für vim oder nano und keine automatische Ausführung. Keine Änderung an Zugangsdaten, Modellrouting oder Zeitplanlogik.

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

Einstellungen bleiben als fester Fuß erreichbar. Alle weiteren Einträge sind zunächst verborgen. Unter Einstellungen → Seitenmenü kann man sie einblenden, verschieben und die Vorgabe wiederherstellen. Bestehende manuelle Sortierung und Sichtbarkeit erhalten. Ausgeblendete Seiten bleiben über die Suche erreichbar. Bei offener Freigabe bleibt ein Hinweis im Sessionraster sichtbar.

Vorgabe vom 27.12.2026: Die Übersicht bleibt im Kern, wie sie ist. Leiste, Liste und seltene Aktionen lassen sich einklappen und erscheinen beim Überfahren oder per Tastatur, auf Touch bleiben sie erreichbar.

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

Die neue Regel gilt für das Modal. Ob sie auch für Klicks in der Seitenliste gelten soll, steht unter „Offen zur Entscheidung“.

Auf Desktop sofort tippen, am Touchgerät die Softwaretastatur erst nach Tipp ins Feld öffnen. Lokal nach Titel, Projekt, Branch und Agent filtern. Archiv per Schalter einschließen. Laufende Eingabekomposition respektieren. Pfeile navigieren im Raster, Escape leert erst den Filter und schließt dann, der Fokus kehrt zum Auslöser zurück. Laufende Updates verschieben die fokussierte Karte nicht. Auswahl, „Du bist dran“, „Arbeitet“, „Ruhig“ und ungelesen sind getrennte Signale nach [P123](EPIC-P123-sitzungsstand-auf-einen-blick.md). Kurze Bewegung beim Öffnen, bei reduzierter Bewegung ohne Animation.

### Hintergrund der App

Vorgabe vom 28.12.2026: Würfel und Farbverlauf liegen sehr dezent hinter der ganzen App. Beide sind ab Werk an und unter Einstellungen → Darstellung einzeln abschaltbar.

- Eine feste Ebene hinter allem, kein Würfel je Fenster. Sie scrollt nicht mit, bewegt sich nicht und fängt keine Klicks ab.
- Würfel aus `--brand-logo-mask` mit höchstens 13 % Deckkraft. Verlauf in `--accent` oben rechts mit höchstens 15 %, ein kühler Ton unten links mit höchstens 7 %. Beides folgt Thema und Akzentfarbe, im hellen Thema eigene Werte.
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
| Fenster 1 bis 4 (besteht) | Alt+1–4 | „Fenster zwei“ |
| Layout wechseln (besteht) | Alt+L | „nächstes Layout“ |

Im fokussierten Terminal gehören Alt-Kombinationen der Shell (Alt+B springt dort ein Wort zurück). Nur Alt+1–4 und Alt+S sollen die App erreichen. Heutiges Verhalten zuerst messen.

**Befehl sprechen.** Alt+B öffnet die Befehlsleiste und hört sofort zu. Lesende Schritte wie Seite, Fenster oder Session öffnen laufen direkt. Schreibende zeigen den Plan und brauchen Enter. Der erkannte Text bleibt sichtbar und änderbar, Escape bricht ab. Bei mehreren Treffern fragt die App nach. Alt+N bleibt Diktat, beide sind sichtbar verschieden. **Freigaben, Passkeys und Zugangsdaten gehen nie per Stimme** (ADR-0007, `USER_ONLY_FLOWS`). „Nächste Frage“ springt nur hin, entschieden wird mit Taste oder Tipp.

**Offen zur Entscheidung**

1. Lernansicht: Empfehlung A und B zusammen. A ist der kurze Hinweis, B das Blatt zum Nachschlagen.
2. Kürzelliste oben: bestätigen oder ändern.
3. Soll ein Klick in der Seitenliste ebenfalls immer ins zuletzt gewählte Fenster gehen? Empfehlung ja, damit beide Listen gleich wirken.
4. Firefox behält Alt+1–4 für seine Tabs. Empfehlung: so lassen, Stimme und Modal als Ausweg.

### Terminal und Notizen

Host und Pfad fest anzeigen. Nur die Ausgabe scrollt. Eingabe und Sondertasten bleiben oberhalb der Bildschirmtastatur. Fokus und Terminalinstanz bei Größenwechsel erhalten. Ausgabe als markierbaren Text öffnen, Kopiererfolg erst nach Bestätigung anzeigen. Mehrzeiliges Einfügen zeigt Ziel und Zeilenumbrüche. Ohne sicheren Einfügemodus nur in einen editierbaren Puffer übernehmen. Keine automatische Eingabetaste.

Datei über Projektbaum oder expliziten Pfad am verifizierten Host öffnen. Editor mit Pfad, Kodierung, Zeilenenden, Einrückung und Diff. Projektformatter nur auf Wunsch mit Vorschau. Speichern nur über autorisierten Dateizugriff mit Versionsprüfung, nie durch simulierte Tastendrücke. Bei fehlendem Zugriff nur Entwurf. [P49](EPIC-P49-knowledge-vault-notizen.md) um zuletzt genutzte Ordner, angeheftete Notizen, echte Markdown-Vorschau und sichtbaren Speicherzustand ergänzen. Konflikte erhalten beide Fassungen.

### Provider und Automationen

Pro eindeutiger Anbieter-, Konto- und Hostkennung Katalog, Konfiguration und Messquellen abgleichen. Eine Prüftabelle dokumentiert je Feld Quelle, Einheit, Zeitraum, Abrufzeit und Gültigkeit. Erreichbarkeit, Anmeldung, Modellverfügbarkeit und Restkontingent separat zeigen. Unbekannt, veraltet, offline, nicht konfiguriert und gemessene Null unterscheiden. [P118](EPIC-P118-lokale-modelle-zustand.md) liefert den lokalen Bezug. Keine Geheimnisse im Diagnosebereich.

Automationen zeigen Ziel, nächste Ausführung mit Zeitzone, letzte Ergebnisse und Pause. A stellt Fehler nach oben, B sortiert nach Uhrzeit. Details öffnen Laufprotokoll und Wiederholung mit Bestätigung. Erstellen oder Bearbeiten öffnet rechts einen Editor, mobil eine eigene Ansicht. Vor Speichern zwei tatsächliche Folgetermine zeigen. Leerer Bestand bietet ein inaktives Beispiel.

## 4. Aufgaben

- [ ] T128.1 Auswahl je Screen festhalten, bestehende Funktionen und mobile Fokusfälle inventarisieren, ausgewählte Variante ausarbeiten (K2, K10).
- [ ] T128.2 Menüvorgabe, Migration und Rücksetzen isoliert testen (K7).
- [ ] T128.3 `SessionPicker` durch das Modal mit Kartenraster ersetzen, samt Tastatur, Touch, Status und Archiv (K2, K8).
- [ ] T128.4 Terminalfehler reproduzieren, Viewport und Kopieren getrennt beheben. An sim/P0002 und P0003 anschließen (K2, K10).
- [ ] T128.5 Dateiänderungen und Einfügen separat absichern, große Inhalte über vorhandene Blob-Pfade führen (K5, K7).
- [ ] T128.6 Notizen mit Vorschau, Konflikt- und Wiederaufnahmefall testen (K7, K10).
- [ ] T128.7 Fehlende Provider und fehlerhafte Felder zuerst mit anonymisierten Daten belegen, dann Zuordnung und Anzeige korrigieren (K10).
- [ ] T128.8 Automationen samt Leerzustand, Fehler, Pause und Sommerzeitwechsel testen (K7, K10).
- [ ] T128.9 Öffnen im zuletzt gewählten Fenster als reine Funktion in `tiles.ts` mit den Fällen der Tabelle, dann im Modal nutzen (K2, K7).
- [ ] T128.10 Gemeinsamer Aktionskatalog und Test gegen Lücken. Vorhandene Kürzel an alle passenden Knöpfe binden (K10).
- [ ] T128.11 Lernstand mit „vergessen“, Gerätebezug, Obergrenze und Übernahme der alten Einstellung (K7).
- [ ] T128.12 Neue Kürzel nach Kollisionsprüfung und Messung im Terminal (K2).
- [ ] T128.13 Hinweis als Pop-up von unten, Übungsblatt in `?`, Einstellungsgruppe „Tastatur und Sprache“ samt Zusatzoption „Kürzel an Knöpfen“ (K2, K10).
- [ ] T128.14 Befehl sprechen und Katalog um Fenster, Layout, Modal und nächste Frage erweitern. ADR-0027 ergänzen (K6).
- [ ] T128.15 Hintergrundebene mit Würfel und Farbverlauf, zwei Schalter unter Darstellung, helles Thema und Kontrast prüfen (K10).

## 5. Acceptance Criteria

- **AC-P128-1:** Wenn ein angepasstes Gerät aktualisiert wird, dann bleiben Reihenfolge und ausgeblendete Einträge erhalten (← PM128-1). Beweis durch Migrationstest mit zweitem Start und frischem Profil.
- **AC-P128-2:** Wenn 20 Sessions aktualisiert werden, dann bleibt der aktive Treffer stabil und der lokale Filter zeigt binnen 200 ms das Ergebnis (← PM128-2). Beweis durch Playwright mit 30 Events/s, Escape und Fokusprüfung.
- **AC-P128-3:** Wenn die Tastatur fünfmal öffnet und schließt, dann bleiben Eingabe und mindestens 44 × 44 px große Tasten erreichbar (← PM128-3). Beweis durch Viewport-Spec, Kopierfehler und dokumentierten Gerätetest in P000.
- **AC-P128-4:** Wenn sich die Datei extern ändert oder der Host wechselt, dann bleibt der Entwurf erhalten und es erfolgen weder Schreibzugriff noch Shell-Eingabe (← PM128-4). Beweis durch Konflikttest für Terminal und Notizen sowie mehrzeilige Einfügeprobe.
- **AC-P128-5:** Wenn eine Quelle ausfällt, dann bleiben alle konfigurierten Anbieter sichtbar und fehlende Werte erscheinen nie als Null (← PM128-5). Beweis durch Fixture mit zwei Konten, echtem Nullwert, fehlender und alter Messung.
- **AC-P128-6:** Wenn die Uhr umgestellt wird, dann entsprechen beide Vorschautermine dem Scheduler, pausierte Aufgaben versprechen keinen Start (← PM128-6). Beweis durch Zeitfixtures für beide Wechsel in Europe/Berlin und automations.spec.ts.
- **AC-P128-7:** Wenn eine Karte im Modal gewählt wird, dann erscheint die Session im zuletzt gewählten Fenster, auch bei leerem Nachbarfenster oder wenn sie schon anderswo offen ist, und keine Session steht doppelt (← PM128-7). Beweis durch Unit-Tests für jede Tabellenzeile und E2E mit zwei und vier Fenstern samt erhaltenem Entwurfstext.
- **AC-P128-8:** Wenn eine Aktion saß und dreimal in Folge geklickt wird, dann kommt genau ein Hinweis, auch nach einem Neuladen. Bei „aus“ kommt keiner, ein frisches Profil steht auf „an“, ein altes „aus“ bleibt aus (← PM128-8). Beweis durch Unit-Tests mit gestellter Uhr und E2E mit Neuladen.
- **AC-P128-9:** Wenn eine der zehn Aktionen aus der Kürzeltabelle einen sichtbaren Knopf hat, dann nennt der Hinweis nach dem Klick sein Kürzel und ist nach 4 Sekunden weg. Ab Werk steht kein Kürzel dauerhaft an einem Knopf, und am Touchgerät erscheint nie eine Taste (← PM128-8). Beweis durch Katalogtest und E2E mobil und Desktop. Ausgangswert 5 von 72 Knöpfen.
- **AC-P128-10:** Wenn ein Kürzel im Terminal oder Textfeld gedrückt wird, dann geht keine Eingabe verloren und keine Shell-Taste wird umgedeutet (← PM128-9). Beweis durch E2E mit Terminalfokus und die ergänzte Kollisionstabelle.
- **AC-P128-11:** Wenn ein Befehl gesprochen wird, dann läuft ein lesender Schritt ohne weitere Taste, ein schreibender erst nach Enter und eine Freigabe nie (← PM128-10). Beweis durch Parser-Tests, E2E mit gestellter Erkennung und K6-Messung.
- **AC-P128-12:** Wenn eine offene Freigabe in einer anderen Session wartet, dann ist sie mit höchstens zwei Tastendrücken sichtbar und mit höchstens drei beantwortet (← PM128-9). Beweis durch E2E ohne Maus.
- **AC-P128-13:** Wenn Würfel und Verlauf an sind, dann bleibt Text in hellem und dunklem Thema bei mindestens 4,5 : 1, und jeder Schalter entfernt nur seine Ebene, auch nach Neuladen (← PM128-11). Beweis durch Kontrastmessung über der hellsten Stelle, E2E für beide Schalter und Scrollmessung mit vier Fenstern vorher und nachher.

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

## 7. Definition of Done

Je Paket gezielte Tests, Lint, Typecheck und passende E2E-Fälle. Abnahme bei 360, 390, 820, 1180 und 1440 px mit Tastatur, Touch und reduzierter Bewegung. Vorher und nachher dieselben Aufgaben messen. Keine verlorene Funktion, keine verdeckte Primäraktion. Echte Gerätetermine bei Umsetzung in P000 aufnehmen.
