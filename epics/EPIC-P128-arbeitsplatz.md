# EPIC-P128 — Arbeitsplatz für parallele Sessions

**Status:** geplant 2026-12-27 · **Phase:** P128 · **Dauer:** nach Auswahl schätzen
**Abhängigkeit:** [P127](EPIC-P127-modellwechsel-jede-kombination.md) ist geplant. Vor Implementierung Exit-Kriterien und DoD erneut prüfen. Hier nur Entwurf und Planung.

Startcheck am 27.12.2026 auf main 8d8ddc450. PR #1820 betrifft die Chat-Oberfläche, #1857 die Prüfungen. Die parallele Epic-Planung, aktive Sessions und Arbeitsbäume vor jedem Paket erneut abgleichen. Keine Änderung am Chat-Profil in diesem Entwurf.

## 1. Ziel

Eine offene Frage finden, die Session wechseln und zurückkehren, ohne Eingabe, Scrollposition oder Terminalfokus zu verlieren. Die [Entwürfe](../docs/mockups/2026-12-27_arbeitsplatz/DESIGN.md) legen für fünf Ansichten je zwei Varianten zur Wahl vor. Die Freigabe erfolgt pro Ansicht in Entwürfe. Der Merge dieses Plans ist keine Freigabe der Oberfläche.

## 2. Scope

Seitenmenü, Sessionwechsel, Terminal, Textdateien, Notizen, Provider und Automationen. Bestehende Rechte, Ausführungswege, Shortcuts und Direktlinks bleiben erhalten. Keine neue Shell, kein Ersatz für vim oder nano und keine automatische Ausführung. Keine Änderung an Zugangsdaten, Modellrouting oder Zeitplanlogik.

## 3. Design-Details

### Navigation und Sessionwechsel

Für neue Installationen gilt diese Reihenfolge im Seitenmenü.

1. Sessions
2. Neue Session
3. Suchen
4. Projektbaum
5. Terminal
6. Notizen
7. Entwürfe
8. Provider-Status

Einstellungen bleiben als fester Fuß erreichbar. Alle weiteren Einträge sind zunächst verborgen. Unter Einstellungen → Seitenmenü kann man sie einblenden, verschieben und die Vorgabe wiederherstellen. Bestehende manuelle Sortierung und Sichtbarkeit erhalten. Ausgeblendete Seiten bleiben über die Suche erreichbar. Bei offener Freigabe bleibt ein Hinweis im Sessionraster sichtbar.

Sessions öffnet ein Dialogfenster über 96 % der Breite und 94 % der sichtbaren Höhe. Auf Desktop sofort tippen, mobil die Softwaretastatur erst nach Tipp ins Feld öffnen. Lokal nach Titel, Projekt, Branch und Agent filtern. Archiv per Schalter einschließen. Laufende Eingabekomposition respektieren. Pfeile navigieren, Enter öffnet, Escape schließt, Fokus kehrt zurück. Laufende Updates verschieben die fokussierte Karte nicht. Auswahl, „Du bist dran“, „Arbeitet“, „Ruhig“ und ungelesen sind getrennte Signale nach [P123](EPIC-P123-sitzungsstand-auf-einen-blick.md). Kurze Bewegung beim Öffnen, bei reduzierter Bewegung ohne Animation.

### Terminal und Notizen

Host und Pfad fest anzeigen. Nur die Ausgabe scrollt. Eingabe und Sondertasten bleiben oberhalb der Bildschirmtastatur. Fokus und Terminalinstanz bei Größenwechsel erhalten. Ausgabe als markierbaren Text öffnen, Kopiererfolg erst nach Bestätigung anzeigen. Mehrzeiliges Einfügen zeigt Ziel und Zeilenumbrüche. Ohne sicheren Einfügemodus nur in einen editierbaren Puffer übernehmen. Keine automatische Eingabetaste.

Datei über Projektbaum oder expliziten Pfad am verifizierten Host öffnen. Editor mit Pfad, Kodierung, Zeilenenden, Einrückung und Diff. Projektformatter nur auf Wunsch mit Vorschau. Speichern nur über autorisierten Dateizugriff mit Versionsprüfung, nie durch simulierte Tastendrücke. Bei fehlendem Zugriff nur Entwurf. [P49](EPIC-P49-knowledge-vault-notizen.md) um zuletzt genutzte Ordner, angeheftete Notizen, echte Markdown-Vorschau und sichtbaren Speicherzustand ergänzen. Konflikte erhalten beide Fassungen.

### Provider und Automationen

Pro eindeutiger Anbieter-, Konto- und Hostkennung Katalog, Konfiguration und Messquellen abgleichen. Eine Prüftabelle dokumentiert je Feld Quelle, Einheit, Zeitraum, Abrufzeit und Gültigkeit. Erreichbarkeit, Anmeldung, Modellverfügbarkeit und Restkontingent separat zeigen. Unbekannt, veraltet, offline, nicht konfiguriert und gemessene Null unterscheiden. [P118](EPIC-P118-lokale-modelle-zustand.md) liefert den lokalen Bezug. Keine Geheimnisse im Diagnosebereich.

Automationen zeigen Ziel, nächste Ausführung mit Zeitzone, letzte Ergebnisse und Pause. A stellt Fehler nach oben, B sortiert nach Uhrzeit. Details öffnen Laufprotokoll und Wiederholung mit Bestätigung. Erstellen oder Bearbeiten öffnet rechts einen Editor, mobil eine eigene Ansicht. Vor Speichern zwei tatsächliche Folgetermine zeigen. Leerer Bestand bietet ein inaktives Beispiel.

## 4. Aufgaben

- [ ] T128.1 Auswahl je Screen festhalten, bestehende Funktionen und mobile Fokusfälle inventarisieren, ausgewählte Variante ausarbeiten (K2, K10).
- [ ] T128.2 Menüvorgabe, Migration und Rücksetzen isoliert testen (K7).
- [ ] T128.3 Sessiondialog mit Tastatur, Touch, Status und Archiv bauen (K2, K8).
- [ ] T128.4 Terminalfehler reproduzieren, Viewport und Kopieren getrennt beheben. An sim/P0002 und P0003 anschließen (K2, K10).
- [ ] T128.5 Dateiänderungen und Einfügen separat absichern, große Inhalte über vorhandene Blob-Pfade führen (K5, K7).
- [ ] T128.6 Notizen mit Vorschau, Konflikt- und Wiederaufnahmefall testen (K7, K10).
- [ ] T128.7 Fehlende Provider und fehlerhafte Felder zuerst mit anonymisierten Daten belegen, dann Zuordnung und Anzeige korrigieren (K10).
- [ ] T128.8 Automationen samt Leerzustand, Fehler, Pause und Sommerzeitwechsel testen (K7, K10).

## 5. Acceptance Criteria

- **AC-P128-1:** Wenn ein angepasstes Gerät aktualisiert wird, dann bleiben Reihenfolge und ausgeblendete Einträge erhalten (← PM128-1). Beweis durch Migrationstest mit zweitem Start und frischem Profil.
- **AC-P128-2:** Wenn 20 Sessions aktualisiert werden, dann bleibt der aktive Treffer stabil und der lokale Filter zeigt binnen 200 ms das Ergebnis (← PM128-2). Beweis durch Playwright mit 30 Events/s, Escape und Fokusprüfung.
- **AC-P128-3:** Wenn die Tastatur fünfmal öffnet und schließt, dann bleiben Eingabe und mindestens 44 × 44 px große Tasten erreichbar (← PM128-3). Beweis durch Viewport-Spec, Kopierfehler und dokumentierten Gerätetest in P000.
- **AC-P128-4:** Wenn sich die Datei extern ändert oder der Host wechselt, dann bleibt der Entwurf erhalten und es erfolgen weder Schreibzugriff noch Shell-Eingabe (← PM128-4). Beweis durch Konflikttest für Terminal und Notizen sowie mehrzeilige Einfügeprobe.
- **AC-P128-5:** Wenn eine Quelle ausfällt, dann bleiben alle konfigurierten Anbieter sichtbar und fehlende Werte erscheinen nie als Null (← PM128-5). Beweis durch Fixture mit zwei Konten, echtem Nullwert, fehlender und alter Messung.
- **AC-P128-6:** Wenn die Uhr umgestellt wird, dann entsprechen beide Vorschautermine dem Scheduler, pausierte Aufgaben versprechen keinen Start (← PM128-6). Beweis durch Zeitfixtures für beide Wechsel in Europe/Berlin und automations.spec.ts.

## 6. Premortem

1. **PM128-1** Neue Vorgaben verdrängen persönliche Menüs. Nur unangepasste Profile migrieren.
2. **PM128-2** Statuswechsel verschieben die angezielte Karte. Auswahl per ID stabilisieren.
3. **PM128-3** Tastaturwechsel baut das Terminal neu auf. Nur die sichtbare Höhe anpassen.
4. **PM128-4** Einfügen führt Befehle aus oder überschreibt fremde Änderungen. Puffer, Zielprüfung und Versionsvergleich trennen.
5. **PM128-5** Ein fehlender Messpunkt wirkt wie verbrauchtes Kontingent. Herkunft und Alter erhalten.
6. **PM128-6** Lokale Uhrzeit täuscht einen Lauf vor. Vorschau aus dem Scheduler beziehen.

## 7. Definition of Done

Je Paket gezielte Tests, Lint, Typecheck und passende E2E-Fälle. Abnahme bei 360, 390, 820, 1180 und 1440 px mit Tastatur, Touch und reduzierter Bewegung. Vorher und nachher dieselben Aufgaben messen. Keine verlorene Funktion, keine verdeckte Primäraktion. Echte Gerätetermine bei Umsetzung in P000 aufnehmen.
