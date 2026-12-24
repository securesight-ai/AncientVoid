# EPIC-P115 — Apps als Seiten und eigene Fenster in AncientVoid

**Status:** abgeschlossen 2026-12-24 (Code + automatisierte Tests grün) — Menschen-Abnahme nach P000 verschoben · **Phase:** P115 · **Dauer:** 23.12. bis 24.12.2026; geplant waren 3–5 Entwicklungstage · **Tracker:** [#1329](https://github.com/securesight-ai/AncientVoid/issues/1329).
**Abhängigkeit:** [P114](EPIC-P114-sitzungsregeln-skill-vorschlaege.md) abgeschlossen am 23.12.2026. Erst nach erneutem Startcheck mit T115.1 beginnen.

Startcheck für die Planung (16.12.2026): Basis main #1316, offene PRs
#1317–1319, #1326–1328 ohne fachliche Abhängigkeit. Keine PRs übernommen.
Parallele Indexänderungen geprüft, P115 frei. Vor Baubeginn Notizen-Shell
und Sessions erneut abgleichen (hubctl ohne Gerätetoken, 401).

Nachprüfung am 20.12.2026 gegen main `861e078d0`, 497 Commits nach #1335:

- P114 hat T114.5, T114.6 und T114.8 bis T114.10 offen, kein PR unterwegs.
  Der Baubeginn bleibt gesperrt.
- Der Notizen-Zweig `feat/p50-notizen-shell` liegt vollständig in main.
- Seit dem Entwurf gelten Frames je App-Instanz (T112.126). Sie stehen im
  Abschnitt „Architektur und Vertrauen“ und in T115.2.
- P119 arbeitet seit dem 19.12.2026 an denselben Dateien. #1488 und #1492
  sind in main. #1496 ändert `app/Dock.tsx`, `app/TabIcon.tsx` und
  `app/shell/`, für T119.6 liegt ein Worktree bereit. Vor T115.3 und
  T115.4 diese Dateien erneut gegen P119 abgleichen.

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
| Andere Seite: HTTPS, oder mit Klartext auf diesem Rechner | Direkt extern öffnen, Pfeilsymbol | Browser bestimmt Fenster oder Tab |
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
im direkt geöffneten externen Tab weicht im Betrieb ab. Profil, Browser,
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

- PWA-Feature `features/apps/` gemäß [ADR-0146](../docs/adr/0146-feature-schichten-architektur.md)
  und mit Frame je App-Instanz ([architecture.md](../docs/architecture.md),
  Abschnitt „Dependency Injection“): `createAppsFeature(deps)` liefert
  `Provider` und `frame`, Komponenten lesen über `useAppsFrame()`. Das
  Feature importiert nichts aus `app/`. Die Verdrahtung steht in
  `app/wire-apps.ts` und meldet sich in `app/wire-frame.ts` an. Vorbild:
  `features/nyx/application/frame.ts` mit `app/wire-nyx.ts`; der Frame
  enthält dort schon `openPopout` als Port.
- Das Seitenmenü ist ein fester Katalog. `app/shell/areas.ts` teilt die
  Seiten in Bereiche, `app/shell/AreaLinks.tsx`, `app/shell/Sidebar.tsx`
  und `app/Dock.tsx` lesen daraus. Apps kommen als eigener Bereich `apps`
  am Ende von `AREAS` dazu und am Handy als Abschnitt im Blatt „Mehr“.
  `SIDEBAR_ENTRIES` samt Reihenfolge und Sichtbarkeit bleiben, wie sie sind.
- Eine Route `#/apps/<uuid>` und ein P34-Fensterziel pro App-ID, nie eine
  URL aus dem Hash starten. Bestehende PopoutShell und Fensterverwaltung um
  diesen Zieltyp erweitern.
- Gerätespezifische, versionierte Browserpräferenz mit UUID, Name, Icon-ID,
  Typ, Ziel, Reihenfolge und Sichtbarkeit. Bei jedem Lesen validieren.
  Defekte Einträge einzeln melden und reparierbar machen. Nach Löschen der
  Browserdaten neu einrichten. Kein Hub-Zustand, keine neue Agenten-API.
- Extern nur HTTPS ohne Zugangsdaten — oder Klartext zu einer Schleife-Adresse
  auf diesem Rechner (T115.7) —, keine Geheimnisse in URLs, kein
  opener oder Referrer. Einbetten nur für geprüfte, explizit freigegebene
  fremde Origins. Hub-Origin ausschließen, iframe sandbox und Permissions
  Policy minimal halten. Keine Hub-Tokens, Sessiondaten oder Fensterbefehle
  an Fremdseiten. Kein Proxy zum Umgehen von frame-ancestors oder
  X-Frame-Options.
- Keine Dokument-CSP in diesem Epic. Die PWA hat heute keine, weder als
  Meta in `apps/pwa/index.html` noch als Header in
  `apps/hub/src/composition/app-static.ts`. Medien-Embeds laden bereits
  Ursprünge verschiedener Anbieter
  (`features/media/presentation/StreamingTab.tsx`). Eine Liste `frame-src`
  müsste sie alle führen und ist eine eigene Aufgabe. Die Begrenzung hier
  leistet die Zielprüfung vor dem Rendern.
- „Extern öffnen“ bleibt außerhalb des Frames erreichbar. Ein
  [iframe-load-Ereignis](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#load_and_error_event_behavior)
  belegt keinen Erfolg. Offline zeigt die Shell den letzten lokalen Stand
  mit Zeitstempel und lässt die Navigation bedienbar.

### Verbindliche Regeln für die Umsetzung

1. **Eintrag.** Als lokale diskriminierte Union modellieren. Gemeinsame
   Felder `id` (UUID), `name` (getrimmt, 1–64 Zeichen), `icon` als ID aus
   `TabIconName` (`app/TabIcon.tsx`) und `visible`. Genau eine Variante je Eintrag:
   `external` mit geprüfter URL (HTTPS oder Schleife-Adresse), `embed` mit geprüfter Vorlage und Ziel-URL,
   `obsidian` mit Vault-Name und optionaler Zuordnung zum AncientVoid-Vault.
   Reihenfolge ist die Array-Reihenfolge innerhalb der Gruppe „Apps“.
   Keine frei editierbaren Protokolle, HTML-Icons oder Skripte.
2. **Speicher.** Format `{version:1, entries:[...]}` im localStorage unter
   `ancientvoid.apps.v1`, wie die übrigen Geräteeinstellungen. Ein
   Browserprofil, ein Hub: Der Hub liefert die PWA von seinem eigenen
   Ursprung, die PWA ruft die API relativ auf, der Ursprung trennt die
   Speicher. Kein automatischer Import aus Links oder Agentenausgaben.
   Fehlender Schlüssel ergibt eine leere Liste ohne leere Menügruppe.
   Doppelte IDs nach dem ersten gültigen Eintrag überspringen und melden.
   Unbekannte Version unverändert lassen. Bei Schreibfehler bleibt der letzte
   gespeicherte Stand aktiv. Andere Fenster per Storage-Event aktualisieren.
   Entfernte IDs zeigen „App entfernt“ mit Rückweg. Laufende Editoren vor
   Entfernen oder Zielwechsel ausdrücklich bestätigen lassen.
3. **Zielprüfung.** Vor Speichern, Vorschau und Öffnen dieselbe reine
   Funktion verwenden. Mit URL-Parser prüfen, keine Präfixvergleiche.
   Keine Userinfo, Steuerzeichen oder aktiven URI-Schemata. Für den Pilot
   nur die konfigurierte Origin inklusive Port mit Startpfad `/`,
   ohne Query und Fragment. Klartext gilt nur zu `127.0.0.1`, `localhost`
   und `[::1]` (T115.7, dieselben Namen wie `isSafeOrigin` im Hub): Die
   Browser behandeln nur sie wie eine sichere Herkunft, jedes andere
   HTTP-Ziel bleibt abgewiesen. Die Kurzformen `http://127.1:Port` und
   `http:127.0.0.1:Port` schreibt der URL-Parser zu `127.0.0.1` um.
   Liegt die App auf derselben Site wie der Hub (Schema und Rechner gleich,
   der Port zählt nicht), teilen ihr eigener Tab und der Rahmen den
   Browserspeicher; der Hinweis im Formular sagt das.
   Die Freigabe steht in der Bauzeit-Variable
   `VITE_AV_EMBED_ORIGINS`, Ursprünge mit Komma getrennt. Vorbild ist
   `VITE_AV_ENTRY_ORIGIN` in `features/session/presentation/SessionBanners.tsx`
   (Bauschritt in `docs/zugaenge-vermittler.md`). Der Betreiber gibt frei,
   nie das Formular. Die reine Funktion bekommt die Liste als Argument,
   ungültige Listeneinträge überspringen und melden. Fehlt die Freigabe,
   ist nur extern möglich. Freigabe ändern oder entfernen heißt neu bauen.
   Keine CSP aufweichen, auch keine bestehende. Hub-Cookies dürfen die
   App-Origin nicht erreichen. Keine serverseitigen URL-Abrufe. Symbole
   lokal beziehen.
4. **Fenster.** `#/apps/<uuid>` und Fensterziel `{kind:"app", appId}`
   nur für Einbettungen. Unbekannte IDs, Links und native Ziele im Hash
   lösen keine externe Navigation aus. P34-Kanal ausschließlich zwischen
   AV-Fenstern nutzen. Fremde postMessage-Daten ignorieren. Ein P34-hello
   bestätigt nur die Shell. Bei ausbleibender Bestätigung, Reload oder
   geschlossenem Hauptfenster bleibt der erreichbare Editor bedienbar.
   Zurückholen öffnet bei Bedarf die Hauptansicht aus einer Nutzeraktion.
   „In eigenes Fenster“ ruft `openPopout` aus `app/windows/windows.ts` und
   erhält `opened`, `focused` oder `blocked`. `focused` meldet der zweite
   Klick. Bei `blocked` bleibt die App-Seite offen und bietet den Knopf
   erneut an.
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

- [x] **T115.1 Pilot** (K10, AC 1). [PR #1695](https://github.com/securesight-ai/AncientVoid/pull/1695). In einem isolierten Testprofil zwei
  unterscheidbare Formen zeichnen. Nach dem Wechsel eine verschieben und
  nach Rückkehr und Reload beide Positionen prüfen. Keine echten Nutzerdaten.
  Prüfen, ob ein alter Tab beim Schließen neuere Änderungen überschreibt.
  Version, Origins, Browser, Rechte, Speichermodus und Ergebnis im PR
  festhalten. Bei Datenverlust, erforderlichem manuellen Export für jeden
  Wechsel oder fehlendem Testzugang hier stoppen und Entscheidung einholen.
  - Ergebnis 23.12.2026: **bestanden**. Zeichnung überlebt Seiten- und
    Fensterwechsel, ein alter Rahmen überschreibt nichts, `allow-same-origin`
    ist nötig. Abweichung: Entwicklungsserver statt Produktionsbau auf
    HTTPS-Origin; das bleibt Pflichtbeleg in T115.6
    ([Bericht](../docs/2026-12-23_p115-excalidraw-pilot.md)).
- [x] **T115.2 Einstellungen** (K10, AC 2–3). [PR #1709](https://github.com/securesight-ai/AncientVoid/pull/1709),
  gemergt als `ecfdf7a97`. Zuerst ungültige Einträge
  und Speicherfehler in `apps/pwa/test/features/apps/` testen. Danach
  Modell, Speicheradapter und Formular unter `apps/pwa/src/features/apps/`,
  mit Frame und Verdrahtung wie im Abschnitt „Architektur und Vertrauen“.
  `features/settings/presentation/SidebarSettings.tsx` als Vorbild nutzen.
  Das Vorbild liest die Shell nur über seinen Frame (`useSettingsFrame()`);
  Apps machen dasselbe über `useAppsFrame()`.
  Umordnen auch per Tastatur, Beschriftungen über bestehende i18n.
  Mit dem Ordner `features/apps` wird `apps/pwa/test/guide-inventory.test.ts`
  rot. Im selben PR anlegen: die Zeile `feature:apps` in
  `docs/guide/inventory.md` mit `apps-settings` als letzter Zelle, die
  Überschrift `### feature:apps` in `docs/guide/README.md` und
  `e2e/specs/apps-settings.spec.ts` mit dem ersten Fall. Die neue Gruppe
  in die `GROUPS`-Liste von `e2e/specs/settings-layout.spec.ts` eintragen.
  AC 2 zunächst im Formular prüfen, Menüprüfung in T115.3 ergänzen.
  - Ergebnis 23.12.2026: **umgesetzt.** Geräteliste, Zielprüfung und Formular.
    Nicht automatisch belegt in diesem PR: die Bestätigungsdialoge für laufende
    Editoren — erreichbar erst, wenn T115.4 `isRunning` verdrahtet.
- [x] **T115.3 Öffnen** (K10, AC 2, 4–5). [PR #1710](https://github.com/securesight-ai/AncientVoid/pull/1710),
  gemergt als `ecca27de2`. Unter `apps/pwa/src/` den
  Bereich `apps` in `app/shell/areas.ts` anlegen und in
  `app/shell/AreaLinks.tsx`, `app/shell/Sidebar.tsx`, `app/Dock.tsx` und
  `app/route.ts` anbinden. `Sidebar.tsx` und `Dock.tsx` suchen Einträge in
  `SIDEBAR_ENTRIES` ohne Rückfall; App-IDs liegen dort nicht.
  `apps/pwa/test/app/shell/areas.test.ts` zählt dann sechs Bereiche,
  `apps/pwa/test/app/route.test.ts` prüft die neue Route. Vor dem Rendern
  Ziel prüfen. Als Test-Origins `https://draw.example` (freigegeben) und
  `https://draw.example.evil` über `page.route` ausliefern, ohne Server
  und Port (Muster: `e2e/specs/zugaenge-hinweis.spec.ts`). Bestehende
  Menüsortierung und Notizen beibehalten. Native Vorlage erst mit T115.5
  sichtbar machen.
  - Ergebnis 23.12.2026: **umgesetzt.** Route, sechster Bereich im Menü, App-Seite
    mit Rahmen und externem Weg. Nicht automatisch belegt in diesem PR: das
    Ablösen in ein eigenes Fenster und das Handy-Fenster-Subjekt (T115.4),
    die Aktion für Obsidian-Einträge (T115.5).
- [x] **T115.4 Fenster** (K10, AC 1, 5–6) [PR #1711](https://github.com/securesight-ai/AncientVoid/pull/1711). `app/windows/protocol.ts`,
  `windows.ts`, `PopoutShell.tsx` im selben Ordner und
  `app/use-popout-windows.ts` anschließen. In `protocol.ts` sind es vier
  Stellen: `WindowTarget`, `targetKey`, `popoutUrl` und `parseTarget`.
  Am Handy das Fenster-Subjekt in `app/windows/phone-windows.ts`
  (`subjectOf`) anbinden; vorher den Stand von P119.7 ansehen.   Bestehende Fenster nicht duplizieren. Speicherprobe aus T115.1 mit finaler
  Oberfläche wiederholen. Wiederholt: Pilotbericht Abschnitt 7.
- [x] **T115.5 Obsidian** (AC 7) [PR #1712](https://github.com/securesight-ai/AncientVoid/pull/1712). URI-Builder separat testen, danach
  Vorlage und Dateiaktion in der Notizenansicht verbinden. Die Notizen
  sind das Feature `apps/pwa/src/features/vault/`; Dateien öffnet
  `openFile` in `presentation/VaultPane.tsx`, die Kopfleiste ist
  `VaultToolbar.tsx`. In Playwright Übergabe am Öffnungsaufruf
  aufzeichnen, keine lokale Installation voraussetzen.
- [x] **T115.6 Abnahme** (K10, AC 1–7) [PR #1712](https://github.com/securesight-ai/AncientVoid/pull/1712). Funktionsinventar und Einrichtung
  inklusive Updates und Entfernen der Freigabe dokumentieren. Gezielte
  Regressionen in `e2e/specs/windows.spec.ts` und `e2e/specs/vault.spec.ts`
  ausführen. Echte Geräteabnahme an P000 übergeben, dort als T000.71
  übernommen (23.12.2026).
- [x] **T115.7 Schleife-Adressen** (K10, AC 8) [PR #1733](https://github.com/securesight-ai/AncientVoid/pull/1733). Anlass ist die Instanz des
  Nutzers: ein Entwicklungsserver auf `http://127.0.0.1:5020`. Die Zielprüfung
  `checkHttpsUrl` in `apps/pwa/src/features/apps/domain/target.ts` heißt
  künftig `checkAppUrl`: HTTPS überall, HTTP nur zu `127.0.0.1`, `localhost`
  und `[::1]`. `domain/parse.ts` folgt. Im Katalog `apps.problem_scheme` und
  `apps.target_hint` neu fassen, dazu `apps.opens_same_site_hint` für den
  geteilten Speicher auf gleicher Site (`sharesSiteWithHub`). In
  `e2e/support/apps.ts` die Ursprünge für den E2E-Bau, je ein Fall in
  `apps-embed.spec.ts` und   `apps-settings.spec.ts`. Speicherprobe mit der echten Instanz im Pilotbericht ergänzen.
  Ergänzt: Pilotbericht Abschnitt 8. Live noch nicht ausgeliefert (siehe Retro).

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
- **AC-P115-8** Wenn ein Ziel Klartext spricht, dann muss die PWA es nur zu
  `127.0.0.1`, `localhost` und `[::1]` annehmen und jedes andere HTTP-Ziel
  abweisen (← PM115-7). Beweis mittels `apps-target.test.ts`,
  `apps-settings.spec.ts` und Embed-Spec mit Schleife-Adresse.

### Prüfdaten für die Specs

- Bei erlaubtem `https://draw.example` müssen `https://draw.example.evil`,
  `https://draw.example:8443`, die Hub-Origin und URLs mit Userinfo als
  Einbettung scheitern. `javascript:`, `data:`, `file:` und
  `obsidian://new` auch als externe Eingabe ablehnen. Vor einem Klick
  null Netzwerkanfragen an die App-Origin nachweisen.
- Bei erlaubtem `http://127.0.0.1:5020` müssen `http://127.0.0.1:7373` (der
  Hub daneben), `http://127.0.0.1.evil/`, `http://127.0.0.2/`, `http://0.0.0.0:5020/`,
  `http://localhost./` und Adressen mit Zugangsdaten scheitern.
- Der E2E-Bau in `e2e/support/global-setup.ts` setzt
  `VITE_AV_EMBED_ORIGINS=https://draw.example,http://127.0.0.1:5020` fest.
  Die Specs beantworten alle Origins über `page.route`, ohne Server und Port;
  ein Dienst auf diesem Port wird nie erreicht.
- In der Embed-Spec `https://draw.example` mit `frame-ancestors 'none'`
  beantworten. Auf den bedienbaren externen Weg prüfen. Keine fremden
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
7. **PM115-7** Klartext lädt Ungeprüftes in den Rahmen. HTTP nur zu Schleife-Adressen, alles andere bleibt abgewiesen.

## 7. Definition of Done

- [x] Excalidraw-Pilot einschließlich Speicherprobe erfolgreich, Einrichtung
  und Grenzen dokumentiert, alle drei Wege aus Einstellungen und Menü erreichbar.
- [x] Alle AC automatisiert soweit möglich, jeder neue Ablauf mit Spec in
  `e2e/specs/`. Echte Omarchy-Fensterwirkung und Handy-Übergabe bei Aufnahme
  zur Menschen-Abnahme nach [P000](EPIC-000-testsuite-fuer-menschen.md) delegieren.
- [x] `npm run gate` lokal grün, GitHub Actions verify und e2e-pr sowie
  vollständige E2E- und K8-Läufe gemäß CI-Runbook belegt. Skips separat ausweisen
  (Retro, Abschnitt Messlatte).
- [x] Tracker und Issues gesichtet, Defekt-PRs mit `Fixes #<nr>`,
  Epic-Index und Status aktualisiert, `npm run check:epics` grün.

## Retro (24.12.2026)

**Umfang.** In Umsetzung vom 23.12. bis 24.12.2026 in sechs PRs: #1695
(T115.1), #1709 (T115.2), #1710 (T115.3), #1711 (T115.4), #1712 (T115.5 und
T115.6), #1733 (T115.7, am 24.12. aus einem Befund des Nutzers nachgezogen).
Geplant waren 3–5 Entwicklungstage; T115.4 bis T115.6 bauten auf dem Pilot
auf.

**Messlatte.** Lokales `npm run gate` auf `e172f06262`, 24.12.2026, Ende
16:11, Exit 0: 877 Testdateien bestanden (6956 Tests, 11 übersprungen), E2E
1278 bestanden und 54 übersprungen in 16 Specs (am meisten `media-mini` mit
27, `terminal` mit 7). Auf #1733 lief `e2e-pr` in vier Shards grün. Der
Nightly auf `d9f129432f` ist in der Abschluss-PR vermerkt.

### AK-Matrix

- AC-P115-1: 🟢 erfüllt. Beleg: `e2e/specs/apps-window.spec.ts` (16 Fälle im
  Gate), Speicherprobe im
  [Pilotbericht](../docs/2026-12-23_p115-excalidraw-pilot.md) Abschnitt 7.
- AC-P115-2: 🟢 erfüllt. Beleg: `e2e/specs/apps-settings.spec.ts` (3 Fälle).
- AC-P115-3: 🟢 erfüllt. Beleg: `apps-preferences.test.ts`, Settings-Spec.
- AC-P115-4: 🟢 erfüllt. Beleg: `e2e/specs/apps-embed.spec.ts` (6 Fälle).
- AC-P115-5: 🟢 erfüllt. Beleg: `apps-target.test.ts`, Embed-Spec mit zweiter
  Origin.
- AC-P115-6: 🟢 erfüllt, soweit automatisierbar. Beleg: Window-Spec. Die
  Fensterwirkung am echten Gerät ist nach P000 (T000.71) delegiert.
- AC-P115-7: 🟢 erfüllt, soweit automatisierbar. Beleg:
  `e2e/specs/apps-obsidian.spec.ts` (3 Fälle). Die Übergabe am Handy ist nach
  P000 (T000.71) delegiert.
- AC-P115-8: 🟢 erfüllt. Beleg: `apps-target.test.ts`, Settings-Spec,
  Embed-Spec mit Schleife-Adresse; Pilotbericht Abschnitt 8.

### Erkenntnisse

1. **PM115-1 trat ein und hat den Entwurf verändert.** Der Pilot maß den
   getrennten Browserspeicher (Pilotbericht Abschnitt 3); seine Folgen wurden
   zur Vorgabe für T115.2 bis T115.4 (Abschnitt 6, #1695).
2. **PM115-7 trat einen Tag nach T115.6 ein.** Die Instanz des Nutzers
   spricht Klartext, die Planung ging von HTTPS aus. Nachgezogen als T115.7
   (#1733). Die Instanz des Nutzers hätte zum Pilotobjekt gehört.
3. **Die Freigabe einer Einbettung hängt am Bau der PWA.** Der Rollout am
   24.12.2026 hat `eb42f7101f` ausgeliefert. Die Korrektur aus #1733 und die
   Freigabe von `http://127.0.0.1:5020` sind live deshalb nicht wirksam.
4. **PM115-2 bis PM115-6 wurden nicht beobachtet.** Zu jedem steht ein Test
   aus der AK-Matrix; kein Bug-Akte nennt P115.

### Action Items

- **AI-P115-1:** Live ausliefern: Rollout auf einen Stand ab `c70dd285a9`,
  PWA gebaut mit `VITE_AV_EMBED_ORIGINS=http://127.0.0.1:5020`. Der Rollout
  startet die Agenten-Sitzungen neu, deshalb nur auf Zuruf. — zurück als:
  Vorgang im Live-Betrieb.
- **AI-P115-2:** Freigabe zur Laufzeit erteilen, damit sie kein Rollout
  verliert. — zurück als: [#1713](https://github.com/securesight-ai/AncientVoid/issues/1713) (offen, Entscheidung des Nutzers).
- **AI-P115-3:** Menschen-Abnahme am Gerät. — zurück als: T000.71 in
  [P000](EPIC-000-testsuite-fuer-menschen.md), bereits übernommen.
