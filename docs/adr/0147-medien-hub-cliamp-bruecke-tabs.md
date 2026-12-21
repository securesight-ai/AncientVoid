# ADR-0147 — Medien-Hub: cliamp als externe Brücke, Tabs aus der Registry

**Status:** angenommen (Nutzerauftrag 04.12.2026, Epic-Bestätigung über PR #744) · **Betrifft:**
EPIC-P104, `packages/contracts/src/player/`, `packages/core/src/modules/player/`,
`apps/hub/src/modules/player/`, `apps/pwa/src/features/media/` · **Bezug:** ADR-0020, ADR-0030,
ADR-0122, ADR-0145, ADR-0146 (für P101 reserviert), BUG-0179, BUG-0325

## Kontext

Der Medien-Bereich war die Video-Analyse (EPIC-P10.5, ADR-0030). Nutzer wünschen einen
Medien-Hub: Wiedergabe über den auf dem Hub-Rechner installierten `cliamp` (v2-IPC, Daemon mit
Unix-Socket unter `~/.config/cliamp`), YouTube per URL-Paste, Deezer/Spotify als eingebettete
offizielle Flächen, Games als künftige Tabs — und neue Tabs als Registry-Einträge, nicht als
neue Seite. Die Messlatten: K5 (Payloads ≤ 4 KB), K7 (Zustand rekonstruierbar), Fail loud.

cliamp 2.4.1 ist beobachtet: `remote state|capabilities|call|job|cancel|events` (NDJSON),
`cliamp://`-URIs, `visstream`. Deezer hat keinen cliamp-Provider; Spotify schon, aber der
Login kann dem Browser wie dem Daemon abhandenkommen.

## Entscheidung

1. **cliamp bleibt extern und unangetastet.** Der Hub baut kein Player-Zerlegstück, sondern eine
   Brücke: argv-Aufrufe des Kommandos via `spawnArgv` (BUG-0179, keine Shell), nie ein Fork des
   Programms. Der Daemon gehört cliamp; der Hub startet ihn maximal einmal mit Backoff neu
   (AC-P104-1) und baut seinen Zustand aus `remote state` neu auf (K7). Scheitert der zweite
   Versuch, bleibt der Player sichtbar „nicht verfügbar" — kein Endlos-Neustart, kein stiller
   Drop.
2. **Sandbox-Ausnahme (Pfad nach ADR-0122 §3/§5):** Die Brücke startet cliamp direkt, nicht in
   der Sandbox, weil der Daemon den existierenden Socket und die Nutzerkonfig unter
   `~/.config/cliamp` braucht und der Audio-Ausgang des Hub-Rechners erreicht. Das ist zulässig,
   weil die Brücke nur ein versioniertes, unverändertes Programm mit fester Argumentliste ist und
   kein Fremdtool Text aus Team-Sessions ausführt. Sie erhält keine Hub-Secrets; Token bleiben
   beim Hub (PRD §8.5).
3. **Registry zuerst.** `MEDIA_TAB_REGISTRY` in `@ancientvoid/contracts` (Kind `native|bridge|embed`,
   Order, labelKey; `placeholder` für künftige Games-Tabs). Neue Tabs — auch künftige
   Team-Spiele — sind Registry-Einträge; die Sidebar bleibt ein Eintrag „Medien", die Seite ein
   Container. Die PWA mirror-t die Typen (pwa-no-hub-internals), die Laufzeitwerte kommen vom Hub.
4. **Kontroll-Fenster `PLAYER_CONTROL_OPS`:** Die Brücke sendet nur Operationen, die sie selbst
   definieren darf UND die der Daemon gemeldet hat (PM104-4). Meldet cliamp keinen Audioausgang,
   werden play-Familien-Befehle sichtbar abgeblendet, nie blind gesendet (PM104-3).
5. **K5 mit Platzhalter, nicht mit Verschweigen:** NDJSON-Events > 4 KB gehen als gekürzter
   Platzhalter durch (`truncated`), unlesbare Zeilen als `unreadable`-Event sichtbar; der volle
   Snapshot bleibt über REST erreichbar.
6. **Streaming ist Embed, YouTube ist Brücke.** Deezer/Spotify rendern als iframe der offiziellen
   https-Seite mit dauerhaft sichtbarer „extern öffnen"-Zeile; wenn der Embed nicht durchläuft
   (Login, Cookie, Blocker — PM104-2), bleibt die Karte bedienbar, nie leer. YouTube-Paste geht
   über `cliamp open cliamp://play?url=…` — Playlist-Expandieren übernimmt cliamp. Die
   Paste-Historie liegt als JSONL im Hub-Datenordner (K7).
7. **Visualizer ist opt-in** (Standard: aus) und läuft als eigener `visstream`-SSE-Kanal pro
   Browser, damit der Hauptkanal frei bleibt (Stromgrenze).
8. **Verhaltensneutralität der Analyse:** Ohne Registry (kein Player aktiv) ist die Medien-Seite
   exakt die P10.5-Analyse; `media.spec.ts` bleibt grün. Der Standardtab bewegt die URL nicht.

## Folgen

- Die Bridge-Schnittstelle (`CliampTransport`) ist Testbarkeit: Attrappen im Test, Prozess im
  Leben; die E2E-Attrappe `e2e/support/bin/cliamp` deckt genau die genutzte Teilmenge ab.
- Neue Provider-Tabs brauchen keinen neuen Code-Zweig, nur Registry + i18n-Schlüssel.
- Team-Kollaboration an Medien (Fernsteuerung durch Agenten) baut auf demselben Kontroll-Fenster
  auf — späteres Epic, keine Änderung an diesem Vertrag.
- Die Sandbox-Ausnahme (Punkt 2) gilt nur für diesen einen externen Daemon; weitere Ausnahmen
  brauchen wieder ein ADR (AGENTS §7).
- **Die Geräteliste kommt über `device list` (Text), nicht über den `device`-Remote-Call** —
  der ist ein Setter und scheitert ohne Namen auch bei erfolgreicher Wiedergabe (BUG-0350,
  Praxis 04.12.). Die Brücke hat dafür einen `text`-Zweig im Transport.

## Ergänzung (04.12.2026, zweite Nutzerauftrag-Runde)

- **Die Analyse ist kein Tab.** Sie bleibt eine eigene Seite (`#/analyse`) mit eigenem
  Sidebar-Eintrag; der Medien-Hub führt die Register player/youtube/streaming/games
  (Punkte 3 und 8 berichtigt). `media.spec.ts` ist nur in der Navigation angepasst.
- **`cliamp open` lädt nur** — die Wiedergabe startet die Brücke explizit durchs
  Kontroll-Fenster (Punkt 6 präzisiert; Praxis 04.12.).
- **Streaming bettet nur die offiziellen Inhaltspfade** (Album/Track/Playlist via
  `mediaEmbedUrl` aus dem Nutzer-Link); die Startseite ist bei beiden Anbietern kein
  Embed (XFO/CSP). Die Registry trägt dafür nur `externalUrl`, das `embedUrl` wird
  zur Laufzeit gefüllt (Punkt 6 präzisiert).

## Nachtrag (21.12.2026): cliamp 3 spricht Protokoll 3 — die Brücke übersetzt (BUG-0437)

Am Hub-Rechner wurde cliamp von 2.4.1 auf 3.1.0 aktualisiert (pacman). Protokoll 3 ist
ein Bruch: `play` heißt `player.play`, `volume.adjust {value}` heißt `player.volume {delta}`,
der Zustand liegt in den Gruppen `player`/`track`/`queue`/`settings`, `remote call` wartet auf
das Ergebnis (kein Job-Umschlag mehr, `--wait` gibt es nicht), die Themen heißen
`state`/`player`/`queue`/`settings`/`job`, und `cliamp open 'cliamp://play?…'` spielt selbst
(`queue.add` mit `play`) und wartet auf das Laden. Die Brücke meldete darauf „running“ ohne
Fähigkeiten und ohne Zustand — sie las Antworten, die so nicht mehr kamen.

- **Der Vertrag bleibt, die Gestalt ändert sich am Transport.** `PLAYER_CONTROL_OPS`, das
  Ereignis-Schema und die Oberfläche sind unverändert; `createCliampTransport` legt den
  Mundart-Transport `mitCliampDialekt` (`features/player/application/dialekt.ts`) um den
  Prozess. Er übersetzt in beide Richtungen nach den Karten von cliamp selbst
  (`docs/upgrading-ipc-v3.md` in `bjarneo/cliamp`: Method Map, State Map, Topic Map). Ein
  Contract-Bruch wäre der teurere Weg gewesen — jeder Verbraucher des Kontroll-Fensters
  (PWA, Kiosk) hätte die zweite Sprache lernen müssen.
- **Die Version steht in der Antwort, nicht in einer Konfiguration.** Der Transport liest sie
  aus der Gestalt von `remote state` und `remote capabilities` (`snapshot` = 2, `player`/`queue`
  = 3) — ohne zusätzlichen Aufruf, und nach einem Update des Daemons gleich in der nächsten
  Antwort. Flotten-Rechner auf 2.4.1 brauchen nichts; was er nicht kennt, reicht er unverändert
  durch und scheitert am gleichen Grund wie zuvor.
- **Die Ergänzung von 04.12. („`cliamp open` lädt nur“) gilt für 2.4.1.** In 3 spielt `open`
  selbst; der explizite Start der Brücke ist dort „Fortsetzen“ und bleibt ohne Wirkung
  (`player.play` bei laufender Wiedergabe). Weil `open` in 3 auf das Laden wartet (yt-dlp
  braucht seine Sekunden), gilt für den Aufruf eine Frist von 60 s statt 10 s.
- **Fail loud bis zum Grund.** `remote call` meldet einen Fehler als `{code, message}` auf
  stderr; der Satz der Brücke heißt jetzt „cliamp-Befehl fehlgeschlagen: <op> — <code>:
  <message>“ statt „antwortet nicht“.
- **Grenzen:** `queue.list` ist in 3 seitenweise (standardmäßig 100, höchstens 500); ohne
  Vorgabe fragt der Transport die größte Seite. Ein Protokoll 4 kennt der Transport nicht —
  es reicht durch wie 2, und der Fehler bleibt sichtbar.

Beleg: echte Aufnahmen von 3.1.0 in `apps/hub/test/fixtures/cliamp-v3/`, die Tests gegen sie
(`player-dialekt.test.ts`, `player-dialekt.integration.test.ts`) und die Spec
`e2e/specs/media-hub-cliamp-3.spec.ts`.
