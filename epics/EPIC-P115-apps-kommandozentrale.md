# EPIC-P115 — Apps als Seiten und eigene Fenster in AncientVoid

**Status:** offen (Planungsentwurf 16.12.2026) · **Phase:** P115 · **Dauer:** geschätzt 3–5 Entwicklungstage bei erfolgreichem Pilot · **Tracker:** [#1329](https://github.com/securesight-ai/AncientVoid/issues/1329).
**Abhängigkeit:** [P114](EPIC-P114-sitzungsregeln-skill-vorschlaege.md) in Umsetzung. Erst nach grünem Exit und erneutem Startcheck mit T115.1 beginnen.

Startcheck für die Planung (16.12.2026): Basis main #1316, offene PRs
#1317–1319, #1326–1328 ohne fachliche Abhängigkeit. Keine PRs übernommen.
Parallele Indexänderungen geprüft, P115 frei. Vor Baubeginn Notizen-Shell
und Sessions erneut abgleichen (hubctl ohne Gerätetoken, 401).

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

Die bestehenden Notizen bleiben auch ohne Obsidian verfügbar. Bei vorhandener Zuordnung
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

- PWA-Feature `features/apps/` gemäß [ADR-0146](../docs/adr/0146-feature-schichten-architektur.md).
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

### Verbindliche Regeln für die Umsetzung

1. **Eintrag.** Als lokale diskriminierte Union modellieren. Gemeinsame
   Felder `id` (UUID), `name` (getrimmt, 1–64 Zeichen), `icon` aus dem
   vorhandenen Katalog und `visible`. Genau eine Variante je Eintrag:
   `external` mit HTTPS-URL, `embed` mit geprüfter Vorlage und Ziel-URL,
   `obsidian` mit Vault-Name und optionaler Zuordnung zum AncientVoid-Vault.
   Reihenfolge ist die Array-Reihenfolge innerhalb der Gruppe „Apps“.
   Keine frei editierbaren Protokolle, HTML-Icons oder Skripte.
2. **Speicher.** Format `{version:1, entries:[...]}` je Browserprofil und
   Hub-Identität. Kein automatischer Import aus Links oder Agentenausgaben.
   Fehlender Schlüssel ergibt eine leere Liste ohne leere Menügruppe.
   Doppelte IDs nach dem ersten gültigen Eintrag überspringen und melden.
   Unbekannte Version unverändert lassen. Bei Schreibfehler bleibt der letzte
   gespeicherte Stand aktiv. Andere Fenster per Storage-Event aktualisieren.
   Entfernte IDs zeigen „App entfernt“ mit Rückweg. Laufende Editoren vor
   Entfernen oder Zielwechsel ausdrücklich bestätigen lassen.
3. **Zielprüfung.** Vor Speichern, Vorschau und Öffnen dieselbe reine
   Funktion verwenden. Mit URL-Parser prüfen, keine Präfixvergleiche.
   Keine Userinfo, Steuerzeichen oder aktiven URI-Schemata. Für den Pilot
   nur die konfigurierte HTTPS-Origin inklusive Port mit Startpfad `/`,
   ohne Query und Fragment. Freigabe durch Betreiber über Deployment-Konfiguration,
   nie durch das Formular. Fehlt die Freigabe, ist nur extern möglich.
   Keine globale CSP-Aufweichung. Hub-Cookies dürfen die App-Origin nicht
   erreichen. Keine serverseitigen URL-Abrufe. Symbole lokal beziehen.
4. **Fenster.** `#/apps/<uuid>` und Fensterziel `{kind:"app", appId}`
   nur für Einbettungen. Unbekannte IDs, Links und native Ziele im Hash
   lösen keine externe Navigation aus. P34-Kanal ausschließlich zwischen
   AV-Fenstern nutzen. Fremde postMessage-Daten ignorieren. Ein P34-hello
   bestätigt nur die Shell. Bei ausbleibender Bestätigung, Reload oder
   geschlossenem Hauptfenster bleibt der erreichbare Editor bedienbar.
   Zurückholen öffnet bei Bedarf die Hauptansicht aus einer Nutzeraktion.
5. **Obsidian.** Nur bewusster Klick. Beispiel für Vault „Mein Team“ und
   Datei „Plan/A & B.md“ ist
   `obsidian://open?vault=Mein%20Team&file=Plan%2FA%20%26%20B.md`.
   Rohwerte genau einmal kodieren. Absolute Pfade, Backslashes, leere
   Segmente und Punktsegmente ablehnen. Ohne Dateizuordnung öffnet nur
   der Menüeintrag den Vault. Bei fehlendem Handler bleiben Hinweis und
   Notiz verfügbar. Keine Prüfung per Timer, ob die App gestartet ist.

## 4. Aufgaben

Reihenfolge T115.1 → T115.2 → T115.3 → T115.4 → T115.5 → T115.6.
Je Aufgabe eigenen PR mit Bezug auf #1329, konkreten Testnamen und Befunden
anlegen. Erst abhaken, wenn die zugeordneten Nachweise vorliegen.
Pfade beziehen sich auf den Planungsstand und sind vor dem Edit zu prüfen.

- [ ] **T115.1 Pilot** (K10, AC 1). In einem isolierten Testprofil zwei
  unterscheidbare Formen zeichnen. Nach dem Wechsel eine verschieben und
  nach Rückkehr und Reload beide Positionen prüfen. Keine echten Nutzerdaten.
  Prüfen, ob ein alter Tab beim Schließen neuere Änderungen überschreibt.
  Version, Origins, Browser, Rechte, Speichermodus und Ergebnis im PR
  festhalten. Bei Datenverlust, erforderlichem manuellen Export für jeden
  Wechsel oder fehlendem Testzugang hier stoppen und Entscheidung einholen.
- [ ] **T115.2 Einstellungen** (K10, AC 2–3). Zuerst ungültige Einträge
  und Speicherfehler in `apps/pwa/test/features/apps/` testen. Danach
  Modell, Speicheradapter und Formular unter `apps/pwa/src/features/apps/`.
  `features/settings/presentation/SidebarSettings.tsx` als Vorbild nutzen.
  Umordnen auch per Tastatur, Beschriftungen über bestehende i18n.
  AC 2 zunächst im Formular prüfen, Menüprüfung in T115.3 ergänzen.
- [ ] **T115.3 Öffnen** (K10, AC 2, 4–5). Unter `apps/pwa/src/`
  `app/shell/sidebar.ts`, `app/shell/Sidebar.tsx` und `app/route.ts`
  anbinden. Vor dem Rendern Ziel prüfen. Zwei lokale Test-Origins mit
  erlaubter und verweigerter Einbettung verwenden. Bestehende Menüsortierung
  und Notizen beibehalten. Native Vorlage erst mit T115.5 sichtbar machen.
- [ ] **T115.4 Fenster** (K10, AC 1, 5–6). `app/windows/protocol.ts`,
  `windows.ts`, `PopoutShell.tsx` im selben Ordner und
  `app/use-popout-windows.ts` anschließen. Bestehende Fenster nicht
  duplizieren. Speicherprobe aus T115.1 mit finaler Oberfläche wiederholen.
- [ ] **T115.5 Obsidian** (AC 7). URI-Builder separat testen, danach
  Vorlage und Dateiaktion in der Notizenansicht verbinden. In Playwright
  Übergabe am Öffnungsaufruf aufzeichnen, keine lokale Installation voraussetzen.
- [ ] **T115.6 Abnahme** (K10, AC 1–7). Funktionsinventar und Einrichtung
  inklusive Updates und Entfernen der Freigabe dokumentieren. Gezielte
  Regressionen in `e2e/specs/windows.spec.ts` und `e2e/specs/vault.spec.ts`
  ausführen. Echte Geräteabnahme an P000 übergeben.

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

### Prüfdaten für die Specs

- Bei erlaubtem `https://draw.example` müssen `https://draw.example.evil`,
  `https://draw.example:8443`, die Hub-Origin und URLs mit Userinfo als
  Einbettung scheitern. `javascript:`, `data:`, `file:` und
  `obsidian://new` auch als externe Eingabe ablehnen. Vor einem Klick
  null Netzwerkanfragen an die App-Origin nachweisen.
- In der Embed-Spec eine echte Antwort mit `frame-ancestors 'none'`
  ausliefern. Auf den bedienbaren externen Weg prüfen. Keine fremden
  DOM-Inhalte auslesen und keine Wartezeit als Fehlererkennung verwenden.
- In der Window-Spec Popup-Rückgabe null, zweiten Klick, Schließen,
  Reload und Rückkehr prüfen. Bei 360 × 800 und 1440 × 900 sind
  Rückweg und App-Fläche ohne horizontales Scrollen erreichbar.
  Lokale Test-App mit sichtbarem Speicherstand für CI verwenden.
  Die echte Excalidraw-Probe bleibt ein separater Pflichtbeleg.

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
  zur Menschen-Abnahme nach [P000](EPIC-000-testsuite-fuer-menschen.md) delegieren.
- [ ] `npm run gate` lokal grün, GitHub Actions verify und e2e-pr sowie
  vollständige E2E- und K8-Läufe gemäß CI-Runbook belegt. Skips separat ausweisen.
- [ ] Tracker und Issues gesichtet, Defekt-PRs mit `Fixes #<nr>`,
  Epic-Index und Status aktualisiert, `npm run check:epics` grün.
