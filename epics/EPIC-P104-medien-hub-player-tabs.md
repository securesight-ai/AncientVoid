# EPIC-P104 — Medien-Hub: cliamp-Brücke, Tab-Registry, YouTube-Paste, Streaming-Einbettung

**Status:** abgeschlossen 26.12.2026 (Code + automatisierte Tests grün; alle Karten T104.1–T104.10 umgesetzt und in `main`; Geräteabnahme nach P000 verschoben, T000.56) — Abschlussvermerk §7: das volle `npm run gate` ist auf `main` (`e9b809289`) vorbestehend rot (177 Typecheck-Fehler im P124-Zugangsfeature, 118 `check:arch`-Verstöße), unabhängig von diesem Epic; verifiziert wurden die gezielten Tests (81) und die E2E-Specs `media-hub.spec.ts` (6 passed), `lint`, `check:epics`, `check:i18n`, `check:architektur` grün · **Phase:** P104 · **Dauer:** 2–3 Agenten-Wochen · **Abhängigkeit:** [P101](EPIC-P101-architektur-feature-schichten.md) gelandet (Feature-Schichten + Grenzregeln; Zweig `ralph/EPIC-P101` in Umsetzung) — wie [P103](EPIC-P103-rahmen-a-leitstand.md). P10.5 bleibt unverändert als Tab erhalten. P30/P31 bleiben On hold. · **Tracker:** [#798](https://github.com/securesight-ai/AncientVoid/issues/798).

**Nachtrag 20.12.2026 (Nutzerauftrag, [#1496](https://github.com/securesight-ai/AncientVoid/pull/1496)):**
Streamauswahl und Titelsuche haben jetzt eine eigene Fläche: zwei feste SomaFM-Sender und
die Suche über den YouTube-Music-Provider (`POST /api/player/source`,
`PlayerSourceSchema`). §2 („kein Pflichtfeature“, „ohne eigene UIs“) gilt dafür nicht mehr.
Der Player zeigt außerdem den laufenden Titel (`queue.list --wait`). Die Wiedergabe am
echten cliamp ist nicht automatisch belegt — Abnahme in P000 (T000.67).

Startvermerk (04.12.2026): offener PR #742 (`feat/ralph-waechter-startvertrag`) und die
 parallelen Worktrees betreffen andere Bereiche; einzige Überschneidung ist P101 selbst
 (baut `apps/pwa/src/features/*` um, including `media/`) — darum Start nach P101-Landung.

> **Real geprüft am 04.12.2026 (Machine):** `cliamp` v2.4.1 ist installiert
> (`/usr/bin/cliamp`) und bringt die gesamte needed surface selbst mit:
> `--daemon` (headless, IPC-Socket `~/.config/cliamp/cliamp.sock`), v2-IPC
> (`cliamp remote state|capabilities|call|job|cancel|events`, NDJSON),
> `visstream` (Visualizer-Bänder als NDJSON), `cliamp://`-URIs via
> `cliamp open` (Direct-URL-Play, `list=`-Playlists werden expandiert) und
> native Provider u. a. für `spotify`, `yt`/`youtube`/`ytmusic`. **Deezer ist
> kein cliamp-Provider** — der Deezer-Weg ist deshalb die Einbettung. Der
> Epic baut die Brücke also gegen ein reales, vorhandenes CLI, nicht gegen
> eine erfundene API.

## 1. Ziel

Die Sidebar-Seite „Medien“ wird der Medien-Hub: ein Tab-Container mit
registrierten Tabs. Bestehende Analyse (P10.5) bleibt eine eigene Seite mit
eigenem Sidebar-Eintrag (Nutzerauftrag 04.12. — das sind zwei Dinge, die nicht
vermischt werden sollten).
Neu: **Player** (ferngesteuerter cliamp auf dem Hub-Rechner), **YouTube**
(URL reinpasten → direkt in Queue/Playback, ohne Suche), **Streaming**
(Deezer und Spotify als eingebettete offizielle Flächen — „PWA im AncientVoid")
und **Games** als Anmeldepunkt für künftige Spiele (später auch im Team,
Nachfolge-Epics). Das Handy steuert, der Ton spielt auf dem Hub-Rechner.
Modular erweiterbar heißt: ein neuer Tab = ein Registry-Eintrag, nicht ein
neuer Seitenzweig.

## 2. Scope (In / Out)

### In
- Contracts-Modul `player` (neuer API-Stabilitätsbereich) + Core-Modul
  `packages/core/src/modules/player/` nach P101-Schichten: beaufsichtigter
  `cliamp --daemon` via spawnWorker/Worker-Pfad (ADR-0122, Audio-Ausnahme
  braucht ADR, T104.1), Steuerung über `cliamp remote call`, Live-Events über
  `cliamp remote events` (NDJSON) — K5: Delta-Events ≤ 4 KB, Vollsnapshots
  (`remote state`) via blob/REST statt Event-Payload.
- HTTP-Routen `apps/hub/src/modules/player/player.routes.ts` (state, call,
  paste-url, events-stream) im bestehenden Event-/Route-Stil.
- PWA `features/media/`: Tab-Container + Tab-Registry (Contract
  `MediaTab { kind: bridge | embed | native }`); P10.5-Analyse bleibt eine
  eigene Seite (`#/analyse`, eigener Sidebar-Eintrag; Nutzerauftrag 04.12.) —
  verhaltensneutral, `media.spec.ts` nur in der Navigation angepasst.
- Tab **Player**: Now-Playing, Transport (play/pause/next/prev/stop/seek),
  Queue, Volume/Shuffle/Repeat; Visualizer optional via `visstream`,
  standardmäßig aus (Strom).
- Tab **YouTube**: Paste-Feld für Video-/Playlist-URLs → `cliamp://play?url=…`
  an die Brücke (cliamp expandiert `list=` selbst); letzte Pastes als Liste.
  Suche ist cliamp-Voodoo (`ytmusic`-Provider) und kein Pflichtfeature.
- Tab **Streaming**: Deezer und Spotify als eingebettete offizielle Seiten
  (Wiederverwendung BrowserLayer); Spotify zusätzlich über den cliamp-Provider
  (Login außerhalb, Credentials bleiben in cliamps Config, nie in der Hub-DB).
- Tabs **Games/Späteres**: nur Registry + Platzhalterkarte — Vorbereitung Team.
- übrige cliamp-Provider (radio, qobuz, tidal, bandcamp, …) bleiben über die
  Brücke nutzbar, ohne eigene UIs.

### Out
- Eigener Audio-Pfad zum Handy (Der Ton bleibt am Hub-Rechner; kein Streaming
  zum Client, kein Raum-Audio.)
- Spiele selbst und Team-Bedienung der Tabs (folgen in nachfolgenden Epics).
- Andere Player als cliamp (kein MPD, kein eigener Daemon).

## 3. Design-Details

### 3.1 Brücke (Player-Bridge)
Der Hub startet `cliamp --daemon` als beaufsichtigten Worker und redet nur
über die v2-IPC-Fläche: Kontrolle `cliamp remote call <op> --params <json>`
(und `job`/`cancel` für lange Jobs), Live-Zustand über den NDJSON-Stream
`cliamp remote events`, Startsnaphot `remote state`. Beim Start wird
`remote capabilities` gelesen; fehlende Operationen werden abgeblendet und
protokolliert, nicht blind gesendet (cliamp ist eine externe, versionierte
Abhängigkeit). Adapter-Isolation: Die Brücke ist ein Hub-Modul, kein
Agent-Adapter; cliamp sieht nur Worker-Contract + IPC.

### 3.2 K5/K7
Delta-Events ≤ 4 KB (Playhead, Transport-State, Queue-Deltas); der vollständige
Snapshot kann bei großer Queue über die K5-Kante liegen → snapshot via
`ctx.blob()`/REST, nie als Event-Payload. Recovery (K7): Daemon weg → Restart
mit Backoff, danach Zustand aus `remote state` neu aufbauen; ein zweiter
fehlgeschlagener Restart macht den Player sichtbar „nicht verfügbar" (fail loud).

### 3.3 Tab-Registry (Modularität)
Ein Registry-Eintrag pro Tab in `@ancientvoid/contracts` (`player`-Modul):
`{ id, labelKey, kind: "bridge" | "embed" | "native", order }`. Die Seite rendert
die Tabs aus der Registry; die Sidebar führt „Medien“ (Hub) und „Analyse“
(eigene Seite, Nutzerauftrag 04.12.). So wird
„Games" später ein Registry-Eintrag, kein neuer Navigationsast — und Team-Tabs
(P83-Muster) können später andocken, ohne die Seite umzubauen.

### 3.4 Einbettung (Deezer/Spotify)
Bewusst zwei Wege, ehrlich getrennt: **cliamp-nativ** (Spotify hat einen
echten Provider — volle Steuerung, Login bleibt cliamp-Credential) und
**Embed** (offizielle Web-Fläche im BrowserLayer-iframe wie die
Omarchy-PWA-Flächen; Deezer hat keinen cliamp-Provider). Für Embeds gilt:
Login liegt im Browser-Storage und kann verloren gehen (Third-Party-Cookies,
Storage-Pflege); DRM-Voll-Player im fremd-origin-iframe sind nicht überall
möglich — der Embed-Tab zeigt darum im Fehlerfall Hinweis + „extern öffnen"-
Link statt leer zu bleiben.

### 3.5 Sicherheit & Datenschutz
Cliamp-Provider-Logins bleiben in cliamps eigener Config (nie in der Hub-DB,
keine Secrets in Config-Commits). Embeds sind ausgehender Datenverkehr des
Browser-Clients und werden in der Egress-Betrachtung sichtbar gemacht, wo
Team-Kontext gilt (AGENTS: Egress-Liste).

## 4. Aufgaben (Checkliste)

- [x] **T104.1 — ADR:** Player-Brücke: cliamp als externe Abhängigkeit,
      Worker-/Event-Contract-Erweiterung, Sandbox-Ausnahme (Audio-Server-Socket,
      `~/.config/cliamp`). (Pfad nach ADR-0122; ADR-Nummer bei Erstellung frei.)
- [x] **T104.2 — Contracts:** Modul `player` in `@ancientvoid/contracts`
      (State, Kontrolle, Events, `MediaTab`-Registry) + `check:arch`-Grenzen.
- [x] **T104.3 — Core-Modul player:** Daemon-Supervisor (Start/Restart/K7),
      IPC-Bridge (call/job/cancel), NDJSON→Hub-Events, Capability-Gate.
- [x] **T104.4 — Routen:** `apps/hub/src/modules/player/player.routes.ts`
      (state, call, paste-url, events-stream) + `hubctl`-Zugriff, wo vorgesehen.
- [x] **T104.5 — PWA-Tab-Container:** Medien-Seite umbauen; P10.5-Analyse als
      eigene Seite mit eigenem Sidebar-Eintrag (Nutzerauftrag 04.12.).
- [x] **T104.6 — Tab Player:** Now-Playing, Transport, Queue, Volume;
      Visualizer via `visstream` opt-in (canvas, standardmäßig aus).
- [x] **T104.7 — Tab YouTube:** URL-Paste → `cliamp://play?url=…`; Paste-Verlauf;
      Playlist-Expandieren durch cliamp.
- [x] **T104.8 — Tab Streaming:** Deezer + Spotify-Embeds (BrowserLayer),
      Spotify-steuerung über cliamp-Provider wenn eingeloggt; Fehlerfall
      „extern öffnen".
- [x] **T104.9 — Games-Registry + Platzhalter; i18n de/en; e2e specs;
      README-Status-Matrix und `docs/`-Erreichbarkeit (DoD-Punkt 6 des Skills).**
- [x] **T104.10 — Mini-Player im Kopf next den Icon-Buttons (Nutzerauftrag
      04.12.):** Titel, play/pause, lauter/leiser; sichtbar erst wenn ein Medium
      aktiv ist; Capability-Gate und SSE-Live-Update wie im Player-Reiter.

## 5. Acceptance Criteria

- **AC-P104-1:** Wenn der cliamp-Daemon unerwartet endet, dann muss der Hub
  ihn einmal mit Backoff neu starten und seinen Zustand aus `remote state`
  neu aufbauen; scheitert auch der zweite Versuch, muss der Player sichtbar
  „nicht verfügbar" sein, und es darf kein Ereignis still verloren gehen
  (← PM104-1). Beweis: Integrationstest `apps/hub` (Daemon-KILL).
- **AC-P104-2:** Wenn eine Embed-Seite nicht lädt oder ihren Login verloren
  hat, dann muss der Tab einen klaren Hinweis plus „extern öffnen"-Link
  zeigen statt leer zu bleiben (← PM104-2). Beweis: e2e-spec (blockierte URL).
- **AC-P104-3:** Wenn beim Abspielen kein Ausgabegerät erreichbar ist, dann
  muss der Player „kein Audioausgang" melden und der Abspielbefehl mit Fehler
  enden (← PM104-3). Beweis: Test mit leerer Geräteliste.
- **AC-P104-4:** Wenn cliamp in `remote capabilities` eine Bedienung nicht
  meldet, dann muss der Hub diese Bedienung abgeblendet zeigen und sie nie
  blind senden (← PM104-4). Beweis: Unit-Test mit vorgegaukeltem IPC.
- **AC-P104-5:** Wenn eine YouTube-URL (Einzelvideo oder `list=`) eingefügt
  und bestätigt wird, dann muss sie vollständig in der Queue stehen und
  wiedergegeben werden (← Planungsunsicherheit, kein Störfall). Beweis: e2e-spec.
- **AC-P104-6:** Solange der Player-Tab offen ist, muss eine vom Hub empfangene
  cliamp-Statusänderung innerhalb von 2 s auf dem Handy sichtbar sein, ohne
  verworfene Ereignisse. Beweis: Integrationstest + Messung (K8-Methode).
- Geräteabnahme (echtes Handy: Tab-Bedienung, Embed-Login, Ton auf dem
  Hub-Rechner) → **P000** (Eintrag nach dessen §3).

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM104-1 — Daemon-Crash-Loop:** cliamp stirbt (Codec, Gerät, OOM) und der
   Tab zeigt toten Zustand. ⇒ Supervisor-Restart mit Backoff, K7-Rebuild,
   fail-loud-Status.
2. **PM104-2 — Embed-Login weg / Cookie-Blockade:** Browser-Storage-Pflege
   oder Third-Party-Block leert Deezer/Spotify-Embeds bis zur Weißfläche.
   ⇒ Hinweis-Zustand + extern-Link, nie Leere; Akzeptanz aufs Gerät (P000).
3. **PM104-3 — Audio-Gerät belegt oder Sandbox blockiert den Sound-Server:**
   Brücke steuert einen Player ohne Ausgang. ⇒ Geräteprüfung beim Start,
   ADR-Pfad für die Sandbox-Ausnahme (T104.1), Fehler sichtbar.
4. **PM104-4 — cliamp-API-Versionssprung:** Externe ABI ändert Operationen.
   ⇒ Capability-Gate; fehlendes wird abgeblendet, Vorhandenes bleibt.
5. **Kollision mit P101-Umbau** (`features/media` wird geschichtet umgebaut):
   Planungsunsicherheit, kein Störfall — der Epic startet nach P101-Landung
   und baut direkt auf der Zielstruktur auf (wie P103).

## 7. Definition of Done

Lokale Gates grün (`lint`, `typecheck`, betroffene Tests rot-dann-grün) —
Abschluss 26.12.2026: gezielte Tests (81) und E2E-Specs `media-hub.spec.ts`
(6 passed) grün; das volle `npm run gate` ist auf `main` vorbestehend rot
(177 Typecheck-Fehler P124-Zugang, 118 `check:arch`-Verstöße), unabhängig
von diesem Epic. GitHub-Actions (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün; jede neue
UI-Funktion mit Spec in `e2e/specs/`; rotem CI allein wegen Umgebung nie als
Pass gemeldet (`docs/testing-e2e.md`).Feature erreichtbar: Sidebar-Tab-Registry,
README-Status-Matrix, `hub.config`/Register — ein Feature, das nirgends
registriert ist, ist nicht done (epic-creation Schritt 6). Kein TODO ohne
Epic-Referenz; Contracts-Änderung hat das ADR aus T104.1; K5/K7-Verletzungen
würden als Testfehler sichtbar. Menschen-/Geräteabnahme → P000. `check:epics`,
`check:arch`, `check:i18n` grün.
