# Epic-Entwurf — Apps in der AncientVoid-Kommandozentrale

**Art:** erklaerung

**Status:** Entwurf vom 16.12.2026 · Kandidat P115 · 3–5 Entwicklungstage geschätzt, sofern der Pilot gelingt · Tracker bei Aufnahme.
**Startbedingung:** Exit von [P114](../epics/EPIC-P114-sitzungsregeln-skill-vorschlaege.md) grün, Nummer und Startcheck erneut prüfen.

Vorprüfung am 16.12.2026: P114 in Umsetzung. Offene PRs #1317–1319 und
#1326 gegen main ohne erkennbare Abhängigkeit. Kein PR eingearbeitet oder
für diesen Entwurf auf CI wartend. Worktree für die Notizen-Shell sichtbar,
Session-Abgleich offen (hubctl 401). Vor Umsetzung Zuständigkeit klären.

## 1. Ziel

Ich skizziere in Excalidraw neben einer Session, öffne die Skizze auf dem
zweiten Monitor und springe aus den Notizen zur passenden Datei in Obsidian.
Die Apps behalten ihre Dateien und ihren eigenen Updateweg. AncientVoid
verwaltet die Zugänge in der Oberfläche. Der erste Erfolg ist eine echte,
nach dem Fensterwechsel weiter bearbeitbare Zeichnung.

## 2. Scope

| Ziel | Klick im Seitenmenü | Eigenes Fenster |
| --- | --- | --- |
| Geprüfte Web-App, Pilot Excalidraw | App auf eigener Seite | Dieselbe App in schlanker AncientVoid-Ansicht |
| Andere HTTPS-Seite | Direkt extern öffnen, Pfeilsymbol | Browser bestimmt Fenster oder Tab |
| Obsidian | Gewählten Vault auf diesem Gerät öffnen | Natives App-Fenster |

Die bestehenden Notizen bleiben auch ohne Obsidian verfügbar. Optional
öffnet eine Aktion dort die aktuelle Markdown-Datei im zugeordneten Vault.
Voraussetzung ist derselbe Dateibestand auf dem jeweiligen Gerät.

Außerhalb des Umfangs bleiben App-Installation, Forks, ein Plugin-Marktplatz,
Dateisynchronisation, Bildschirmübertragung und Fernstart auf dem Hub-PC.
Ein echtes Desktopfenster in der PWA würde ein eigenes Remote-App-Projekt
mit Eingabe-, Freigabe- und Verbindungsmodell erfordern.

## 3. Design-Details

### Vom ersten Eintrag zum zweiten Monitor

Unter **Einstellungen → Apps → Hinzufügen** Vorlage oder Weblink wählen,
Name, lokales Symbol, Ziel und Öffnungsart prüfen, ausprobieren, speichern.
Einträge sortieren, ausblenden, ändern oder entfernen. Die Vorschau zeigt
„Hier eingebettet“, „Extern“ oder „App auf diesem Gerät“. Erst ein Klick
lädt das Ziel. Entfernen löscht nur die Verknüpfung.

Die App-Seite nutzt die gesamte freie Fläche. „In eigenem Fenster“ öffnet
aus der Nutzeraktion ein P34-Fenster mit App-Titel und Symbol, ohne
Seitenmenü, Chat, Glocke oder doppelte Kopfzeile. „Zurückholen“ bleibt
über ein kleines Menü und die Hauptansicht erreichbar. Browserleisten
bestimmt der Browser. Auf schmalen Geräten bleibt die Vollfläche nutzbar.

**Fensterwechsel ist ein erneutes Öffnen.** Vorher auf Speichern hinweisen.
Die Quelle bleibt bis zur Bestätigung des Nutzers erhalten. Erst nach
Prüfung der Zeichnung im Ziel die Quelle schließen. Kein automatisches
Schließen bei Timeout, kein Versprechen, fremden Editorzustand auszulesen.
Ein weiterer Klick fokussiert das vorhandene Fenster, soweit möglich.

### Pilot vor Ausbau

Eine separat betriebene [Excalidraw-Instanz](https://github.com/excalidraw/excalidraw)
auf eigener HTTPS-Origin mit festgehaltener Version testen. Zeichnung
erstellen, speichern, im Popout öffnen, ändern, zurückholen und neu laden.
Beide eingebetteten Ansichten haben dieselbe übergeordnete Site. Speicherung
im direkt geöffneten externen Tab kann davon abweichen. Profil, Browser,
Export/Import und erforderliche Sandbox-Rechte protokollieren. Bei Verlust
oder unvertretbaren Rechten nur extern anbieten und Umfang neu entscheiden.
Ein reiner Link erfüllt das Pilotziel nicht.

[Obsidian URI](https://help.obsidian.md/uri) auf die Aktion
`obsidian://open` begrenzen. Vault-Name und optional relativen Dateinamen
einzeln kodieren. Keine frei eingegebenen Befehle, absoluten Hub-Pfade
oder Schreibaktionen. Am Handy wird die lokale App angesprochen.
Ohne Zuordnung bleibt die Datei in AncientVoid lesbar. Keine automatische
Installationserkennung oder Erfolgsmeldung nach Übergabe.

### Architektur und Vertrauen

- PWA-Feature `features/apps/` gemäß [ADR-0146](adr/0146-feature-schichten-architektur.md).
  In `app/` die festen Sidebar-Einträge mit dynamischen IDs ergänzen.
  Eine Route und ein P34-Fensterziel pro App-ID, nie eine URL aus dem Hash starten.
  Bestehende PopoutShell und Fensterverwaltung um diesen Zieltyp erweitern.
- Gerätespezifische, versionierte Browserpräferenz mit UUID, Name, Icon-ID,
  Typ, Ziel, Reihenfolge und Sichtbarkeit. Bei jedem Lesen validieren.
  Defekte Einträge einzeln melden und reparierbar machen. Nach Löschen der
  Browserdaten neu einrichten. Kein Hub-Zustand, keine neue Agenten-API.
- Extern nur HTTPS ohne Zugangsdaten, keine Geheimnisse in URLs, kein
  opener oder Referrer. Einbetten nur für geprüfte, explizit freigegebene
  fremde Origins. Hub-Origin ausschließen, CSP frame-src eng begrenzen,
  iframe sandbox und Permissions Policy minimal halten. Keine Hub-Tokens,
  Sessiondaten oder Fensterbefehle an Fremdseiten. Kein Proxy zum Umgehen
  von frame-ancestors oder X-Frame-Options.
- „Extern öffnen“ bleibt außerhalb des Frames erreichbar. Ein
  [iframe-load-Ereignis](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#load_and_error_event_behavior)
  belegt keinen Erfolg. Offline zeigt die Shell den letzten lokalen Stand
  mit Zeitstempel und lässt die Navigation bedienbar.

## 4. Aufgaben

- [ ] T115.1 Excalidraw-Pilot und Entscheidung mit reproduzierbarer Speicherprobe dokumentieren (K10, AC 1).
- [ ] T115.2 Präferenzen, Validierung und Einstellungen samt Wiederherstellung bauen (K10, AC 2–3).
- [ ] T115.3 Seitenmenü, Route, isolierten Frame und externes Öffnen verdrahten (K10, AC 4–5).
- [ ] T115.4 Fensterwechsel, Fokus, Rückkehr und Mobilansicht umsetzen (K10, AC 1, 6).
- [ ] T115.5 Obsidian-Vorlage und optionale Dateiaktion im Vault ergänzen (AC 7).
- [ ] T115.6 Funktionsinventar, Einrichtung, gezielte Specs und Offline-Regression abschließen (K10, AC 1–7).

## 5. Acceptance Criteria

- **AC-P115-1** Wenn der Wechsel eine Zeichnung neu lädt, dann muss die
  Quelle bis zur Bestätigung erhalten bleiben und der gespeicherte Inhalt
  im Pilot nach Rückkehr editierbar sein (← PM115-1). Beweis mittels
  `e2e/specs/apps-window.spec.ts` und Speicherprobe am echten Pilotprojekt.
- **AC-P115-2** Zwei Einträge lassen sich sortieren, ausblenden und nach
  Reload erneut öffnen. Entfernen lässt App-Daten unberührt. Beweis mittels
  `e2e/specs/apps-settings.spec.ts`.
- **AC-P115-3** Wenn ein Eintrag beschädigt oder der Hub offline ist, dann
  muss die übrige Navigation funktionieren und der Fehler sichtbar sein
  (← PM115-2). Beweis mittels `apps-preferences.test.ts` und Settings-Spec.
- **AC-P115-4** Wenn eine Seite Frames blockiert, dann muss der externe
  Weg ohne Wartezeit verfügbar bleiben (← PM115-3). Beweis mittels
  `e2e/specs/apps-embed.spec.ts` mit blockierender Test-Origin.
- **AC-P115-5** Wenn manipulierte Ziele oder fremde Fensternachrichten
  eintreffen, dann muss die PWA deren Ausführung verhindern (← PM115-4).
  Beweis mittels `apps-target.test.ts` und Embed-Spec mit zweiter Origin.
- **AC-P115-6** Wenn das Popup blockiert wird, dann muss die App offen
  bleiben und einen neuen Versuch erlauben (← PM115-5). Window-Spec prüft
  auch Einzelfenster, Reload, Rückkehr und fehlende Hub-Navigation.
- **AC-P115-7** Wenn auf dem Handy die lokale Zuordnung fehlt, dann muss
  die Notiz erreichbar bleiben, ohne einen Start am PC auszulösen
  (← PM115-6). `e2e/specs/apps-obsidian.spec.ts` prüft auch das erzeugte
  Ziel mit Leerzeichen, Umlauten und Sonderzeichen.

## 6. Premortem

1. **PM115-1** Getrennter Browserspeicher ergibt eine leere Zeichnung.
   Speicherprobe vor Ausbau, Quelle erst nach Bestätigung schließen.
2. **PM115-2** Eine veraltete Einstellung blockiert den Start. Einträge isoliert lesen.
3. **PM115-3** Anbieter ändert Frame-Regeln. Externen Weg ständig anzeigen.
4. **PM115-4** Eine Seite täuscht Hub-Nachrichten vor. Origin, Quelle und Nachrichtentyp prüfen.
5. **PM115-5** Popup-Sperre lässt die Seite verschwinden. Quelle behalten und erneut anbieten.
6. **PM115-6** Handy und PC haben verschiedene Vaults. Zuordnung pro Gerät vornehmen.

## 7. Definition of Done

- [ ] Excalidraw-Pilot einschließlich Speicherprobe erfolgreich, Einrichtung
  und Grenzen dokumentiert, alle drei Wege aus Einstellungen und Menü erreichbar.
- [ ] Alle AC automatisiert soweit möglich, jeder neue Ablauf mit Spec in
  `e2e/specs/`. Echte Omarchy-Fensterwirkung und Handy-Übergabe bei Aufnahme
  zur Menschen-Abnahme nach [P000](../epics/EPIC-000-testsuite-fuer-menschen.md) delegieren.
- [ ] `npm run gate` lokal grün, GitHub Actions verify und e2e-pr sowie
  vollständige E2E- und K8-Läufe gemäß CI-Runbook belegt. Skips separat ausweisen.
- [ ] Tracker und Issues gesichtet, Defekt-PRs mit `Fixes #<nr>`,
  Epic-Index und Status aktualisiert, `npm run check:epics` grün.
