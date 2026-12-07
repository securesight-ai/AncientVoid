# EPIC-P109 — Demo-Build der PWA für die Produktreise (Echoes of the Void)

**Status:** in Arbeit (Nutzerauftrag 07.12.2026: „Missionen zeigen die echte App, alle Funktionen klickbar, immer aktuell“) · **Phase:** P109 · **Dauer:** 3–4 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** P62 (Demo-Hub-Seed T62.3, Guide-Inventar) und P43 (Funktionsinventar-Gate) sind die Grundlage. Startet parallel zu P106, weil es den Hub nicht berührt (nur `apps/pwa`, `scripts/`, `e2e/`).

Schwester-Projekt: Echoes of the Void (`securesight-ai/echoes-of-the-void`, ADR 0009 dort), die spielbare Produktreise auf `ancientvoid.securesight.ai`. Sie bettet diesen Build an ihren Stationen ein.

**Startcheck 07.12.2026:** 13 offene PRs, alle P106 (Hub-Backend aus `core`). Keiner berührt `apps/pwa/src/app/main.tsx`, `features/` der PWA oder `scripts/demo-seed.ts`. Paralleler Lauf: ralph EPIC-P101 (eigener Worktree). P109 legt nichts in `shared/` an (AGENTS.md Regel 7).

## 1. Ziel

Die **echte PWA** läuft öffentlich als Demo im Browser: ohne Hub, ohne Netz, mit festen Demo-Daten. Jede Funktion aus [`docs/funktionsinventar.md`](../docs/funktionsinventar.md) ist dort über ihren dokumentierten Weg erreichbar, oder sie zeigt sichtbar „In der Demo nicht verfügbar“. Ein Gate hält das aktuell: Eine neue Funktion ohne Demo-Weg macht die CI rot.
Messlatten: K2 (Bedienbarkeit), K9 (Sicherheit: kein Weg nach draußen), K10 (läuft ohne Server).

Leitsatz: **Dieselbe Oberfläche, nur der Hub ist eine Attrappe im Browser.**

## 2. Scope (In / Out)

**In:**
- Eigener Einstieg `apps/pwa/demo.html` mit `src/features/demo/`. Er setzt vor dem App-Start `fetch`, `WebSocket` und `EventSource` auf einen **Demo-Hub im Browser**. `shared/api.ts` bleibt unverändert.
- **Aufnahme:** `scripts/demo-record.ts` startet den Demo-Hub-Seed (T62.3), geht mit Playwright die Inventar-Wege ab und schreibt jede lesende Antwort als Fixture (`apps/pwa/src/features/demo/recording.json`). Dabei wird auf die Allowlist geprüft, Tokens und Zeitstempel werden normalisiert.
- **Schreibende Aktionen** für die Touren (Freigabe entscheiden, Session anlegen, Nachricht senden, Notiz anlegen …): ein kleiner deterministischer Demo-Zustand. Alles andere antwortet mit `501 demo_unavailable`, und die App zeigt das sichtbar an.
- **Build:** `npm -w @ancientvoid/pwa run build:demo` → `apps/pwa/dist-demo/` plus `demo-manifest.json` (Commit, Hash je Datei, Inventar-IDs mit Demo-Status).
- **Tour-Signal:** Der Demo-Build meldet per `postMessage` an das Elternfenster nur Routenwechsel und erreichte Inventar-IDs, ohne Inhalte. Empfänger ist ausschließlich ein konfigurierter Ursprung.
- **Gate:** Das Funktionsinventar läuft zusätzlich gegen `dist-demo`. Jede `inventar`-Zeile ist dort erreichbar oder trägt den Nachweis `demo:nicht-verfügbar (Grund)`.

**Out:**
- Öffentlicher Hub, Konten, echte Sessions, Terminal-Stream, Mikrofon/STT, Push, Passkey-Registrierung, Datei-Upload. In der Demo erscheint dafür ein Hinweis.
- Änderungen an Hub-Routen oder Contracts.
- Die Einbettung in die 3D-Welt; das macht Echoes.

## 3. Design-Details

- **Abfangen statt Umbau:**
  - `features/demo/install.ts` ersetzt `globalThis.fetch` durch einen Router (Methode + Pfadmuster → Handler). Er hat Vorrang vor dem Import von `app/main.tsx`.
  - **Unbekannte Pfade:** `501` mit `{ error: "demo_unavailable" }` und `console.warn` (fail loud, Regel 6).
  - **Fremde Ursprünge:** werden hart abgewiesen. CSP des Demo-Builds: `connect-src 'none'`.
- **WebSocket:** `DemoSocket` spielt für `shared/session/ws.ts` einen aufgezeichneten Snapshot ab und danach die Ereignisse der schreibenden Demo-Aktionen. Terminal- und STT-Strecken melden „nicht verfügbar“.
- **Anmeldung:** Der Demo-Einstieg setzt einen festen Demo-Token im Speicher, nie in `localStorage`. Die Auth-Routen antworten mit „gekoppelt“. Kein Service Worker im Demo-Build.
- **Daten:** ausschließlich aus dem Demo-Seed (Allowlist in `scripts/demo-seed.ts`). Der Test der Aufnahme prüft jede Zeichenkette gegen die Allowlist, wie `demo-seed.test.mjs`.
- **Kennzeichnung:** Ein fester Streifen „Demo · Simulation, nichts wird ausgeführt“ mit Version und Quellcode-Link (AGPL-3.0).
- **Größe:** Der Demo-Build darf so groß sein wie die normale PWA. Echoes lädt ihn erst beim ersten Öffnen.

## 4. Aufgaben

- [x] **T109.1** Epic, Startcheck, Abstimmung mit Echoes ADR 0009 (dieses Dokument).
- [x] **T109.2** Spike: `demo.html` + `features/demo/` mit Router, DemoSocket und Kennzeichnung; handgeschriebene Fixtures für Start, Freigaben und eine Session; `build:demo`. Unit-Tests für den Router (fremder Ursprung, unbekannter Pfad, Methode). *Stand 07.12.: Freigaben kommen aus dem Demo-Zustand (`domain/state.ts`), weil der Seed `/api/approvals` mit 501 beantwortet.*
- [x] **T109.3** Aufnahme-Skript `demo-record.ts` gegen den Demo-Hub-Seed; Test gegen die Allowlist. *Stand 07.12.: 76 Antworten, 4 Session-Strecken; Normalisierung und Leck-Prüfung in `domain/recording.ts` mit Tests. Die Inventar-Wege jenseits der Guide-Seiten folgen mit T109.5.*
- [ ] **T109.4** Schreibende Demo-Aktionen für die Touren (Freigabe, neue Session, Nachricht, Notiz) mit Ereignissen über DemoSocket.
- [ ] **T109.5** Inventar-Gate gegen `dist-demo` (Spec-Variante, Nachweisspalte `demo:` im Inventar).
- [x] **T109.6** Tour-Signal (`postMessage` mit Ursprungs-Allowlist) und `demo-manifest.json`. *Stand 07.12.: Protokoll v1 in `domain/tour.ts`. Nach außen gehen `ready`, `route` (normalisiert, IDs → `:id`) und `event` (`approval.decided`). Hinein kommt nur `navigate` auf eine schlichte Route. Erlaubt ist der eigene Ursprung plus `VITE_DEMO_PARENT_ORIGINS`. `dist-demo/demo-manifest.json` enthält Commit und SHA-256 je Datei. Belegt durch `demo-build.spec.ts`: Elternseite gleichen Ursprungs, fremde Elternseite.*
- [ ] **T109.7** CI: `build:demo` + Demo-Inventar im `nightly`; Artefakt für Echoes.

## 5. Acceptance Criteria

- **AC-P109-1:** Wenn der Demo-Build eine Anfrage an einen fremden Ursprung oder einen unbekannten Pfad stellt, dann muss der Demo-Hub sie ohne Netzzugriff mit `501 demo_unavailable` beantworten und eine Warnung ausgeben (← PM109-1). Beweis: Unit-Test Router + Playwright mit `page.route('**', abort)` ohne Treffer.
- **AC-P109-2:** Wenn die Aufnahme eine Zeichenkette außerhalb der Demo-Allowlist enthält, dann muss `demo-record` ohne Schreiben der Fixture abbrechen (← PM109-2). Beweis: Test mit präpariertem Seed.
- **AC-P109-3:** Wenn eine `inventar`-Zeile im Demo-Build nicht erreichbar ist und keinen `demo:nicht-verfügbar`-Nachweis trägt, dann muss das Demo-Inventar-Gate rot werden (← PM109-3). Beweis: Spec-Lauf mit absichtlich entfernter Fixture.
- **AC-P109-4:** Wenn der Demo-Build in einem Rahmen eines nicht erlaubten Ursprungs läuft, dann darf er kein Tour-Signal senden (← PM109-4). Beweis: Unit-Test.
- **AC-P109-5:** Das Demo-Bündel muss ohne Service Worker, ohne `localStorage`-Token und mit dem Streifen „Demo · Simulation“ auf jeder Seite ausgeliefert werden. Beweis: Spec.

## 5a. Stand und Abweichungen (07.12.2026)

- **Token:** Der Demo-Token „demo“ lebt nur im Speicher (`Storage.prototype` lenkt den Schlüssel `ancientvoid.token` um, `localStorage` bleibt leer). AC-P109-5 gilt damit wie geschrieben.
- **CSP:** `connect-src 'self'` statt `'none'`. Die App lädt eigene statische Dateien (`version.json`, Worklet) per `fetch`. Jede `/api`-Anfrage beantwortet der Demo-Hub, bevor sie das Netz erreicht. Fremde Ursprünge blockt die CSP und zusätzlich der Router.
- **Unterpfad:** Das Bündel nutzt relative Pfade (`base: "./"`) und läuft so unter `/play/app/ancientvoid/`. Absolute Bildpfade in `Nyx.tsx`/`main.tsx` stehen auf `import.meta.env.BASE_URL`; im normalen Build ändert sich nichts.
- **Beleg (Browserlauf, Chromium, gebautes `dist-demo` unter Unterpfad):** Start, Status, Freigaben und Session geöffnet; eine Freigabe über „Allow“ entschieden („approved“, Zähler 2 → 1). Am Server kam keine `/api`-Anfrage an, es gab keinen fremden Ursprung, keinen Service Worker und kein Token im `localStorage`. Einzige Warnung: der Medien-`EventSource` ist nicht verfügbar (gewollt).
- **Zähler:** Statusleiste und Nyx-Zeichen lesen `approvals("pending")` im 3-s-Takt, also den Demo-Zustand. Nach einer Entscheidung zeigen sie den neuen Stand (Spec am PC).

## 6. Premortem

1. **PM109-1 Leck nach draußen:** Ein Codepfad umgeht `fetch` (z. B. `img src` auf `/api/...`, `sendBeacon`) und erreicht einen echten Hub oder fremden Host. ⇒ CSP `connect-src 'none'`, `img-src 'self' data: blob:`, Abfangen auch von `sendBeacon`, Playwright-Lauf mit blockiertem Netz.
2. **PM109-2 Echte Daten in der Fixture:** Eine Aufnahme schreibt Hostnamen, Pfade oder Tokens des Aufnehmenden mit. ⇒ Nur der Demo-Hub-Seed als Quelle, Allowlist-Prüfung jeder Zeichenkette, Abbruch statt Teilergebnis.
3. **PM109-3 Drift:** Eine neue Funktion landet in der PWA ohne Demo-Weg; die Produktreise zeigt veraltete Oberfläche. ⇒ Inventar-Gate gegen `dist-demo` im Nightly, Nachweisspalte `demo:` je Zeile.
4. **PM109-4 Missbrauch des Tour-Signals:** Eine fremde Seite bettet die Demo ein und liest mit. ⇒ Signal nur an konfigurierte Ursprünge, Inhalt nur IDs; `frame-ancestors` auf die Echoes-Domain.
5. **PM109-5 Konflikt mit P101/P106:** Der Umbau verschiebt Dateien, die der Demo-Einstieg importiert. ⇒ Planungsunsicherheit, kein Störfall: Der Demo-Einstieg importiert nur `app/main.tsx` und ruft keine Interna; die Fixtures hängen an HTTP-Pfaden, nicht an Modulen.

## 7. Definition of Done

T109.1–T109.7 abgehakt. AC-P109-1 bis -5 mit Beweis. `lint`, `typecheck`, gezielte Tests und das Demo-Inventar grün. Der Demo-Build ist in Echoes unter `/play/app/ancientvoid/` eingebunden und dort per Browserlauf belegt. Die Menschen-Sichtung der Demo auf dem Handy geht nach P000.
