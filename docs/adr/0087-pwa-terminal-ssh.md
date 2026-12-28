# ADR-0087 — PWA-Terminal: SSH über den Hub, Allowlist in der Config

**Status:** akzeptiert · **Betrifft:** `packages/contracts/src/terminal/`,
`packages/core` (`terminals` in HubConfig), `apps/hub/src/modules/terminal/`,
`apps/pwa/src/features/terminal/`.

## Kontext

Operatoren brauchen vom Handy/PC aus eine Shell auf erlaubten Hosts
(z. B. evox2), ohne Cursor/Plan-Umwege — etwa um Peer-`hub.config` zu
pflegen. Native PTY-Module sind ausgeschlossen (AGENTS.md: kein natives
Addon neben `node:sqlite`).

## Entscheidung

1. **Allowlist** `terminals[]` in `hub.config.json`: jedes Ziel hat `id`,
   `label` und entweder `ssh` (OpenSSH-Ziel/`Host`-Alias) oder `local: true`
   (Hub-Host via `script -qfc 'bash -l'`). Keine freien Hostnamen vom Client.
2. **API:** `GET /api/terminals`, Ticket `POST /api/terminals/:id/ticket`,
   Stream `GET /api/terminals/:id/stream?ticket=` (WebSocket, Auth wie STT).
3. **Transport:** JSON-Frames `{t:"i"|"o"|"r"|"x"|"e",…}` — stdin/out als
   Text, Resize als Hinweis (Start-`COLUMNS`/`LINES`; ohne node-pty kein
   zuverlässiges Live-Resize).
4. **PWA:** Tab „Terminal“ (Mehr-Menü), xterm.js, nur konfigurierte Ziele.
5. **K5:** kein EventBus — nur REST/WS. Secrets bleiben in SSH-Agent/Keyfiles
   des Hub-Prozesses, nie in der PWA.

## Konsequenzen

- Contracts + Config + Route-Tests; Inventar-Eintrag.
- Ohne `terminals[]`: leere Liste, Seite erklärt die Config.
- Fail loud: SSH-Fehler / Exit als Stream-Ereignis sichtbar.

## Nachtrag 2026-11-20 — Sitzung überlebt das Trennen

Nutzerwunsch: Die letzte Terminal-Sitzung bleibt offen, auch wenn man den
Tab oder die App verlässt.

- Die Shell gehört einer **Hub-Sitzung** (id per Frame `{t:"s",id}`), nicht
  der WebSocket. Schließt der Browser normal oder bricht die Verbindung ab,
  läuft die Shell weiter; nach `TERMINAL_DETACH_TTL_MS` (60 min) ohne
  Verbindung beendet der Hub sie.
- Wiederanhängen: `…/stream?ticket=…&session=<id>` (Ticket bleibt Pflicht).
  Der Hub sendet zuerst `{t:"s"}`, dann den Ausgabe-Puffer
  (`TERMINAL_BACKLOG_CHARS`). Ein zweiter Client übernimmt, der alte bekommt
  Close-Code 4409.
- Beenden: Der Client schließt mit `TERMINAL_CLOSE_END` (4000), dann endet
  die Shell sofort. In der PWA heißt der Knopf „Beenden“.
- Grenze: `TERMINAL_MAX_ACTIVE` zählt laufende Sitzungen. Ist sie erreicht,
  weicht die am längsten getrennte Sitzung.
- PWA: `localStorage["ancientvoid.terminal.last"]` merkt sich `{target, session}`.
  Beim Öffnen des Tabs und bei `visibilitychange → visible` wird automatisch
  wieder angehängt.
- K7: Sitzungen sind flüchtig. Ein Hub-Neustart beendet sie, und der Client
  startet dann eine neue Shell. Wer Sitzungen über Hub-Neustarts hinweg
  braucht, nutzt tmux auf dem Ziel.

## Nachtrag 2026-11-23 — Shell-Auswahl, Auto-Erkennung, Farben, Copy/Paste

Nutzerreport nach dem ersten Arbeiten im Terminal-Tab: Farben passten nicht
zur App, die Shell war starr bash, und Einfügen (Strg+V) war unmöglich.

- **Shell pro Ziel:** lokale Ziele bekommen optionales `shell` (Pfad oder
  Name, Default bash) in `hub.config.json`. Login-Flag (`-l`) nur für
  bash/zsh. Die API (`TerminalTarget`) ändert sich nicht — `shell` bleibt
  Hub-intern, kein Contract-Bruch.
- **Auto-Erkennung:** `terminalAutodetect` (Default an) hängt die auf dem
  Hub-Host installierten Login-Shells (`/etc/shells`, Fallback-Sonde) als
  Ziele `local-<name>` an die Allowlist — config first, Duplikate und
  belegte ids übersprungen. Damit ist „ohne Config: leere Liste“ nur noch
  mit `terminalAutodetect: false` erreichbar.
- **Farben:** das xterm-Theme entsteht aus den App-Tokens
  (`terminal-theme.ts`), komplette ANSI-16-Palette; Cursor, Markierung und
  ANSI-Magenta laufen auf `--accent`. Die Fläche bleibt dunkel
  (`--content-terminal`, dokumenteneigen — auch im hellen App-Thema), weil
  Shell-Ausgaben auf Dunkel getunt sind.
- **Copy/Paste:** `attachCustomKeyEventHandler` + Klassifikator
  (`terminal-clipboard.ts`). Paste (Strg/Cmd+V ± Shift, Shift+Einfg) wird
  nur aus xterms Tastenlogik genommen — das native paste-Event der
  xterm-Textarea fügt ein (Bracketed Paste, kein Berechtigungsdialog).
  Copy: Strg/Cmd+Shift+C, Strg+Einfg, Strg+C mit Markierung (ohne bleibt
  es SIGINT), über den einen Kopierweg (ADR-0090). Toolbar-Buttons decken
  das Handy ohne Tastatur ab. OS-Kürzel außerhalb der Seite (z. B. Win+V
  der Windows-Zwischenablagenhistorie) bleiben außer Reichweite der App.

## Nachtrag 2026-11-28 — herdr-Ziel, PTY-Größe, mobile Tastenleiste

Nutzerreport: „herdr ist als Terminal integriert und wählbar“ (war nie so —
die Herdr-Evaluation 2026-10-26 hatte Option C gewählt) und „ohne
Tastatur keine Pfeil-/Rechner-Tasten — Navigation in der CLI unmöglich“.
Befund: Der Terminal-Tab konnte **TUIs nie starten** — `script` allokiert
das PTY ohne Fenstergröße, herdr verweigert mit „zero-sized grid“, und die
`COLUMNS`/`LINES`-Env half nur Bash, nicht TUIs. Außerdem fehlte jede
Bildschirmtastatur-Zeile.

- **PTY-Größe:** Der lokale Spawn läuft als
  `script -qfc "stty rows R cols C; exec <shell>"` — stty dimensioniert das
  PTY, bevor die Shell/TUI startet. Live-Resize über den bereits im
  Contract existierenden `r`-Frame: best effort per
  `/proc/<script>/children` → `readlink fd 0` → `stty -F <slave>` (Linux,
  ohne natives Modul; TIOCSWINSZ schickt SIGWINCH). SSH-Ziele haben kein
  lokales PTY — dort bleibt es bei der Startgröße (Hinweis, kein Fehler).
  Beim Wiederanhängen einer Sitzung übernimmt der Hub die Größe des neuen
  Clients. Die PWA meldet Fit-Änderungen (`term.onResize`) als `r`-Frames.
- **herdr als Terminal-Ziel** (Nutzerentscheid, über die Evaluation
  gelegt — die Runner-Ebene/Option B/C bleibt unberührt): PATH-Autodetect
  ergänzt `{id:"herdr", local:true, shell:<pfad>}` **vor** den Shells (ohne
  Config-Ziele damit Standardziel), config first bleibt; dedupliziert gegen
  konfigurierte ids/Shells; `terminalAutodetect: false` schaltet es ab. Der
  echte herdr-Client läuft als TUI im Terminal-Tab; die Panes hält der
  herdr-Server — Sitzungen überleben damit Hub-Neustarts (schließt die
  K7-Flüchtigkeit aus dem Nachtrag 2026-11-20 für dieses Ziel).
- **Tastenleiste im Termux-Muster** (`TerminalKeys.tsx` + reine Codierung
  in `terminal-keys.ts`): zwei Reihen bei primärer Touch-Eingabe — Esc/Tab/Ctrl/Alt/
  PgUp/PgDn/Home/End und Pfeile/Ins/Del/Bksp/Enter. Codierung: CSI im
  Normalmodus, SS3 bei Application-Cursor-Keys (xterm `terminal.modes`),
  Modifikatoren als `CSI 1;{mod}`-Parameter. **Sticky Ctrl/Alt**
  (Einmal-Modifikator, `aria-pressed`): die `onData`-Transformation
  kombiniert den nächsten einzelnen ASCII-Buchstaben aus der
  Bildschirmtastatur (`\x03` für Ctrl+C, ESC-Präfix für Alt) und entwaffnet
  danach; Einfügen und bereits kodierte Eingaben gehen unverändert durch.
  Tastenpressen fokussieren nie (`pointerdown` verhindert) — sonst schließt
  jede Taste die Bildschirmtastatur. Lateinische Kürzel wie in Termux;
  aria-labels übersetzt (de/en).
- **Tastatur-Overlay** (zweiter Nutzerreport 28.11.2026: „Tastatur überdeckt
  die Tasten"): drei Ursachen, drei Fixes, die komponieren —
  1. Meta-Viewport bekommt `interactive-widget=resizes-content` (Chrome/PWA:
     das Layout schrumpft mit der Tastatur). `zoom.ts` schreibt die Meta
     runtime um und warf den Parameter bisher still weg — jetzt werden nur
     die Zoom-Parameter ersetzt, der Rest bleibt.
  2. Die Terminal-Seite füllt die Fläche wie die Übersicht
     (`.app-page:has(> .terminal-page)` → `100dvh/--ui-zoom`/Dock-Freiraum).
     Vorher war sie inhaltshoch: das xterm-Raster hielt sie auf ~24 Reihen
     fest, unabhängig vom Viewport — Live-Resize hatte nichts zum Arbeiten.
  3. `terminal-viewport.ts` (rein): der `visualViewport`-Fallback misst den
     abgedeckten Streifen (`keyboardInset`, Schwellen gegen Adressleisten,
     Pinch-Zoom ausgeschlossen) und hebt die Leiste per CSS-Variable
     darüber — für iOS/ältere Browser, wo das Layout nicht mitschrumpft;
     mit resizes-content bleibt der Streifen 0. Beide Wege enden im
     fit → `r`-Frame → Live-Resize der PTY.
  Wenn die Terminal-Leiste umbricht oder eine Statusmeldung Platz
  beansprucht, ändert sich die Terminal-Fläche auch bei gleichbleibendem
  Viewport. Ein ResizeObserver am Terminal-Host löst dann denselben Fit aus.
- Tests: Unit für Codierung/Transformation/Tastatur-Streifen,
  Herdr-Erkennung und PTY-Resize; Route-Integration gegen echtes
  `script`/bash (`stty size` als Zeuge); E2E mit herdr-Stand-in (Banner,
  Pfeil/Tab/Bksp-Sequenzen, Sticky-Ctrl, Meta-Regression, schrumpfender
  Viewport resized die Sitzung live) — `e2e/specs/terminal.spec.ts`,
  `--repeat-each=3` grün.

## Nachtrag 2026-12-01 — Touch-Auswahl, Maus unter UI-Zoom, UTF-8 über Chunk-Grenzen, TUIs

Nutzerreport: „Im Terminal sind teilweise Nachrichten falsch dargestellt
und überlappen, und ich kann nichts kopieren." Drei Ursachen, drei Fixes:

- **Touch-Auswahl (BUG-0329):** xterm.js hört nur auf Mausereignisse; Chrome
  erzeugt für einen Touch-Drag keine. `terminal-pointer.ts` übersetzt die
  Geste: Halten (450 ms) → synthetisches `mousedown` im Wortmodus (detail 2,
  wie die native Textauswahl), Ziehen → `mousemove`, Loslassen → `mouseup`
  — jeweils mit preventDefault gegen Scrollen, Kompatibilitätsmaus und
  Chromes Langdruck-Menü (xterm würde sonst die Textarea fokussieren).
  Kurzer Tipp und Wischen bleiben beim Browser (Scrollen, Fokus).
- **Maus unter UI-Zoom (BUG-0330):** xterm teilt `clientX − rect.left`
  (visuelle Pixel) durch `css.cell.width` (Layout-Pixel aus measureText);
  unter `html { zoom }` (EPIC-P20) lag die Zelle um den Zoom-Faktor daneben.
  Der Zeiger misst den effektiven Zoom an der Screen-Fläche (sichtbare /
  Layout-Breite) und löst Mausereignisse mit umgerechneten Koordinaten neu
  aus (Capture am Dokument, xterms preventDefault wird gespiegelt). Bei
  100 % läuft alles unverändert durch; FitAddon war nie betroffen.
- **Auswahl in TUIs mit Maus-Tracking (BUG-0333):** herdr schaltet
  `?1000h`/`?1002h` (am echten Client 0.9.5 gemessen); xterm schaltet dann
  die Auswahl ab und meldet den Druck der Anwendung. xterm prüft Shift
  oder auf Mac-Plattformen Option (`shouldForceSelection`). Die Touch-Geste
  setzt beide Modifikatoren bei aktivem Maus-Tracking. Mit
  `macOptionClickForcesSelection` funktioniert Option auch in Browsern,
  die auf einem Touch-Gerät `MacIntel` melden. Dazu der
  **Markier-Modus** als Taste in der Leiste (Touch-Geräte): Ziehen
  markiert ohne Langdruck, `touch-action: none` hält die Geste vom
  Browser; Kopieren, neue Verbindung oder erneutes Tippen beenden ihn.
- **TUI nach dem Wiederanhängen (BUG-0332):** Der Hub hält 64 000 Zeichen
  Backlog — für diff-basierte TUIs (herdr: eine Vollzeichnung ~8–9 KB) ein
  Schwanz ohne Anfang; aufs geleerte Terminal gespielt ergeben sich
  Panels, die „überlappen". Jetzt stößt der Hub nach dem Wiederanhängen ein
  Voll-Neuzeichnen an: zwei SIGWINCH (Reihe kurz weg, wieder her) — am
  echten herdr 0.9.5 gemessen, jedes SIGWINCH löst ~7,8 KB Neuzeichnung
  aus; Shells zeichnen nur die Prompt-Zeile. Belegt: Hub-Integration
  (resizePty-Aufrufe `[80,24] [80,23] [80,24]`; rot ohne Fix).
- **UTF-8 über Chunk-Grenzen (BUG-0331):** Der Hub dekodierte jeden
  PTY-Chunk einzeln — ein mehrbyteiges Zeichen über zwei Reads wurde zu
  zwei �. Jetzt `StringDecoder` je Stream; Backlog-Kürzung und Replay-Stücke
  zerreissen kein Surrogatpaar mehr (`tailWellFormed`, `splitBacklog`).
- **Nicht unserer:** Eine Eingabezeile, die bei schmalem Terminal (z. B. 34
  Spalten bei 130 % Zoom) mitten im Prompt „überlappt" (erstes Zeichen am
  Zeilenende, Rest in der Folgezeile), kommt von Bash-Readline mit einem
  mehrzeiligen Starship-Prompt — im echten PTY ohne xterm identisch
  (`ESC[C`-Salve nach dem Prompt; bug-bash 5.3.0-beta, Jan 2025). Abhilfe:
  Prompt kürzen oder Terminal breiter (weniger UI-Zoom).
- Tests: Unit für Zoom-Rechnung und Geste (`terminal-pointer.test.ts`),
  Hub-Integration mit absichtlich geteiltem „ä" und mit dem Stör-Stapel
  nach dem Wiederanhängen, E2E im Handy-Projekt (Langdruck + Ziehen in
  Shell und in der Mausmodus-TUI, Markier-Taste → „Kopieren" →
  Zwischenablage exakt) und im Desktop-Projekt (Maus bei 130 %/70 %),
  `--repeat-each=3` grün — je rot gegen den Stand ohne Fix. Der
  herdr-Stand-in schaltet Alternativ-Bildschirm und Maus-Tracking wie der
  echte Client.

## Nachtrag 28.12.2026: Einfügen, Kopieren, Bildschirmtastatur (EPIC-P128 T128.4)

- **Einfügen wird vor der Shell geprüft.** Alle Wege laufen durch dieselbe Prüfung, auch das Einfügen des Browsers und der
  Tastatur-Zwischenablage. Steuerzeichen fallen weg. Mehrere Zeilen zeigen erst Ziel und Zeilenumbrüche in einem
  editierbaren Dialog. Die App schickt nie Enter mit.
- **Ohne Einfügemodus der Shell** (bracketed paste) geht nur eine einzelne Zeile hinaus, denn jeder Umbruch wäre dort ein
  Start. Über 100 000 Zeichen lehnt das Terminal ab.
- **Kopieren meldet Erfolg erst nach Bestätigung** des Browsers. „Als Text“ zeigt den Verlauf als normalen, markierbaren Text.
- **Bei offener Bildschirmtastatur** weichen Dock und Bereichsleiste. Eingabe und Sondertasten bleiben sichtbar, Fokus und
  Terminalinstanz bleiben dieselben.
- **Dateien schreibt nie das Terminal.** Der Editor speichert über den autorisierten Dateizugriff mit Versionsprüfung, nicht
  durch simulierte Tasten, und nur auf dem Rechner des Hubs.
- Tests: `apps/pwa/test/features/terminal/paste.test.ts`, `e2e/specs/terminal-eingabe.spec.ts`.
