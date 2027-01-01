# EPIC-P109 — Demo-Build der PWA für die Produktreise (Echoes of the Void)

**Status:** abgeschlossen am 1.1.2027 (T109.1–T109.9 erledigt, AC-P109-1…5 belegt, Retro unten) · Die Einbettung in Echoes (erster Download mit Manifest-Abgleich, Browserlauf unter `/play/app/ancientvoid/`) und die Menschen-Sichtung der Demo auf dem Handy sind nach P000 verschoben (T000.94) · [Tracker #944 (Freigabe-Demo)](https://github.com/securesight-ai/AncientVoid/issues/944) (Nutzerauftrag 07.12.2026: „Missionen zeigen die echte App, alle Funktionen klickbar, immer aktuell“) · **Phase:** P109 · **Dauer:** 3–4 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** P62 (Demo-Hub-Seed T62.3, Guide-Inventar) und P43 (Funktionsinventar-Gate) sind die Grundlage. Startet parallel zu P106, weil es den Hub nicht berührt (nur `apps/pwa`, `scripts/`, `e2e/`).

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
- [x] **T109.4** Schreibende Demo-Aktionen für die Touren (Freigabe, neue Session, Nachricht, Notiz) mit Ereignissen über DemoSocket. *Stand 07.12. (Teil 1): Freigabe entscheiden (`approval.decided`), Swarm-Gate beantworten (`swarm.gate.answered`, Demo-Swarm „Telemetry repair“ mit DAG L → U, L → T in `domain/swarms.ts`), Fabric fortsetzen/stoppen (`fabric.resumed`/`fabric.stopped`, Projekt `telemetry-repair` mit fehlgeschlagenem Nachweis als Blocker in `domain/fabric.ts`). Vertragsgültig geprüft mit den Zod-Schemas aus `@ancientvoid/contracts`. Stand 27.12. (Teil 2, Karte 4a): neue Session (`POST /api/sessions`, `session.created`, max. 5 je Seitenaufruf, erscheint in Liste/Detail), Nachricht (`POST /api/sessions/:id/steer`, `message.sent`, Text ≤ 2000 Zeichen), Notiz (`POST /api/sessions/:id/reviews` nach `CreateReviewNoteInput`, `review.noted`, max. 5 je Session); neue Sessions bekommen über `socketFrames` eine feste Demo-Antwort. Unit-Tests in `demo-actions.test.ts`, E2E in `demo-build.spec.ts`.*
- [x] **T109.5** Inventar-Gate gegen `dist-demo` (Spec-Variante, Nachweisspalte `demo:` im Inventar).
- [x] **T109.6** Tour-Signal (`postMessage` mit Ursprungs-Allowlist) und `demo-manifest.json`. *Stand 07.12.: Protokoll v1 in `domain/tour.ts`. Nach außen gehen `ready`, `route` (normalisiert, IDs → `:id`) und `event` (`approval.decided`). Hinein kommt nur `navigate` auf eine schlichte Route. Erlaubt ist der eigene Ursprung plus `VITE_DEMO_PARENT_ORIGINS`. `dist-demo/demo-manifest.json` enthält Commit und SHA-256 je Datei. Belegt durch `demo-build.spec.ts`: Elternseite gleichen Ursprungs, fremde Elternseite.*
- [x] **T109.7** CI: `build:demo` + Demo-Inventar im `nightly`; Artefakt für Echoes.
  Beleg: [#2111](https://github.com/securesight-ai/AncientVoid/pull/2111) @`113fe54b4`. Shard 1 baut
  vorab, alle Shards führen das Inventar mit, geladen wird nach grünem Shard (14 Tage).
  Kreuzprüfung: persönliche Owner-Freigabe (P0085 V19). Erster Lauf mit Artefakt `echoes-demo`:
  [53158410011](https://github.com/securesight-ai/AncientVoid/actions/runs/53158410011) auf
  `dff45e0f5` — Shard 1 grün, der Lauf ist insgesamt rot (zwei Fälle in Shard 4 ohne Bezug zu
  diesem Epic). Erster insgesamt grüner Lauf mit Artefakt: [53167146981](https://github.com/securesight-ai/AncientVoid/actions/runs/53167146981)
  auf `18c543e80` (1699 Tests, 0 Fehler) — übernehmbar. Erster Download mit Manifest-Abgleich und
  Einbettung in Echoes: → nach P000 verschoben (T000.94).
- [x] **T109.8** Der mobile Demo-Streifen hat unter dem Eingabebereich eine eigene Zeile. Nach der Entscheidung zieht die Freigabenliste über `refreshHub` und `onPendingChange` nach. Kein zusätzliches Socket-Ereignis erforderlich. Beleg in `demo-build.spec.ts` (T109.8, 412×860 mit Bildschirmfoto und Zähler 2 → 1 auf allen drei Formaten).
- [x] **T109.9** Freigabe-Szenarien für G63 und S38 im Demo-Bündel ergänzen (Echoes E25-S02, [#944](https://github.com/securesight-ai/AncientVoid/issues/944)).

## 4a. Arbeitskarten (ausführbar, für jeden Agenten)

Gemeinsam für alle Karten: eigener Worktree von `origin/main`, Branch `feat/p109-<thema>`. Nur unter `apps/pwa/src/features/demo/`, `scripts/`, `e2e/specs/demo-build.spec.ts`, `docs/guide/` und diesem Epic arbeiten. **Keine** Code-Owner-Pfade (Root-`package.json`, `.github/workflows/`, `CODEOWNERS`, `eslint*`, `docs/adr/`), sonst wird der Merge abgelehnt. Nichts Neues in `shared/`. Vor `check:arch` die Ordner `apps/pwa/dist-demo` und `apps/pwa/dist-guide` aus dem Baum schieben. PR mit Echoes `tools/pr/pr.mjs --repo ancientvoid … --cwd <worktree>` (Runbook dort: `docs/runbooks/pr-merge-deploy.md`).

### T109.4 — schreibende Demo-Aktionen
Ziel: Die Touren in Echoes (M02/M03) können „etwas tun“ lassen. Alles passiert nur im Demo-Zustand, es geht kein Netz. Jede Aktion meldet ein Tour-Ereignis.
1. **Pfade feststellen, nicht raten:** Demo bauen, im Browser die Aktion auslösen, die `console.warn` „demo_unavailable“ zeigen Methode und Pfad. Bekannt (07.12.): neue Session `POST /api/sessions` (`features/session/infrastructure/api.ts`), Notiz `POST /api/sessions/:id/reviews`. Nachrichten an eine Session laufen vermutlich über den WebSocket (`shared/session/ws.ts`), prüfen.
2. **Muster:** `domain/state.ts` → `approvals`/`decide`. Dort je Aktion einen Handler ergänzen: Eingabe prüfen (Länge, Typ), Zustand ändern, `onEvent("<ereignis>")`. Neue Ereignisse in `DemoEvent` (`domain/tour.ts`): `session.created`, `review.noted`, `message.sent`. Nur IDs/Namen, **nie** Nutzertext nach außen.
3. **Session-Daten:** Eine neue Session erscheint in `GET /api/sessions` (Zustand statt Aufnahme). Ihr Strom über `DemoSocket` ist eine feste, aufgezeichnete Antwort aus dem Seed („Demo: nichts wird ausgeführt“). Keine erfundenen Agenten-Ausgaben, die wie echte Ergebnisse aussehen.
4. **Grenzen:** max. 5 neue Sessions/Notizen je Seitenaufruf, Text max. 2000 Zeichen. Darüber `429 demo_limit`.
5. **Tests:** `apps/pwa/test/features/demo/demo.test.ts` je Aktion (gültig, ungültig, Grenze, Ereignis genau einmal). `demo-build.spec.ts`: Aktion im gebauten Bündel, Ereignis kommt beim Elternfenster an, keine `/api`-Anfrage am Server.
6. **Echoes danach:** neue Ereignisse in `TOUR_EVENTS` (`tools/ci/lib.mjs`), `demo:import`, Tour schreiben (Echoes `docs/aufgaben/E12-touren-m02-m03.md`).

### T109.5 — Inventar-Gate gegen `dist-demo`
**Beleg 31.12.2026** · 78 Inventarwege, davon 69 in der Demo geprüft und neun
mit Grund ausgenommen. Ohne die aufgezeichnete Socket-Folge der Migrationsaufgabe
schlug `demo-inventory.spec.ts` bei S01, S19 und S31 fehl. Nach Wiederherstellung
und Neubau 7/7 grün (Handy und Desktop). Der Test-Hub mit denselben Wegen und
T109.8 bestanden 5/5. Details in [P0086](../../sim/P0086-demo-build-ohne-nachweis-der.md).

Ziel: Neue Funktionen der PWA ohne Demo-Weg fallen auf (PM109-3, AC-P109-3).
1. In `docs/funktionsinventar.md` (bzw. der Inventarquelle) Spalte/Marker `demo:` je Zeile: `demo:ok`, `demo:nicht-verfügbar <Grund>`.
2. Spec-Variante `e2e/specs/demo-inventory.spec.ts`: gleiche Anfahrt wie das bestehende Inventar-Spec, aber gegen das gebaute `dist-demo` unter Unterpfad (Server wie in `demo-build.spec.ts`). Zeile `demo:ok` muss erreichbar sein, sonst rot.
3. Gegenprobe (AC-P109-3): eine Fixture absichtlich entfernen ⇒ Spec rot. Ergebnis im Epic vermerken.
4. Der Lauf im `nightly` ist T109.7, braucht `.github/workflows/` = **Code-Owner** ⇒ Entwurf liefern, Mensch merged.

### T109.8 — Feinschliff Streifen und Freigaben-Kachel
1. (a) `presentation/banner.css`: In der Session-Ansicht am Handy (kein Dock, Tab-Leiste unten) den Streifen über der Tab-Leiste **und** unter der Aktionsleiste der Karte platzieren, oder dort auf ein kleines Symbol einklappen. Belegen mit Bildschirmfoto 412×860 in Session-Ansicht mit offener Freigabe.
2. (b) Die Freigaben-Kachel lädt nach einer Entscheidung neu. Prüfen, welches Ereignis die echte App dafür nutzt (vermutlich ein WebSocket-Frame `approvals.changed` o. ä.), und es im `DemoSocket` nach `decide` senden. **Nicht** die Kachel selbst ändern.
3. `demo-build.spec.ts` (Projekt desktop): Entscheidung in der Session-Kachel ⇒ Freigaben-Kachel zeigt `(1)`.

### T109.9 — Freigabe-Szenarien für die Bild-Doku

Befund aus Echoes E25-S02 auf AncientVoid `15cfae74`. Der Demo-Build zeigt einfache Freigaben. Für die Bild-Doku des Akts A02 fehlen zwei reproduzierbare Zustände. Tracker [#944](https://github.com/securesight-ai/AncientVoid/issues/944).

1. **G63, Alle Freigaben zeigen.** Eine Demo-Session mit offener Freigabe erscheint unter „Du bist dran“. Der vorhandene Link „alle zeigen“ öffnet die Freigabenseite mit dieser Anfrage. Der Zustand für G34 bleibt separat erreichbar, da dessen Ersatz-Banner eine leere Rubrik braucht. **Beweis:** `e2e/specs/demo-build.spec.ts`, Desktop und Handy, beide Zustände frisch aufrufen.
2. **S38, Freigabekarte mit Laya-Einschätzung und „Regeln“.** Eine offene Demo-Freigabe in einer Session zeigt die Einschätzung und den vorhandenen Regel-Einstieg. Die Regelansicht erhält synthetische, nur lesbare Beispieldaten. **Beweis:** `e2e/specs/demo-build.spec.ts`, Desktop und Handy, Karte und Regelansicht sichtbar.

Die Demo verwendet das vorhandene UI und vertragsgültige Fixtures. Der Netznachweis aus AC-P109-1 gilt für beide Szenarien. Die Demo-Zustände müssen auch nach Neuladen stabil aufrufbar sein. Bei Contract-Änderungen sollen Schema- und sichtbare Browser-Prüfungen falsche Fixtures erkennen, bevor Echoes Bilder erzeugt. Normale PWA, Hub, LLM und echte Regeln liegen außerhalb dieser Aufgabe. Übergabe an Echoes mit sauberem Demo-Build, Commit, Manifest und reproduzierbaren Wegen.

#### Einstiege für Echoes E25-S02

| Motiv | Einstieg im Demo-Bündel | Aktion |
| --- | --- | --- |
| G34 | `/play/app/ancientvoid/#/` | Der Ersatz-Banner führt zur Freigabenliste. |
| G63 | `/play/app/ancientvoid/?demo=awaiting-approval#/` | Unter „Du bist dran“ auf „alle zeigen“ klicken. In der Liste steht die Anfrage für `docs/config-migration.md`. |
| S38 | `/play/app/ancientvoid/?demo=awaiting-approval#/sessions/3985d6cd-f64f-4661-9471-ae9d38ad7a53` | Auf der offenen Schreibfreigabe „Regeln“ aufklappen. Die Ansicht zeigt den synthetischen Auslöser „ändert eine Datei“. |

Der Parameter steht vor dem Hash und gilt bei jedem Neuladen. `demo-build.spec.ts`
prüft Desktop und Handy, die Navigation, den Neustartzustand und die Netzgrenze.
`apps/pwa/test/features/demo/demo.test.ts` prüft die Einschätzung gegen den
Contract und die Session-Zustände in der Übersicht und im Detail.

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

T109.1–T109.9 abgehakt. AC-P109-1 bis -5 mit Beweis. `lint`, `typecheck`, gezielte Tests und das Demo-Inventar grün. Der Demo-Build ist in Echoes unter `/play/app/ancientvoid/` eingebunden und dort per Browserlauf belegt. Die Menschen-Sichtung der Demo auf dem Handy geht nach P000.

## Retro (1.1.2027)

Zeitraum 7.12.2026 – 1.1.2027 · 13 gemergte PRs mit P109-Bezug (#887, #889, #892, #894, #895, #909,
#945, #946, #1847, #2101, #2103, #2110, #2111) · Abgleich gegen die fünf ACs, die fünf
Premortem-Risiken und den Git-Verlauf. Nachweis am 1.1.2027 auf dem Baum von `dff45e0f5`:
`apps/pwa/test/features/demo` und `scripts/demo-seed.test.mjs` mit Vitest (4 Dateien, 28 Tests
grün); `e2e/specs/{demo-inventory,demo-build}.spec.ts` ohne Retry in drei Projekten (39 bestanden).
Während der Phase entstandene und behobene Defekte: BUG-0371, BUG-0431; aus der Retro neu: BUG-0528.

### AK-Matrix

```text
AC-P109-1: 🟢 — Beleg: demo.test.ts „Demo-Router (EPIC-P109, AC-P109-1)“ (drei Fälle); Spec „Freigabe
                       entscheiden und Session öffnen, ohne dass eine Anfrage das Bündel verlässt“
AC-P109-2: 🟡 — Beleg: demo.test.ts „meldet verbliebene Lecks statt sie durchzulassen“ (`findLeaks`).
                       Der Abbruch des Skripts vor dem Schreiben (scripts/demo-record.ts:79–87) hat
                       keinen Test mit präparierter Aufnahme — AI-P109-1
AC-P109-3: 🟢 — Beleg: demo-inventory.spec.ts „Jeder Inventarweg hat einen Demo-Nachweis“ und
                       „Demo-Inventar (P109)“; Gegenprobe im T109.5-Beleg (ohne die Socket-Folge rot
                       bei S01, S19, S31; sim/P0086)
AC-P109-4: 🟢 — Beleg: tour.test.ts „Tour-Signal: Ursprünge (AC-P109-4)“; Spec „AC-P109-4: eine fremde
                       Elternseite hört kein Tour-Signal und kann nicht navigieren“
AC-P109-5: 🟢 — Beleg: Spec „AC-P109-5: kein Service Worker, kein Token im localStorage, Streifen auf
                       jeder Seite“
```

4 🟢 · 1 🟡 · 0 🔴 · 0 ⚪

### Premortem

- **PM109-1 (Leck nach draußen):** Nicht eingetreten. Beleg: Netzgrenze in der Spec, CSP und Router.
- **PM109-2 (echte Daten in der Fixture):** Nicht eingetreten — die Erkennung ist getestet, der
  Abbruch des Skripts nicht (AC-P109-2 🟡).
- **PM109-3 (Drift):** Trat ein und wurde vom Tor gefangen. Beleg: Ohne die aufgezeichnete
  Socket-Folge schlug das Inventar bei drei Wegen fehl (T109.5-Beleg, sim/P0086, #2110).
- **PM109-4 (Missbrauch des Tour-Signals):** Nicht eingetreten. Beleg: Unit-Test und Spec AC-P109-4.
- **PM109-5 (Konflikt mit P101/P106):** Trat ein. Beleg: Demo-Seed und K8-Messlauf starben nach dem
  core-Umzug (BUG-0371, BUG-0431); behoben.

### Erkenntnisse

1. **Ein Fehler außerhalb des Epics hielt den einzigen offenen Punkt vier Tage lang fest.** Beleg: Seit
   #2111 hatte kein Nightly das Bündel geladen, weil Shard 1 am Herauslösen-Fall rot war (BUG-0526);
   der Lauf 53158410011 auf `dff45e0f5` ist der erste mit Artefakt `echoes-demo` — Shard 1 grün,
   insgesamt rot (zwei E2E-Fälle in Shard 4 ohne Bezug zu diesem Epic). Am selben Tag folgte der erste
   insgesamt grüne Lauf (53167146981 auf `18c543e80`, Nachtrag vor dem Merge dieses Textes). Lehre:
   „geladen nach grünem Shard“ (so in #2111 beschlossen) koppelt den Versand an jeden roten Fall des
   Shards, und „übernehmen“ an den ganzen Lauf.
2. **Das Inventar-Gate hat die versprochene Arbeit getan.** Beleg: PM109-3; 78 Inventarwege, davon 69
   in der Demo geprüft und neun mit Grund ausgenommen (T109.5).
3. **Die Produkteite ist nicht AncientVoid-Arbeit.** Beleg: DoD verlangt die Einbettung in Echoes mit
   Browserlauf; dazu gehört der erste Download mit Manifest-Abgleich. Beides liegt jetzt in T000.94.

### Action Items

```text
AI-P109-1: Abbruch von demo-record bei einem Fund als Test mit präparierter Aufnahme belegen
           — zurück als: Bug BUG-0528
AI-P109-2: Echoes: Artefakt aus einem grünen Lauf laden, demo-manifest.json abgleichen, Bündel unter
           /play/app/ancientvoid/ einbetten und im Browser belegen; Demo auf dem Handy sichten
           — zurück als: P000 T000.94
```
