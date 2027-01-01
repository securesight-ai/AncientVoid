# EPIC-P131 — Inferenz-Seite: alle lokalen Modelle erkennen, Echtzeitwerte je Modell

**Status:** abgeschlossen am 1.1.2027 (Code, automatisierte Tests und Nachweis am Evo grün: T131.1–T131.9 erledigt, T131.10 nach P000 verschoben). Go der Entwicklerin erteilt (29.12.2026, „für alles“): alle zehn Karten freigegeben. Was am Live-Hub aussteht, ist ein Schritt des Menschen: der `pool`-Eintrag in der Live-Konfiguration samt Hub-Neustart — am 1.1. erfragt, nicht entschieden (P000 T000.92). Nutzerauftrag am selben Tag: „Unsere Inferenz-Seite muss auch · **Tracker:** [#2020](https://github.com/securesight-ai/AncientVoid/issues/2020)
andere Modelle außer unserem Halogen erkennen und die Realtime-Werte anzeigen können“; Nachtrag: Inferenz-
Schicht und Sonde sauber abgekapselt, „egal was wir nutzen, immer alle Infos“. · **Phase:** P131 · **Dauer:**
10 Karten, etwa sechs Arbeitstage zuzüglich Messzeit am Evo · **Tracker:** [#2020](https://github.com/securesight-ai/AncientVoid/issues/2020).
**Abhängigkeit:** keine blockierende Vorgänger-Phase. [P129](../active/EPIC-P129-sessionstart-companions-harnesses.md)
läuft parallel und berührt weder `features/inference` noch `scripts/evo`; das Gating „P129 grün vor P131“
wird mit dem Go der Entwicklerin außer Kraft gesetzt, wie bei P117 und P118. Enger Bezug:
[P118 — Zustand der lokalen Modelle](../active/EPIC-P118-lokale-modelle-zustand.md) teilt mit diesem Epic Quelle,
Brücke und Adapter-Art (§3.9).

Startcheck für die Planung (29.12.2026) auf `main 89a6c3064`:
- Offene PRs gegen `main`: #1994 (Kontingent-Balken, PWA), #1992 (Sessionsteuerung, Hub), #1981
  (Chat-Fläche, PWA), #1984–#1986 (Dependabot). Keiner berührt `apps/hub/src/features/inference`,
  den Inferenz-Teil von `apps/pwa/src/features/statistics` oder `scripts/evo`.
- Worktrees mit Bezug: keiner (`feat/netz-*`, `docs/p102-stand-live`, `ralph_EPIC-P101` arbeiten woanders).
- P118 ist Planungsentwurf ohne umgesetzte Karte. Mit dem Go baut **P131 die gemeinsame Leitung** samt
  Zustandszeilen (§3.9); P118 setzt Karte „Lokale Modelle“ und Dock-Zeichen darauf. T131.1 prüft am Tag des
  Begins, ob P118 inzwischen gestartet ist, und hält es im Startvermerk fest.
- Weg zum Evo: `av-zugang check evo` war am 29.12.2026, 00:31 Uhr in Ordnung (`sim/P0042`); die Brücke auf
  dem Hub-Rechner steht noch auf dem 26.12.2026 (`bash scripts/evo/install.sh` holt sie auf `main`).
- Der Zugang `evo` und die Werte des Evo sind nur über den Vermittler erreichbar; dieser Plan hat nichts
  davon angefasst. Die Sonde in T131.3 ist der erste echte Abruf.
- Session-Worktrees haben kein `node_modules` (`CONTRIBUTING.md:44`): vor dem ersten Commit `npm ci`
  darin, sonst leiht der Hook die Pakete des nachhängenden Haupt-Checkouts (`sim/P0065`).

Startvermerk T131.1 (29.12.2026) auf `main 94ece09fa`:
- Offene PRs gegen `main`: #2019 (P128 abgenommen, Bericht P118/P122 — Doku; berührt die Akte P118, nicht
  deren Code). Kein PR berührt `features/inference`, den Inferenz-Teil von `features/statistics` oder `scripts/evo`.
- Sessions: Die Sessionliste ist mit dem Token dieser Session nicht lesbar (`hubctl sessions` → 403, ADR-0164).
  Geprüft über die Worktrees: keiner auf `features/inference` oder `scripts/evo` (`fix/hub-start-haengt`,
  `fix/sessions-eintrag`, `docs-stoerfall-review` arbeiten woanders).
- P118: unverändert Planungsentwurf ohne umgesetzte Karte. Reihenfolge aus §3.9 bestätigt — P131 baut die Leitung.
- Reihenfolge der Karten: T131.1 → T131.2 → T131.3 (Grenze und Sonde am Hub, mit Fixtures), dann
  T131.4 → T131.8. Ein Branch und ein PR je Karte.
- ADR-0184 (vorgeschlagen; Annahme beim Menschen), Tracker #2020, Akten `sim/P0058` (Grenze) und `sim/P0059`
  (Evo-Sonde) mit Erwartung vor dem Test.

Sonde am Evo, T131.3 (29.12.2026, 12:29–12:30 UTC, `av-zugang check evo` OK; nur GETs, nichts geladen,
nichts angehalten):
- Geladen: Muse auf 18344 (seit 8 min), Qwen4 auf 18343 (seit 7 min); Halogen aus. Beide Anschlüsse gleich.
- `/metrics` 200 — Prometheus `loom_serve_*`, 35 777 Bytes, 341 Zeilen, 36 Familien: `model_active_requests`,
  `model_phase`, `model_oldest_active_age_seconds`, `model_queued_requests`, `model_admission_open`;
  `model_requests_total`, `model_completed_total`, `model_rejected_total`, `model_cancelled_total`,
  `model_failed_total`; `model_input_tokens_total`, `model_output_tokens_total`, `model_batches_total`;
  Histogramme `model_request_duration_seconds`, `model_first_output_seconds` (20 Buckets 1 ms … 1000 s);
  `model_observation{field="pool_resident|pool_capacity|session_capacity|…"}`; `server_counters_available 1`.
- `/health` 200 `{"status":"ok"}`; `/cache` 404 (`loom_route_error`); `/v1/models` und `/v1/status` 200 mit
  `data[0].id` = `servedId` (`architecture.input_modalities`, Qwen4: text und image).
- `usage_strom` nicht gefragt — braucht eine Anfrage an die Engine; fällt in T131.5 an `prove()`.
- Folgen: §3.5 (Stufe 1 und 2 für Loom), §3.6 (Einheit aus dem Zähler), T131.5 (Metrik-Leser), T131.7
  (`domain/loom.ts`), AC-P131-21, PM131-1; ADR-0184 Anlass nachgetragen. Akte: `sim/P0059`.

## 1. Ziel

Ich öffne **Statistik → Inferenz** und sehe jedes Modell des Evo — Halogen und die fünf Modelle des Pools
— als eigene Quelle. Für das Modell, das gerade antwortet, sehe ich Tempo, Zeit bis zum ersten Stück,
belegten Grafikspeicher und Dauer **während** die Antwort läuft, nicht erst danach. Für jedes Pool-Modell
sehe ich zudem die letzten Antworten und deren Verteilung, weil der Pool jede Antwort selbst weiterleitet.

Und egal welche Engine künftig dazukommt — vLLM, Ollama, ein zweiter Pool, ein llama.cpp auf einem anderen
Rechner —: **ein Adapter und ein Konfigurationseintrag** genügen, und die Seite zeigt alles, was diese
Engine hergibt, und sagt bei jedem fehlenden Wert, warum er fehlt. Vertrag, Tracker und Seite bleiben
unberührt.

Erfolg im [PRD §9](../2026-09-12-PRD-Unified-AI-Agent-Command-Center.md) misst sich an flüssigem Verlauf
(K2), kleinen Antworten (K5), Rekonstruktion nach Neustart (K7), sichtbarem Grund statt stillem Versagen
(K9) und Anzeige ohne Netz (K10).

## 2. Scope (In / Out)

| In | Out |
|---|---|
| **Grenze für alle Engines:** Adapter-Registry im Hub, offener `kind`, Seite rendert aus `features`, Wächter dagegen, dass ein Zweig auf die Art zurückkommt | Konkrete weitere Engines anbinden (vLLM, Ollama) — die Grenze macht sie möglich, dieses Epic baut sie nur für die vier bekannten Arten |
| **Sonde mit festem Fragekatalog und einer Bewertung**, als Baustein und als `hubctl`-Befehl | Die P59-Seite „KI-Server-Metriken“ (`aimetrics`, Halogen-Log) — gleiche Kopplung, eigener Auftrag (§3.2) |
| Chips je Modell des Evo, auch wenn es nicht geladen ist | Start und Stopp eines Modells aus der App (die Wahl lädt, T7.5) |
| Echtzeitwerte während einer Antwort: Tempo, Zeit seit dem ersten Stück, Speicher, laufende Antworten | Gerätewerte des Evo (Auslastung, Strom, Temperatur) — kommen weiter von P81 |
| Letzte 12 Antworten je Pool-Modell mit Zeit bis zum ersten Stück, Dauer, Ende | Qualitäts- oder Benchmarkmessung ([Masterplan](../../docs/messlauf/2026-12-19-halobench-evo.md)) |
| Verteilungen (Perzentile) für Pool-Modelle aus der eigenen Historie | Die Frage-Karte (`ModellFrage.tsx`) an Pool-Modelle — eigener Auftrag |
| Eine Leitung: Pool → Brücke → Hub, Zustand **und** Werte in einem Abruf | |
| Die Seite sagt, welche Zahl eine Messung ist und welche eine Zählung | |

## 3. Design-Details

### 3.1 Stand heute (`main 89a6c3064`)

| Wo | Was | Beleg |
|---|---|---|
| Vertrag | Drei Engine-Arten, geschlossen: `strata`, `halogen`, `llamacpp` — jede weitere ist eine Vertragsänderung | `packages/contracts/src/inference/tempo.ts:14` |
| Hub-Konfiguration | `kind` auf dieselben drei festgelegt | `apps/hub/src/features/inference/infrastructure/config.ts:31` |
| Tracker | Verzweigt inline auf die Art: Accept-Kopf, Strata-Pfad, `/health` und `/cache` nur für Halogen | `application/tracker.ts:99, 114, 128–130` |
| Adapter | `promReading(kind)` verzweigt auf Halogen; Fähigkeiten sind fest eingetragen, nicht gemessen | `domain/prom-engines.ts:58, 76, 192, 187` |
| Tracker | Quellen entstehen einmal aus der Konfiguration und ändern sich nicht mehr | `application/tracker.ts:82–93` |
| Seite | **verzweigt nirgends auf die Art** — sie rendert aus `features` und den `null`-Blöcken | `apps/pwa/src/features/statistics/` (kein `kind`-Zweig) |
| Pool | Startet `loom-serve` ohne Metrik-Flag; fragt nur `/v1/status` nach der Registrierung; kennt je Modell `busy`, `used` (GiB), `url` | `scripts/evo/server.mjs:146–152`, `:228–237`, `:260` |
| Pool | **Sonde am 29.12.2026:** `loom-serve` meldet `/metrics` (Prometheus `loom_serve_*`, 36 Familien: Token-Zähler, Live-Zustand, Dauer- und TTFT-Histogramme, KV-Pool) und `/health` (`{"status":"ok"}`); `/cache` fehlt — im Repo nirgends ausgelesen | Startvermerk T131.3, `sim/P0059` |
| Pool | Sitzt im Stromweg jeder Antwort: `relay()` sieht Anfang, jedes Stück und das Ende | `scripts/evo/server.mjs:329–414` |
| Pool | Socket kennt `holders`, `evict`, `warm` und Chat — keinen Zustands- oder Messpfad | `scripts/evo/server.mjs:416–502` |
| Brücke | Kennt `GET /v1/models`, `POST /v1/warm`, `POST /v1/chat/completions` — nichts zum Lesen | `scripts/evo/bridge.mjs:360–394` |
| Katalog | Fünf Pool-Modelle auf Loopback-Anschlüssen 18341–18346 auf dem Evo, Halogen auf 18099 | `scripts/evo/catalog.mjs:15–127` |
| Messung | `loom-serve` schreibt keine Vorlaufzeiten; die Loom-Raten im Messlauf kamen von einer äußeren Sonde | `docs/messlauf/2026-12-23-evo-modellvergleich-spezial-engines.md:73` |

Die Kopplung an die Engine liegt vollständig im Hub; die Seite ist schon abgekapselt. Die Pool-Modelle sind
vom Hub-Rechner aus nicht direkt erreichbar: Ihre Anschlüsse binden auf Loopback des Evo. Alles, was die
Seite zeigen soll, muss durch den Pool-Socket, die Brücke und den Hub.

### 3.2 Eine Grenze für alle Engines

Fünf Regeln. Sie gelten für die drei bestehenden Arten, für den Pool und für jede künftige.

1. **Nur der Adapter kennt seine Engine.** Schnittstelle in `application/` (darf HTTP), reine Auswertung in
   `domain/` wie heute:
   ```ts
   type EngineAdapter = {
     art: string;                                   // "halogen" | "llamacpp" | "strata" | "pool" | …
     lese(quelle, umgebung): Promise<EngineReading>; // Normalform aus domain/engine.ts
     aufloesen?(quelle): Quelle[];                  // Verbund: viele Modelle hinter einem Endpunkt
   };
   ```
   Accept-Kopf, Nebnpfade (`/health`, `/cache`) und die Auswertung erklärt der Adapter; der Tracker führt
   sie nur aus.
2. **Der Tracker kennt nur Adapter.** Eine Registry (`art → EngineAdapter`) ist die einzige Stelle, an der
   Namen vorkommen. `kind` in Vertrag und Konfiguration wird ein offener Name (`1–32` Zeichen, wie `id`);
   die bekannten Werte stehen in der Doku. Eine unbekannte Art ist ein **Startfehler**, der die bekannten
   nennt — nie eine stille Quelle ohne Werte.
3. **Die Seite rendert aus `features`, nie aus dem Namen.** `InferenceFeatures` bleibt bei vier Flags
   (`perRequest`, `hardware`, `history`, `totals`); was fehlt, sagen die `null`-Blöcke und die Hinweise.
   Ein Wächter hält das fest (Regel 5).
4. **Eine neue Engine ist fertig, wenn:** ein Adapter die Normalform liefert · die Sonde ihre Fähigkeiten
   belegt hat (§3.3) · ein Fixture-Test an aufgezeichneten, anonymisierten Rohdaten grün ist · ein
   Konfigurationseintrag genügt. Die Checkliste kommt in `docs/inference-token-tempo.md`.
5. **Wächter gegen den Rückfall.** Zwei Tests: (a) ein Test-Adapter unter einer neuen Art wird über die
   Registry eingetragen und der Tracker liefert Quellen und Snapshot dafür — ohne Änderung an Tracker,
   Vertrag oder Seite; (b) ein Snapshot mit unbekannter Art rendert in der Spec unverändert. Dazu eine
   `check:arch`-Regel: kein `kind ===` in `features/inference` außerhalb der Registry und kein `kind` in
   `features/statistics` außer den `aimetrics`-Quellen.

`aimetrics` (P59) hat dieselbe Kopplung (`halogen-health.ts`, `halogen-log.ts`,
`aiMetrics.servers[].halogenLog`). Es bleibt außerhalb; die Registry ist der Anschluss, wenn P59 später
dorthin wandert.

### 3.3 Sonde: ein Fragekatalog, eine Bewertung

Die Sonde ist kein einmaliger Blick am Evo, sondern ein Baustein für jede Engine.

**Fragekatalog (Vertrag).** Immer dieselben, nur lesenden Fragen an einen Endpunkt — was eine Engine
davon kann, entscheidet sie:

| Frage | Pfad | Erwartet |
|---|---|---|
| `metrics` | `GET <basis>/metrics` (`text/plain`) | Prometheus-Exposition mit bekannten Zählern |
| `health` | `GET <basis>/health` (JSON) | Modell, Kontext, Slots, Warteschlange |
| `cache` | `GET <basis>/cache` (JSON) | Treffer, Einträge, Budget |
| `models` | `GET <basis>/v1/models` (JSON) | Erreichbarkeit und Modellname |
| `usage_strom` | eine Ein-Token-Anfrage mit `stream: true` und `stream_options.include_usage` | ein Schluss mit `usage`, oder keiner |

**Eine Bewertung (Hub).** `domain/sonde.ts`: `bewerte(roh) → { features, hinweise }`. Die Rohantworten
werden nicht gespeichert, nur Status, Größe und die bewertete Form je Frage. Unbekannte oder leere
Antwort: Fähigkeit `false` und ein Hinweis mit dem Namen der Frage — geworfen wird nicht, geraten nie.

**Wer fragt.** Für direkt erreichbare Engines der Adapter beim ersten Lesen, dann alle zehn Minuten. Für
Loopback-Engines auf dem Evo der Pool, wenn ein Modell bereit wird: `prove()` sendet heute schon eine
Ein-Token-Anfrage — sie wird zum Strom mit `include_usage`, und was die Engine darauf antwortet, geht als
Rohform in `/v1/status` (größenbegrenzt). Die Bewertung bleibt im Hub: **eine Bewertung, viele Fragende**
(PM131-9). Heute fest eingetragene Fähigkeiten (`prom-engines.ts:187`) werden dadurch gemessen.

**Als Befehl.** `hubctl inferenz sonde --url <basis> [--schluessel-datei <pfad>]` druckt die Fähigkeiten
eines Endpunkts — um eine neue Engine vor dem Adapterbau einzuschätzen. Gleiche Funktion, kein zweiter Weg.

### 3.4 Stufenleiter: immer das Reichste, nie erfunden

„Egal was wir nutzen, immer alle Infos“ heißt: Der Adapter nimmt die reichste Quelle, die die Sonde
belegt, und kombiniert, wo mehrere da sind. Fehlt eine Stufe, bleibt `null` und die Seite nennt den Grund
(ADR-0023, K9). Nie 0, nie geschätzt.

| Stufe | Quelle | liefert | heute |
|---|---|---|---|
| 1 Engine-eigene Metrik | Prometheus, `/health`, `/cache` | Zähler, Raten, Cache, Hardware | Strata, Halogen, llama.cpp — soweit die Sonde es belegt |
| 2 Stromweg | ein Proxy misst, was er weiterleitet | Zeit bis zum ersten Stück, Tempo, Ausgabe, Dauer, Parallelität | Pool (Loom); künftig jeder Proxy |
| 3 Erreichbarkeit | `/v1/models`, Unit, Prozess | Zustand, Modellname, seit | alles ohne 1 und 2 |

Ein Adapter, der 1 und 2 hat, zeigt beides (kommende Halogen-Antworten über die Brücke zum Beispiel).

### 3.5 Wo die Echtzeitwerte der Pool-Modelle entstehen: im Stromweg

Die Planung nahm an, `loom-serve` melde keine Tempo- oder Zeitwerte (im Repo las niemand `/metrics`;
der Messlauf 23.12. sagt nur: keine Vorlaufzeiten im **Log**). **Die Sonde am 29.12.2026 hat das
widerlegt** (Startvermerk T131.3): `/metrics` liefert 36 Familien `loom_serve_*` — Token-Zähler,
Live-Zustand, Anfragen-Zähler, Histogramme für Dauer und Zeit bis zur ersten Ausgabe, KV-Pool.
Damit gilt für Pool-Modelle **Stufe 1 und 2 zusammen**:

| Wert | Stufe 1 — Engine (`/metrics`) | Stufe 2 — Stromweg (Stromzähler im Pool) |
|---|---|---|
| Tempo | `output_tokens_total` als Delta: Fenster-Rate im Hub, Echtzeit über 1-s-Deltas im Pool | Stücke seit `tFirst` geteilt durch Zeit — Schätzwert, bis der nächste Zähler-Delta kommt |
| Zeit bis zum ersten Stück | Histogramm `first_output_seconds` (20 Buckets, Perzentile angenähert) | exakt je Antwort |
| Dauer | Histogramm `request_duration_seconds` | exakt je Antwort |
| Ausgabe, Prompt | `output_tokens_total`, `input_tokens_total` — echte Token | Stücke; `usage` aus der Antwort, wo die Engine sie meldet |
| Laufen, Wartende | `active_requests`, `phase`, `oldest_active_age_seconds`, `queued_requests`, `admission_open` | `busy` des Pools |
| KV-Pool | `observation{field="pool_resident"}` / `pool_capacity` | — |
| Speicher (GiB) | — | `used` aus `/dev/kfd` (nur der Pool kennt ihn) |

Der Stromzähler bleibt: Er liefert die exakte Zeile je Antwort für Protokoll und Verteilung (K7, JSONL im
Hub) und trägt allein, wo die Engine keine Zähler hat (`server_counters_available 0`) oder ein Proxy
ohne Metrik dazwischen sitzt. Er puffert nicht und ändert den Strom nicht. Der Pool liest `/metrics` je
geladenem Modell selbst (Loopback des Evo), jede Sekunde unter Last, sonst alle zehn Sekunden, und reicht
**nur die gebrauchten Zähler, Gauges und Histogramm-Summen** durch (die volle Exposition hat 35 KB je
Modell — zu viel für `/status`, K5).

**Der Stromzähler ist ein eigener Baustein**, ohne Abhängigkeit vom Pool: Eingabe sind dekodierte Zeilen
mit Zeitstempeln, Ausgabe ist eine Zeile je Antwort. Er puffert nicht und ändert den Strom nicht; der Pool
nutzt ihn an den bereits zeilenweise zerlegten Stücken (`toolname.mjs`), und jede künftige Weiterleitung
ebenfalls.

| Größe | Herkunft | Bemerkung |
|---|---|---|
| `t0` | Absenden der Anfrage an `loom-serve` | **nach** dem Laden (`acquire`); Ladezeit gehört zum Zustand „lädt“ (P118), nicht zur Antwort |
| `tFirst` | erstes nicht leeres Stück (`delta.content`, `delta.reasoning_content` oder Werkzeugaufruf) | Zeit bis zum ersten Stück = `tFirst − t0` |
| `tEnd`, `dauer` | Ende des Stroms oder Abbruch | |
| `ausgabe` | `usage.completion_tokens`, falls die Engine sie meldet; sonst Zahl der Inhalt-Stücke | nur die Engine-Zahl heißt „Token“ (§3.6) |
| `prompt` | `usage.prompt_tokens`; sonst `null` | |
| `tempo` | Ausgabe seit `tFirst` geteilt durch `tEnd − tFirst` | während der Antwort: bis jetzt |
| `finish` | `finish_reason` aus dem Schluss; `abgebrochen`, `stopp`, `fehler` aus dem Pool | die Regel zur Erkennung des Schlusses steht schon in `relay()` |

**Während** einer Antwort liest `/status` die laufende Zahl: Stücke seit `tFirst` geteilt durch die Zeit
seit `tFirst`. Das ist der Realtime-Wert, den die Seite alle 2 s bekommt.

**Vorlauf bleibt leer.** Auf Loom ist „Prompt-Token geteilt durch Zeit bis zum ersten Stück“ keine
Vorlaufrate — die Zeit ist ja von der Länge unabhängig. `prefillTokS` bleibt für Pool-Modelle `null`,
bis die Sonde eine eigene Vorlaufzeit findet; die Seite zeigt Prompt-Token und Zeit bis zum ersten Stück
getrennt.

### 3.6 Token oder Stücke — ehrlich benannt

Die Sonde hat die Frage verschoben: **Die Einheit entscheidet der Zähler der Engine, nicht `usage`.**
`output_tokens_total` ist ein echter Token-Zähler — Tempo aus seinem Delta heißt „tok/s“ (AC-P131-21).
„Stücke/s“ steht nur, wo die Engine keine Zähler meldet (`server_counters_available 0`) oder vor dem
ersten Delta. Die Frage `usage_strom` bleibt für die **Zeile je Antwort** im Protokoll:

| Sonde `usage_strom` | Pool | Seite (Protokoll je Antwort) |
|---|---|---|
| `usage` vorhanden | Der Pool ergänzt die Anfrage um `stream_options` in `shape()` und lässt den Schluss mit leerem `choices` nicht in die Antwort der Werkzeuge | Ausgabe als Token der Engine |
| keine `usage` | Der Pool zählt Inhalt-Stücke | Ausgabe als „Stücke“, mit Hinweis — nie als Token |

Ein Stück ist, was das Repo schon für Halogen so nennt („kam 150 s lang kein Textstück von Halogen“,
`docs/local-llm.md`). Die Zahl ist brauchbar, um **Verlauf** zu sehen (schneller, langsamer, hängt),
nicht um Modelle zu vergleichen. Die Seite sagt das in einem Hinweis.

### 3.7 Tafel im Pool und `GET /status`

`server.mjs` hält je Katalogmodell eine Zeile im Speicher: Zustand (aus P118 §3.1: verfügbar, lädt,
aktiv, wartet, gesperrt), Grund und Uhrzeit, `busy`, `used` (GiB), seit Laden gezählte Anfragen und
Ausgabe, die letzten 12 abgeschlossenen Antworten (§3.5), die laufende Antwort (seit `t0`, seit `tFirst`,
Tempo bis jetzt) und die Rohform der Sonde (§3.3). `GET /status` am bestehenden Socket liefert alle Zeilen
in **zwei Formen** (Vertrag `InferencePoolStatus`, `InferencePoolModellDetail`, T131.4): die **Liste** je
Modell mit Zustand, Speicher, Live-Werten der Engine und der laufenden Antwort — die Echtzeit-Rate rechnet
der Pool aus 1-s-Deltas und schickt sie als Zahl — und das **Detail** mit Zählern, Histogrammen, KV-Pool,
Sonde und den letzten Antworten. So bleibt die Liste bei 12 voll belegten Modellen klein (gemessen 4,9 KB).

Ausfall mitten in der Antwort (Grafikprozessor-Reset, 26.12.2026): `retire()` setzt die Zeile auf
„gesperrt“ mit dem Satz aus `failure()` und der Uhrzeit, **bevor** der Worker aus der Tafel geht, und
hält sie mindestens einen Abstand lang — sonst zeigt die Seite unter dem Namen des Modells die Werte
der letzten Antwort, als liefen sie noch.

Nach einem Neustart des Pool-Dienstes ist jedes Modell „verfügbar“; Zähler und Antworten sind flüchtig
(K7: aus der Prozesstabelle rekonstruierbar, wie P118 §3.2). Die Verteilungen überleben im Hub (§3.8).

### 3.8 Brücke und Hub

**Brücke.** `bridge.mjs` bekommt `GET /v1/status` mit denselben drei Bedingungen wie heute (Loopback,
Host, Kennung, kein Origin): `GET /v1/status` (Liste) und `GET /v1/status/<id>` (Detail), beide aus dem
Zwischenspeicher. Sie holt die Tafel vom Pool-Socket — **jeder Abruf ist ein Start von `av-zugang ssh`**. Bei 2 s Takt der Seite wäre das ein Dauerlauf auf dem Hub-Rechner. Deshalb hält die
Brücke die letzte Antwort bereit und holt neu: jede Sekunde, solange ein Modell `busy` ist, sonst alle
zehn Sekunden. Die Antwort trägt das Alter der Tafel; die Seite zeigt es (K10). Sie enthält Modell-IDs,
Labels, Zustände, Zahlen — keine Pfade (`dir`), Anschlüsse, Prozess-IDs, Kennungen; bei 12 Modellen unter
4 KB (K5, wie P118 PM118-4). Fehlt der Pool, antwortet die Brücke 502 mit dem Satz ab „Evo: “ und der
Zeile von ssh oder curl (`unreachable()`), wie heute. Grenzen gemessen (T131.4): Liste bei 12 voll belegten
Modellen 4,9 KB — Grenze 6 KB; Detail mit 12 Antworten Grenze 4 KB. ISO-Zeitstempel und lesbare Schlüssel
bleiben (Hauskonvention); 4 KB für die Liste wären nur mit verstümmelten Schlüsseln zu haben.

**Hub.** Konfiguration: ein Eintrag `{ "id": "evo", "kind": "pool", "url": "http://127.0.0.1:18340",
"label": "Evo" }` neben dem bestehenden Halogen-Eintrag, der unverändert bleibt.

- Der Adapter `pool` ist ein gewöhnlicher Eintrag der Registry (§3.2): `lese` holt die Brücke und bewertet
  die Rohform mit der Sonde; `aufloesen` macht **eine Quelle je Katalogmodell** mit fester ID
  `evo:<Katalog-ID>` (stabil für die JSONL-Historie, K7). Ein nicht geladenes Modell bleibt in der Liste
  mit `status.ok` und ohne `live` — „verfügbar, nicht geladen“, kein Fehler, keine Nullen.
- Jede abgeschlossene Antwort wird mit `source = evo:<Katalog-ID>` in den Request-Store geschrieben;
  `features.perRequest = true` für Pool-Modelle. Damit rechnen Perzentile und Protokoll für sie — für
  Halogen geht das nicht (P79, Premortem 2).
- Bridge weg: alle `evo:*` tragen denselben Fehlersatz mit Zeitpunkt; die Halogen-Quelle bleibt grün.
- Ein eigener `intervalSec` für `pool` (Vorschlag 2 s, wie P118 §3.4); die Brücke drosselt den Vermittler.

### 3.9 Ein Vertrag, eine Leitung — Abstimmung mit P118

P118 plant für den **Zustand** (`/status`, Brücke, Adapter-Art `pool`, optionales Vertragsfeld) genau die
Leitung, die dieses Epic für die **Werte** braucht, und schließt Leistungswerte ausdrücklich aus. Zwei
Leitungsbauten wären doppelte Arbeit mit zwei Formaten (PM131-7). Deshalb:

- Ein Endpunkt (`/status`), ein Vertrag (`InferencePoolStatus` als optionales Feld der Inferenz-Quelle,
  erweitert um die Zahlen aus §3.5 und die Rohform aus §3.3), ein ADR.
- **Reihenfolge durch das Go festgelegt (29.12.2026):** P131 baut die Leitung samt Zustandszeilen (die Zeile
  fällt beim Messen mit an), P118 setzt Karte „Lokale Modelle“ und Zeichen im Dock darauf. T131.1 prüft am Tag
  des Begins, ob P118 inzwischen gestartet ist, und hält das im Startvermerk fest.
- Die Änderungen am Vertrag (`kind` offen, `InferencePoolStatus`, Fragekatalog) brauchen das ADR
  (Regel 1, `docs/adr/`, nächste freie Nummer 0179).

### 3.10 PWA

- Chips: je Modell eines, mit Zustandszeichen (P118); Halogen bleibt sein Chip. Nicht geladene Modelle
  sind wählbar und zeigen „verfügbar, nicht geladen“ mit Planwert in GiB statt Karten voller „—“.
- Heldenzeilen für ein Pool-Modell: Tempo (tok/s oder Stücke/s), Zeit bis zum ersten Stück, Ausgabe,
  Anfragen · Wiederverwendung (leer, wo Loom nichts meldet). Unterzeile: Alter der Tafel.
- Kacheln: Laufen (seit `t0`, seit `tFirst`, Tempo bis jetzt, Speicher, freier Speicher), Verteilung,
  Protokoll, Seit Laden. Hardware-Kachel nur mit Speicher; Gerätewerte kommen von P81.
- Der Satz für „keine Quellen“ (`statistics.empty.noEngines`) nennt die Evo-Brücke.
- Ohne Netz bleibt der letzte Stand mit Uhrzeit (K10). Texte de und en; kein fester Text im Markup.
- **Kein Zweig auf die Art** (Regel 3): Die Seite bleibt, wie sie ist, bis auf die neuen Blöcke. Die Spec
  rendert einen Snapshot mit unbekannter Art `xyz` als Wächter.

## 4. Aufgaben (Checkliste T131.m)

- [x] **T131.1** Start und ADR (K9, AC1/AC14). Startcheck am Tag des Begins (PRs, Sessions, Stand von
  P118); Reihenfolge aus §3.9 bestätigen (durch das Go festgelegt: P131 zuerst); Tracker-Issue anlegen und
  in die Statuszeile eintragen. ADR: Grenze für alle Engines (offener `kind`, Registry, Seite aus
  `features`), Werte im Stromweg, Fragekatalog der Sonde, Wiederherstellung; je drei Fundstellen mit Zeile
  für Registry, Pool, Brücke. Beleg: Startvermerk oben, [ADR-0184](../../docs/adr/0184-inferenz-adapter-registry-offene-art-sonde-stromweg.md),
  [#2020](https://github.com/securesight-ai/AncientVoid/issues/2020), Akten `sim/P0058`, `sim/P0059`.
- [x] **T131.2** Nach 1, Grenze (K9, AC16/AC17/AC18). `EngineAdapter` und Registry in `application/`;
  `strata`, `halogen`, `llamacpp` als Adapter hinter der Schnittstelle, Accept-Kopf und Nebenpfade beim
  Adapter; `kind` offen in Vertrag und `config.ts`; unbekannte Art → Startfehler mit den bekannten.
  `inference-tracker.test.ts`: die bestehenden Fälle bleiben grün, dazu ein Test-Adapter unter neuer Art
  über die Registry; `routes.test.ts`: Snapshot mit `kind: "xyz"`; `check:arch`-Regel aus §3.2 Regel 5.
  Beleg (`sim/P0058` V1, alle fünf Erwartungen eingetroffen): `application/adapters.ts` mit Schnittstelle und
  Registry, Tracker ohne Vergleich auf die Art (4 → 0), `kind` offen in Vertrag und Config; neue Fälle in
  `grenze.test.ts` (Test-Adapter unter `testart`, Startfehler `halgon` mit Satz, Wächter gegen `kind ===`)
  und `routes.test.ts` (`xyz` → 200); `inference-tracker.test.ts` unberührt 6/6, Spec `inference-tempo` 5/5.
  Abweichung: Der Wächter ist ein Test im Feature, nicht Metrik N27 in `check-architektur.mjs` (Kreuzfreigabe,
  1 878 Zeilen) — Begründung in der Akte; N27 kann folgen.
- [x] **T131.3** Nach 2, Sonde (K9, AC19/AC1). Fragekatalog im Vertrag, `domain/sonde.ts` mit `bewerte`,
  `hubctl inferenz sonde`. `sonde.test.ts` an vier Fixtures (Halogen-Exposition, llama.cpp-Exposition,
  Loom `/v1/status`, leere Antwort) — jede unbekannte Form `false` mit Hinweis. **Evo-Sonde:** Ergebnis
  mit Befehl, Antwort und Uhrzeit hier eintragen; es entscheidet §3.6.
  Beleg: Fragekatalog, `sondiere` und `bewerte` im Vertrag (`packages/contracts/src/inference/sonde.ts`
  — eine Bewertung für Hub, hubctl und Tests; `domain/sonde.ts` im Hub entfällt damit), `hubctl inferenz
  sonde`, `packages/contracts/test/inference/sonde.test.ts` 9/9, `apps/hubctl/test/inferenz.test.ts`
  5/5 rot-dann-grün (PR #2024). **Evo-Sonde 29.12.2026, 12:29–12:30 UTC** (`sim/P0059` V1): Hypothese
  widerlegt — `/metrics` 200 (36 Familien), `/health` 200, `/cache` 404, `/v1/models` 200 auf beiden
  geladenen Modellen (Muse 18344, Qwen4 18343), nur GETs, nichts geladen oder angehalten. Folge: Stufe 1
  gilt für Loom (§3.5, §3.6, T131.5, T131.7, AC-P131-21).
- [x] **T131.4** Nach 3, Vertrag Pool (K5, AC6/AC14). `InferencePoolStatus` mit Zustand, Grund, Zahlen,
  Rohform der Sonde, letzten Antworten (höchstens 12) und laufender Antwort; optionales Feld an der
  Quelle. Contracttest: fehlendes Feld, leere Liste, 12 Modelle unter 4 KB (Brücke) und Snapshot unter
  12 KB (P79, Ausstieg 5).
  Beleg (PR #2026): `packages/contracts/src/inference/pool.ts` — Liste `InferencePoolStatus`, Detail
  `InferencePoolModellDetail`, `pool` als optionales Feld an Quelle und Snapshot; Zustände, Gründe und das
  Feld liegen in `tempo.ts` (Basis, kein Zyklus). Contracttest 5/5: Liste mit 12 voll belegten Modellen und
  langen IDs/Labels **gemessen 4 865 Byte** → Grenze 6 KB (nicht 4 KB: ISO-Zeitstempel nach Hauskonvention,
  lesbare Schlüssel; AC-P131-6 entsprechend), Detail mit 12 Antworten unter 4 KB, Snapshot mit Pool-Feld unter
  12 KB, alte Antwort ohne Feld gültig, Verbote (Pfad, Anschluss, Kennung) kein Feld.
- [x] **T131.5** Nach 4, Pool (K2/K7, AC3/AC4/AC5/AC7/AC8). Stromzähler als eigenes Modul mit
  Fixture-Test an aufgezeichnetem, anonymisiertem Strom; `prove()` wird zum Strom mit `include_usage`
  und beantwortet damit `usage_strom`; **Metrik-Leser:** `/metrics` je geladenem Modell (1 s unter Last,
  sonst 10 s) auf Zähler, Gauges und Histogramm-Summen gekürzt — die Probe vom 29.12. wird nach
  Secret-Scan das Fixture; Tafel und `GET /status`; Ausfall setzt „gesperrt“ vor dem Räumen. `scripts/evo/server.test.mjs` mit
  Strömen: Zeit bis zum ersten Stück, Zählung, Schluss ohne Ende, Abbruch durch den Treiber, zwei
  Antworten parallel, Durchsatz mit und ohne Zähler.
  Beleg (PR #2028): `scripts/evo/stromzaehler.mjs` (reiner Baustein, hängt an den vollständigen Zeilen
  aus `toolNames().push()`, puffert nicht), `scripts/evo/metriken.mjs` (liest aus der Exposition nur
  Zähler, Live-Werte, Histogramm-Summen und KV-Pool; Echtzeit-Rate = Delta der Engine), Metrik-Leser
  im Takt (1 s unter Last, 10 s leerlauf; `EVO_METRIK_MS`/`EVO_METRIK_LEERLAUF_MS` wie `EVO_IDLE_MS`),
  `prove()` als Strom mit `stream_options.include_usage` und Rückfällen (Option abgelehnt → Strom ohne
  sie; kein Strom → alter Körper) — beantwortet `usage_strom`; Tafel `liste`/`detail` mit `GET /status`
  und `GET /status/<id>` am Socket; Sperre bei Ablehnung und Ausfall vor dem Räumen. Vertrag ergänzt:
  `wortlaut` im Detail (gekürzter Satz der Engine, PM118-2) und Grund `abgestuerzt` (AC-P131-8).
  Tests: `scripts/evo/bausteine.test.mjs` 6/6 am echten Fixture (`fixtures/loom-serve-metrics.txt`,
  29.12.), `server.test.mjs` sieben neue Fälle (Tafel, Stromzähler-Zeile, `prove()` mit/ohne `usage`,
  Metrik-Leser mit Rate, Ausfall → gesperrt einen Abstand lang, zwei Antworten parallel, Durchsatz),
  Suite `scripts/evo/` 59/59 in 54 s. **Befund beim Bauen:** `t0` muss das Absenden sein, nicht das
  Eintreffen der Kopfzeilen — manche Engines senden sie erst mit dem ersten Stück, sonst verschwindet
  die Denkzeit aus der Zeit bis zum ersten Stück. AC-P131-7 gemessen:
  [Messlauf 29.12.](../../docs/messlauf/2026-12-29-p131-stromzaehler.md) — mit Zähler 31/37 ms, ohne
  27/32 ms bei 3 000 Stücken; 0,77 µs je Stück.
- [x] **T131.6** Nach 5, Brücke (K5/K9, AC6/AC9). `GET /v1/status` hinter den drei Bedingungen;
  Zwischenspeicher mit adaptivem Nachladen; Alter der Tafel im Antwortkopf; 502 mit Satz bei fehlendem
  Pool. `scripts/evo/bridge.test.mjs` mit einem Stand-in für `av-zugang`: 403 ohne Kennung und mit
  Origin, Verbote (Pfad, Anschluss, Prozess-ID), Zahl der Vermittler-Aufrufe je Minute unter Last und
  im Leerlauf.
  Beleg (PR #2030): `bridge.mjs` — `GET /v1/status` und `GET /v1/status/<id>` hinter den
  drei Bedingungen; ein Pool-Aufruf liefert Liste und Details (`/status` am Socket trägt jetzt beides),
  Zwischenspeicher mit adaptivem Nachladen (1 s unter Last, 10 s leerlauf, Schalter
  `BRIDGE_TAFEL_MS`/`BRIDGE_TAFEL_LEERLAUF_MS`), gleichzeitige Leser teilen sich einen Lauf; ein frischer
  Zwischenspeicher übersteht einen fehlenden Pool mit `alterS` und Kopfzeile `x-ancientvoid-tafel:
  veraltet` (bis 30 s), dann 502 mit dem Satz ab „Evo: “; Pfade im Wortlaut gekürzt; Kappen bei 6 KB
  (Liste) und 4 KB (Detail). `scripts/evo/bridge.test.mjs` 18/18 (sechs neue Fälle: 403, Liste/Detail aus
  einem Abruf, Alter und Nachladen, adaptiver Takt gezählt, Pool fehlt, Weg steht nicht). Suite
  `scripts/evo/` 65/65 in 53 s.
- [x] **T131.7** Nach 6, Hub-Adapter `pool` (K7/K9, AC10/AC11/AC12/AC16). `lese` und `aufloesen` über
  die Registry — kein Zweig im Tracker; dynamische Quellen, Request-Store je Modell-ID;
  `kind: "pool"` in `config.ts`; `domain/loom.ts` bildet `loom_serve_*` auf die Normalform ab (Raten aus
  Deltas wie `promReading`, TTFT-Perzentile aus dem Histogramm, `poolBelegung` aus `pool_resident` /
  `pool_capacity`) — ein Adapter, zwei Stufen (AC-P131-21). `inference-tracker.test.ts`: drei Modelle, Wechsel lädt → aktiv,
  Brücke weg → ein Satz für alle `evo:*` bei grünem Halogen, Perzentile aus dem Store;
  `routes.test.ts`: 404 für unbekanntes Modell mit `verfuegbare`; Recovery-Test nach Hub-Neustart.
  Beleg (PR #2032): `application/pool-adapter.ts` — `aufloesen` liest `GET /v1/status`
  und macht je Katalogmodell eine Tochterquelle `evo:<id>` (stabil für den Store, K7); `lese` holt das
  Detail nur für nicht „verfügbar“ (K2: kein Abruf ohne Anlass) und trägt das `pool`-Feld an der Quelle.
  `domain/loom.ts` bildet das Detail auf die Normalform ab: tok/s nur aus den Zählern der Engine
  (AC-P131-21), Stücke/s nur im Hinweis (AC-P131-5), Fenster-Rate aus Zähler-Deltas, KV-Belegung,
  Speicher aus `used`, Zeilen je Antwort aus dem Stromweg mit Modell-Präfix. Der Tracker kennt Verbunde
  (Eltern trägt keine Werte, sein Ausfall ist der aller Töchter, AC-P131-11; erscheint nur, solange er
  keine Töchter hat); `perRequest` gilt auch, wenn nur der Store Zeilen hat (K7 — nach dem Neustart
  meldet die Tafel „verfügbar“, die Verteilung blieb sonst unsichtbar). Vertrag: `kontext` im
  Listeneintrag; `bewerte` unterscheidet „nicht geladen“ von „nicht erreichbar“. Tests:
  `pool-adapter.test.ts` 6/6, `routes.test.ts` + 1, Suite Inference 55/55, Contracts 15/15.
- [x] **T131.8** Nach 7, PWA (K10, AC2/AC3/AC10/AC13/AC18). Chips je Modell, Heldenzeilen, Kacheln,
  Texte de und en, Satz für „keine Quellen“. `e2e/specs/inferenz-pool-echtzeit.spec.ts` mit
  Brücken-Attrappe am Test-Hub: Werte wechseln zwischen zwei Abrufen, ein Modell lädt, ein Modell nicht
  geladen, Brücke weg, Halogen bleibt, **Snapshot mit unbekannter Art rendert**. `layout.spec.ts` für
  390×844 mit sechs Chips.
  Beleg (PR #2035): `InferencePage.tsx` liest nur das Feld `pool` und die `features` —
  Zeichen je Zustand am Chip (⟳ lädt, … wartet, ⛔ gesperrt), nicht geladene hinter den geladenen, als
  Tooltip der Zustand; nicht geladen zeigt „verfügbar, nicht geladen“ mit Planwert statt Helden voller
  „—“; Zustandszeile mit Grund und Speicher; `use-inference.ts` liest die Liste alle 4 s, sobald eine
  Quelle ein `pool`-Feld trägt (sonst 10 s). 13 Textschlüssel de/en im Katalog. `e2e/specs/
  inferenz-pool-echtzeit.spec.ts` 6/6 mit Brücken-Attrappe (drei Bedingungen wie das Original): Chips je
  Modell, tok/s wechselt zwischen zwei Abrufen (52,3 → 30,1), lädt am Chip, Brücke weg mit Halogen grün
  und letztem Stand, unbekannte Art `xyz` per Abfangen rendert, 390×844 mit sechs Chips ohne Überlauf;
  zusammen mit `inference-tempo.spec.ts` 11/11 (zweimal). **Befund:** Nicht geladene Modelle meldeten
  `giB: null` — der Planwert fehlte, den P118 §3.1 will; der Pool meldet jetzt `plan` immer, `belegt` nur
  geladen. **Befund:** `bewerte` fügte seine eigene `usage_strom`-Zeile neben die der Tafel — doppelt und
  widersprüchlich; die Tafel antwortet, die allgemeine Bewertung schweigt dazu. Hinweise im Adapter
  formatieren Zahlen deutsch („12,5 s“) wie die Seite.
- [x] **T131.9** Nach 8, Betrieb und Doku (K9, AC3/AC15). `scripts/evo/install.sh` verteilt Pool und
  Brücke; `docs/inference-token-tempo.md` (Zeile „Pool (`pool`)“, Checkliste „Neue Engine anbinden“,
  `hubctl inferenz sonde`), `docs/local-llm.md` (Karte, Werte, Grenzen „Stücke/s“),
  `docs/referenz-config.md`, `docs/referenz-hubctl.md`, `docs/funktionsinventar.md`. Nachweis am Evo:
  je zwei Modelle eine echte Antwort mit wandernden Werten in der App; Screenshot mit Link im Chat.
  **Teilbeleg ohne Deployment (PR #2037, gemergt):** `docs/inference-token-tempo.md`
  (Zeile „Pool (`pool`)“, Konfiguration des Pool-Eintrags, Checkliste „Eine neue Engine anbinden“ in
  sechs Schritten), `docs/local-llm.md` (Abschnitt „Inferenz-Seite: die Modelle des Evo“: Zustände,
  zwei Quellen der Zahlen, Stücke/s nur im Hinweis, Ausfall, Neustart), `docs/funktionsinventar.md`
  (G115, Prüfung 29.12.), `docs/referenz-hubctl.md` (generiert, `inferenz sonde`), `referenz-config.md`
  **Auslieferung am Evo (29.12.2026, 22:10–22:18 MEZ, Fenster des Nutzers):** `bash scripts/evo/install.sh`
  aus `fix/evo-install-module` (main + Fixes): Pool und Brücke neu, Tafel live — fünf Modelle „verfügbar“
  mit Planwert und Kontext. Drei Funde beim Ausliefern, alle behoben: (1) `install.sh` vergaß
  `stromzaehler.mjs` und `metriken.mjs` — der Pool wäre beim Import gestorben (PR #2053, gemergt, mit
  Wächter `install.test.mjs`); (2) die Brücke diente im Leerlauf-Takt den alten Stand — bei 4,21 s
  Kaltstart war „lädt“ nie sichtbar (PM118-1), jetzt frisch bei Auftrag; live: „lädt“ ab +1,44 s, bereit
  nach 5,95 s; (3) `ausgabeToken` je Antwort war `null`, obwohl `usage_strom: ja` — loom-serve meldet
  `usage` nur auf Anfrage; der Pool speist `stream_options.include_usage` ein und trennt den Schluss
  ab (§3.6), live: Gemma 50/25, Muse 94/154 Token (PR #2054). **Messung** (`sim/P0059` V2, Erwartung
  vorab; [Messlauf](../../docs/messlauf/2026-12-29-evo-tafel-live.md)): Kaltstart Gemma 4,21 s / 3,15 s,
  Muse 5,95 s / 3,63 s; zwei Antworten zugleich — unabhängige Zähler, 82,4 und 78,4 tok/s im letzten
  Fenster, `aktiv` je Modell ≤ 1, Phase idle → execute → idle, Zeilen mit Token je Antwort.
  **Nachtrag 1.1.2027 — Nachweis in der App (AC-P131-15):** Die Notiz vom 29.12. („Live-Hub steht vor
  T131.2–T131.8, Rollout blockiert“) stimmte nicht mehr: Der Live-Hub lief seit 29.12. 23:42 UTC auf
  `a70167f77` mit dem ganzen P131-Code (`/api/health`), nur der `pool`-Eintrag fehlte. Nachweis deshalb an
  einem Test-Hub aus dem E2E-Werkzeug (`main 6b2ae5c44`, gleicher Inferenz-Code) mit dem vorgesehenen
  `pool`-Eintrag und dem Halogen-Eintrag der Live-Konfiguration, gegen die echte Brücke und das echte Evo
  (`sim/P0090`): zwei Antworten zugleich (Gemma 4 12B, Muse Glimmer 1.5 30B; 900 Token bzw. 400 Zeilen).
  Die Seite zeigte je Modell zehn verschiedene Decode-Werte in **tok/s** (Gemma 34,0 → 32,0 → 29,0 → 28,1 →
  28,0 → 31,1 → 27,9 → 32,0; Muse 8,0 → 18,0 → 24,0 → 16,0 → 16,1 → 24,0 → 32,0 → 40,0), „Antwort läuft seit
  2,5 s, erstes Stück nach 0,31 s, 19 Stücke“ bis „28,5 s … 222 Stücke“, „belegt 7,4 / 21,8 GiB von 24 GiB
  Plan“, „Daten 2 s alt“, danach Protokollzeilen 900 / 868 Token mit TTFT 311 ms / 1,1 s. Der frische Hub
  des zweiten Laufs zeigte die Zeilen des ersten aus der Tafel (AC-P131-12). Wegwerf-Spec 57 s grün;
  [Messlauf 1.1.](../../docs/messlauf/2027-01-01-p131-live-in-der-app.md). `docs/referenz-config.md` ist
  generiert und frisch (`gen-reference.mjs --check`): `inference.engines` steht dort als `array<object>`,
  `kind` ist seit ADR-0184 ein offener Name — der Pool-Eintrag ist in `docs/inference-token-tempo.md`
  erklärt. **Drei Funde des Nachweises:** BUG-0520 (S2) — der erste Vorwärm-Auftrag über die Hub-Route
  meldete 503 „nicht verfügbar“, obwohl das Modell lud (Brücke schrieb die Zeile vor dem Kopf; PR #2120,
  gemergt); BUG-0521 (S4) — „lädt · belegt 0,0 GiB“ (PR #2122, gemergt); BUG-0522 (S4, noch nicht
  entschieden) — das Laden-Zeichen am Chip ist im Test-Browser ein Ersatzzeichen, am Handy zu prüfen.
  → nach P000 verschoben (T000.92): der Eintrag `kind: "pool"` in der Live-Konfiguration mit dem Neustart
  des Live-Hubs (Freigabe der Entwicklerin — am 1.1. erfragt, nicht entschieden) und das Ausliefern der
  beiden Korrekturen an Brücke und Pool (`bash scripts/evo/install.sh` aus einem Checkout ab `ad67f8bc6`).

- [ ] **T131.10** Nach 9, Menschen-Abnahme (K2/K10). Sichtprüfung am Handy — Chips, Werte während einer Antwort, Wechsel des Modells, Alter der Tafel ohne Netz — nach P000 verschoben (Eintrag dort, §3). (T000.92)

Reihenfolge: T131.1 → T131.2 → T131.3 zuerst (Grenze und Sonde, unabhängig vom Evo). Dann die Kette der
Leitung T131.4 → T131.5 → T131.6 → T131.7 → T131.8. T131.9 braucht T131.5–T131.8. T131.2 ist ein
Refactoring ohne Verhaltensänderung: Die bestehenden Tracker-Fälle müssen ohne angepasste Erwartung grün
bleiben (rot-dann-grün gilt für den neuen Test-Adapter).

## 5. Acceptance Criteria (AC-P131-k)

- **AC-P131-1:** Wenn die Evo-Sonde gelaufen ist, dann muss dieses Epic je Frage des Katalogs die Antwort
  mit Befehl und Uhrzeit tragen. Beweis: Startvermerk T131.3.
- **AC-P131-2:** Wenn die Brücke den Katalog ausliefert, dann muss die Inferenz-Seite jedes Modell des
  Evo als eigenen Chip zeigen, mit dem Namen aus dem Katalog, auch wenn es nicht geladen ist. Beweis:
  `e2e/specs/inferenz-pool-echtzeit.spec.ts`.
- **AC-P131-3:** Wenn ein Modell des Pools antwortet, dann muss die Seite während der Antwort Tempo,
  Zeit seit dem ersten Stück und belegten Speicher zeigen, und mindestens der Tempo-Wert muss sich
  zwischen zwei Abrufen (2 s) ändern. Beweis: Spec mit Attrappe; Nachweis am Evo (T131.9).
- **AC-P131-4:** Wenn eine Antwort endet, dann muss die Seite für dieses Modell Zeit bis zum ersten
  Stück, Ausgabe und Dauer der letzten 12 Antworten und deren Perzentile zeigen. Beweis:
  `scripts/evo/server.test.mjs`, `inference-tracker.test.ts`, Spec.
- **AC-P131-5:** Wenn die Engine keine `usage` meldet, dann muss die Seite die Zahl als „Stücke/s“
  bezeichnen und darf sie nicht als „tok/s“ ausgeben. (← PM131-1) Beweis: Pool-Test, Spec.
- **AC-P131-6:** Wenn die Brücke die Tafel ausliefert, dann darf die **Liste** bei 12 voll belegten Modellen
  6 KB nicht überschreiten (gemessen 4,9 KB; T131.4 — die Liste trägt Live-Werte und Raten, die Zustandstafel
  aus P118 nur den Zustand) und das **Detail** 4 KB, und keine der beiden darf Pfade, Anschlüsse,
  Prozess-IDs oder Schlüssel enthalten. (← PM131-6) Beweis: `packages/contracts/test/inference/pool.test.ts`,
  `scripts/evo/bridge.test.mjs`.
- **AC-P131-7:** Wenn der Stromzähler aktiv ist, dann muss die Antwort dasselbe Strombild liefern —
  gleiche Stücke in gleicher Reihenfolge, Zeit bis zum ersten Stück und Durchsatz innerhalb von 5 %.
  (← PM131-2) Beweis: Test des Stromzählers am Fixture, `scripts/evo/server.test.mjs` mit und ohne Zähler.
- **AC-P131-8:** Wenn ein Modell mitten in der Antwort ausfällt, dann muss die Tafel „gesperrt“ mit
  Grund und Uhrzeit mindestens einen Abstand lang melden und die Antwort als abgebrochen führen.
  (← PM131-3) Beweis: `scripts/evo/server.test.mjs`.
- **AC-P131-9:** Wenn die Seite offen ist, dann darf die Brücke höchstens 60 Vermittler-Aufrufe je
  Minute unter Last und 6 im Leerlauf starten. (← PM131-4) Beweis: `scripts/evo/bridge.test.mjs`.
- **AC-P131-10:** Wenn das aktive Modell wechselt, dann muss jede Zahl die Modell-ID und die Uhrzeit des
  letzten Stücks tragen, und ein Modell ohne Antwort seit dem Laden muss `live: null` melden.
  (← PM131-5) Beweis: `inference-tracker.test.ts`, Spec.
- **AC-P131-11:** Wenn die Brücke nicht antwortet, dann müssen die Pool-Chips „nicht erreichbar“ mit
  Zeitpunkt zeigen und die Halogen-Quelle unverändert bleiben. Beweis: `routes.test.ts`, Spec.
- **AC-P131-12:** Wenn der Hub neu startet, dann müssen die Verteilungen der Pool-Modelle aus der
  JSONL-Historie wieder dastehen und die Tafel nach einem Abstand. Beweis: Recovery-Test (Tracker-Store).
- **AC-P131-13:** Wenn die App kein Netz hat, dann muss die Seite den letzten Stand mit Uhrzeit zeigen.
  Beweis: Spec.
- **AC-P131-14:** Wenn P118 und P131 beide umgesetzt sind, dann muss ein Abruf der Brücke Zustand und
  Werte je Modell tragen — es gibt keinen zweiten Lese-Pfad. (← PM131-7) Beweis: Contracttest, ADR.
- **AC-P131-15:** Der Ablauf ist am Evo mit mindestens zwei Modellen belegt, mit Screenshot und Link im
  Chat. Beweis: T131.9.
- **AC-P131-16:** Wenn ein Adapter unter einer neuen Art in der Registry eingetragen ist, dann muss der
  Tracker Quellen und Snapshot dafür liefern, ohne dass Tracker, Vertrag oder Seite geändert werden.
  (← PM131-10) Beweis: `inference-tracker.test.ts` mit einem Test-Adapter über die Registry;
  `check:arch`-Regel aus §3.2 Regel 5.
- **AC-P131-17:** Wenn die Konfiguration eine Art nennt, die kein Adapter kennt, dann muss der Hub beim
  Start abbrechen und die bekannten Arten nennen. (← PM131-11) Beweis: Config-Test.
- **AC-P131-18:** Wenn ein Snapshot eine unbekannte Art trägt, dann muss die Seite unverändert aus
  `features` rendern — Karten aus `null` als „—“ mit Hinweis, kein Absturz. (← PM131-10) Beweis: Spec.
- **AC-P131-19:** Wenn die Sonde eine unbekannte oder leere Antwort erhält, dann muss sie die Fähigkeit
  mit `false` und einem Hinweis mit dem Namen der Frage melden, nie werfen und nie raten. (← PM131-9)
  Beweis: `sonde.test.ts` an vier Fixtures.
- **AC-P131-20:** Wenn eine Engine nur Erreichbarkeit meldet (Stufe 3), dann muss die Seite Zustand und
  Modellname zeigen und für jede fehlende Gruppe den Grund nennen. Beweis: Tracker-Test, Spec.
- **AC-P131-21:** Wenn die Engine einen Token-Zähler meldet (`loom_serve_model_output_tokens_total`),
  dann muss die Seite „tok/s“ aus Zähler-Deltas zeigen — Echtzeit über Deltas des Pools, Fenster im Hub —
  und die Zahl nicht „Stücke/s“ nennen. (← PM131-1) Beweis: `domain/loom`-Test am Fixture,
  `scripts/evo/server.test.mjs`, Spec.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM131-1 Erfundene Token.** Ein Proxy ohne Zähler zählt Stücke, und die Seite schreibt „52 tok/s“,
   obwohl es 52 Stücke waren; oder ein Zähler wird als Token ausgegeben, der keine sind. Die Zahl ist mit
   Halogens tok/s nicht vergleichbar und würde Modelle falsch ordnen. ⇒ Die Einheit kommt aus der Sonde:
   Token-Zähler da → „tok/s“ aus Deltas (AC-P131-21); sonst „Stücke/s“ mit Hinweis, nie „tok/s“
   (AC-P131-5). Für Loom ist der Zähler da (Sonde 29.12.); der Stromzähler bleibt der ehrliche Rückfall.
2. **PM131-2 Der Zähler bremst den Strom.** Ein zweiter Parser oder ein Puffer je Stück verzögert die
   Antwort; die Seite misst ein Tempo, das der Pool selbst verursacht hat (K2). ⇒ Der Zähler arbeitet
   auf den bereits zerlegten Zeilen in `relay()`, ohne zu puffern; Vergleich mit und ohne Zähler
   (AC-P131-7).
3. **PM131-3 Ausfall fällt unter den Tisch.** Der Grafikprozessor resettet, `retire()` räumt den Worker
   weg, und die Seite zeigt unter dem Modellnamen die Werte der letzten Antwort weiter, als liefe sie.
   ⇒ „gesperrt“ mit Grund und Uhrzeit vor dem Räumen, einen Abstand lang; die Antwort als abgebrochen
   (AC-P131-8).
4. **PM131-4 Vermittler als Flasche.** Jeder Abruf der Brücke startet `av-zugang ssh`; bei 2 s Takt
   entsteht ein Dauerlauf auf dem Hub-Rechner, oder der Vermittler drosselt und die Brücke antwortet
   immer langsamer. ⇒ Zwischenspeicher in der Brücke, adaptiv; gemessene Obergrenze (AC-P131-9).
5. **PM131-5 Werte beim Wechsel vertauscht.** Zwischen zwei Abrufen wechselt das Modell (Halogen ↔
   Pool, Qwen4 ↔ Muse); die Seite zeigt die Zahlen des alten unter dem Namen des neuen. ⇒ jede Zahl
   trägt Modell-ID und Uhrzeit des letzten Stücks; ohne Antwort seit Laden ist `live: null` (AC-P131-10).
6. **PM131-6 Brücke als Loch.** `/v1/status` gibt mehr frei als nötig: Modellordner (`dir`), Anschlüsse,
   Prozess-IDs, die Kennung. ⇒ Antwort nur mit IDs, Labels und Zahlen; Test auf Verbote (AC-P131-6).
7. **PM131-7 Zwei Leitungen.** P118 baut `/status` für den Zustand, P131 für die Werte — zwei Formate,
   zwei Pfade, zwei Wahrheiten. ⇒ ein Endpunkt, ein Vertrag, ein ADR; Reihenfolge in T131.1 festgelegt
   (AC-P131-14).
8. **PM131-8 Planungsunsicherheit, kein Störfall.** Ob der Vermittler dem Hub den Pfad `/metrics` von
   Halogen auf dem Evo freigibt, ist aus dem Repo nicht zu sehen (P0041: gesperrte Abfragepfade). Das
   betrifft den Halogen-Chip, nicht die Pool-Modelle. Im Startcheck von T131.1 prüfen; fehlt der Zugang,
   per `hubctl zugang vorschlagen` melden, nicht umgehen.
9. **PM131-9 Kopierte Sonde.** Jede Engine bringt ihre eigene Frage-Logik mit; drei Sonden driften
   auseinander und bewerten dieselbe Antwort verschieden. ⇒ ein Fragekatalog im Vertrag, eine Bewertung
   im Hub; Fragende liefern nur Rohform (AC-P131-19).
10. **PM131-10 Der Zweig kommt zurück.** Jemand verzweigt im Tracker oder in der Seite doch auf die Art
    („nur schnell für vLLM“), und die Grenze ist weg, ohne dass es auffällt. ⇒ Wächter: Test-Adapter
    über die Registry, Spec mit unbekannter Art, `check:arch`-Regel gegen `kind ===` (AC-P131-16,
    AC-P131-18).
11. **PM131-11 Offene Art als Loch.** `kind` ohne Enum nimmt jeden Text; ein Tippfehler in der
    Konfiguration ergibt eine stille Quelle ohne Adapter und ohne Werte. ⇒ Startfehler, der die
    bekannten Arten nennt (AC-P131-17).

## 7. Definition of Done

Tests, Lint und Typecheck grün; jede neue Fläche und jeder Ablauf hat eine Spec in `e2e/specs/`;
`npm run gate` lokal grün; der GitHub-Actions-Lauf (`verify`, `e2e`) auf dem Abschluss-PR grün. Rote CI
nur wegen der Umgebung wird benannt, nie als Pass gezählt ([docs/testing-e2e.md](../../docs/testing-e2e.md)).

Erreichbarkeit: Die Chips sind Teil der Inferenz-Seite, ohne neue Route; das Funktionsinventar nennt
sie. Die Checkliste „Neue Engine anbinden“ steht in der Doku, und der Wächter aus §3.2 Regel 5 ist Teil
von `check:arch`. Der Ablauf ist am Evo mit mindestens zwei Modellen belegt (AC-P131-15), nicht nur an
der Attrappe. Das ADR ist angenommen oder beim Menschen zur Annahme offen gelegt. Die Menschen-Abnahme
am Handy ist in [P000](../EPIC-000-testsuite-fuer-menschen.md) eingetragen (T000.92).

**Stand der DoD beim Abschluss (1.1.2027):** Zwei Punkte sind nicht wörtlich erfüllt und hier benannt,
nicht umgedeutet. (1) Der Wächter steht seit T131.2 als Vitest-Test `grenze.test.ts` im Feature, nicht in
`check:arch` — depcruise kennt keine Textregel; die Metrik in `check-architektur.mjs` folgt mit BUG-0523
(AC-P131-16 🟡, AI-P131-1). (2) `npm run gate` wurde für den Abschluss nicht gefahren: Breite lokale Läufe
sind seit dem 16.11.2026 nur auf ausdrücklichen Auftrag (AGENTS.md); an ihre Stelle traten die gezielten
Gates je PR (Tests der geänderten Verhaltensweise, Lint, Typecheck) und `verify` auf jedem der 14 PRs.
Der Abschluss-PR ändert nur Dokumentation.

## Retro (1.1.2027)

Zeitraum 29.12.2026 – 1.1.2027 · 51 Commits auf `main`, 14 PRs (#2022, #2024, #2026, #2027, #2028, #2030,
#2032, #2035, #2037, #2051, #2053, #2054, #2120, #2122) · Abgleich gegen die 21 ACs, die elf Premortem-Risiken
und den Git-Verlauf. Während der Phase entstandene und behobene Defekte: BUG-0520, BUG-0521; offen: BUG-0522,
BUG-0523.

### AK-Matrix

```text
AC-P131-1:  🟢 — Beleg: Startvermerk T131.3 oben (29.12., 12:29–12:30 UTC, Befehl je Frage); sim/P0059 V1
AC-P131-2:  🟢 — Beleg: e2e/specs/inferenz-pool-echtzeit.spec.ts Fall 1; Live 1.1.: output/p131/01 (sechs Chips)
AC-P131-3:  🟢 — Beleg: Spec Fall 2; Live 1.1.: Messlauf 2027-01-01-p131-live-in-der-app.md (je Modell zehn
                        Decode-Werte, „Laufzeit 2,5 s → 28,5 s“, „belegt 7,4 / 21,8 GiB“)
AC-P131-4:  🟢 — Beleg: scripts/evo/server.test.mjs „Stromzähler“; Spec; Live 1.1.: Protokollzeilen je Modell
AC-P131-5:  🟢 — Beleg: apps/hub/test/features/inference/pool-adapter.test.ts „Stücke/s stehen nie im Feld
                        decodeTokS“; server.test.mjs „prove() ohne usage“
AC-P131-6:  🟢 — Beleg: packages/contracts/test/inference/pool.test.ts (4 865 Byte); bridge.test.mjs Verbote
AC-P131-7:  🟢 — Beleg: server.test.mjs „Durchsatz mit und ohne Zähler“; Messlauf 2026-12-29-p131-stromzaehler.md
AC-P131-8:  🟢 — Beleg: server.test.mjs „Ausfall mitten in der Antwort“
AC-P131-9:  🟢 — Beleg: bridge.test.mjs „adaptiver Takt gezählt“
AC-P131-10: 🟢 — Beleg: pool-adapter.test.ts (nicht geladen: kein Live-Wert); Live 1.1.: ungeladene Modelle
                        decodeTokS null, geladene mit „seit 07:38:16 UTC“
AC-P131-11: 🟢 — Beleg: apps/hub/test/features/inference/routes.test.ts; Spec Fall 4; Live 1.1.: Halogen-Chip
                        „nicht erreichbar“, Evo-Chips grün
AC-P131-12: 🟢 — Beleg: Recovery-Test im Tracker-Store (pool-adapter.test.ts); Live 1.1.: der frische Hub des
                        zweiten Laufs zeigt die Zeilen des ersten aus der Tafel
AC-P131-13: 🟢 — Beleg: Spec Fall 4 (letzter Stand bleibt); am Gerät: P000 T000.92
AC-P131-14: 🟢 — Beleg: Contracttest pool.test.ts (ein Feld trägt Zustand und Zahlen); ein Endpunkt
                        (`GET /v1/status`, bridge.mjs); ADR-0184 §8. P118 selbst ist nicht umgesetzt — der
                        zweite Teil der Bedingung prüft P118 bei seinem Abschluss.
AC-P131-15: 🟢 — Beleg: Messlauf 2027-01-01-p131-live-in-der-app.md (zwei Modelle, echter Strom, Screenshots)
AC-P131-16: 🟡 — Beleg: grenze.test.ts (Test-Adapter `testart` über die Registry; Wächter gegen `kind ===`).
                        Die Regel steht als Vitest-Test im Feature, nicht als Metrik in check:architektur
                        (Abweichung T131.2, sim/P0058) — AI-P131-1.
AC-P131-17: 🟢 — Beleg: grenze.test.ts (Startfehler `halgon` nennt die bekannten Arten)
AC-P131-18: 🟢 — Beleg: Spec Fall 5 (Art `xyz` rendert); routes.test.ts (`xyz` → 200)
AC-P131-19: 🟢 — Beleg: packages/contracts/test/inference/sonde.test.ts 9/9
AC-P131-20: 🟢 — Beleg: pool-adapter.test.ts „nicht geladen braucht nur den Listen-Abruf“; Spec Fall 1
AC-P131-21: 🟢 — Beleg: pool-adapter.test.ts (tok/s aus Zählern); server.test.mjs „Metrik-Leser“; Spec Fall 2;
                        Live 1.1.: „34,0 tok/s“ … (Messlauf)
```

20 🟢 · 1 🟡 · 0 🔴 · 0 ⚪

### Premortem

Keines der elf Risiken trat ein. Vier verdienen einen Satz:

- **PM131-1 (erfundene Token):** Die Sonde vor dem Bau widerlegte die Annahme „loom-serve meldet keine
  Metrik“ (sim/P0059 V1) — daraus wurde Stufe 1 für Loom und „tok/s“ aus Zählern (AC-P131-21).
- **PM131-4 (Vermittler als Flasche):** In Attrappe und Test-Hub eingetreten nicht (≤ 60 Aufrufe je Minute,
  bridge.test.mjs). Am Live-Hub nicht gemessen — dort fehlt der `pool`-Eintrag noch (T000.92).
- **PM131-7 (zwei Leitungen):** Nicht eingetreten; P118 ist am 31.12. auf diese Leitung abgeglichen (#2100).
- **PM131-8 (Zugang des Vermittlers zu Halogens `/metrics`):** Kein Störfall, aber auch nicht erledigt: Am
  Hub-Rechner antwortet auf 18099 nichts (Halogen-Units am Evo seit 31.12. inaktiv), der Halogen-Chip steht
  deshalb auf „nicht erreichbar“. Gehört zu P0071, nicht zu diesem Epic.

### Erkenntnisse

1. **Die Sonde am echten Gerät vor dem Bau hat die Planung korrigiert.** Beleg: sim/P0059 V1 (Hypothese
   widerlegt am 29.12.), danach §3.5/§3.6 und AC-P131-21 umgeschrieben.
2. **Der Live-Nachweis in der App fand zwei Defekte, die Attrappe und Tests nicht sahen.** Beleg:
   BUG-0520 — bridge.test.mjs deckte den Fall, prüfte aber nur die Zeilen, nicht den Medientyp; BUG-0521 —
   „belegt 0,0 GiB“ stand nur im Bild. Lehre: Vorwärmen über die echte Hub-Route und der Zustand „lädt“
   gehören in jeden Live-Nachweis (Nachtrag im Skill `hub-neustart-live`).
3. **„Gemergt“ ist nicht „live“, und Epic-Notizen dazu altern.** Beleg: Die Notiz „Live-Hub steht vor
   T131.2–T131.8“ war am 1.1. falsch — `/api/health` zeigte `a70167f7` mit dem ganzen Code; der Rollout von
   `main` hängt weiter an fremder uncommitteter Arbeit im Live-Checkout (12 Dateien seit 30.12.). Lehre: Den
   Stand des Live-Hubs aus `/api/health` lesen, nicht aus Notizen.
4. **K7 hielt nebenbei.** Beleg: Der zweite Lauf startete einen frischen Hub mit leerem Store und zeigte die
   Protokollzeilen des ersten Laufs aus der Tafel des Pools (AC-P131-12).
5. **Der Wächter für die Grenze steht am falschen Ort für die DoD.** Beleg: T131.2-Abweichung, sim/P0058:
   `check:arch` ist depcruise und kennt keine Textregel; `check-architektur.mjs` braucht Kreuzfreigabe.

### Action Items

```text
AI-P131-1: Wächter „kein kind === außerhalb der Registry, kein kind in features/statistics außer
           aimetrics“ als Metrik in check:architektur.mjs nachziehen (oder die DoD-Formel anpassen)
           — zurück als: Bug BUG-0523
AI-P131-2: Live-Hub: pool-Eintrag in die Live-Konfiguration, Hub-Neustart, Ausliefern der Korrekturen
           BUG-0520/0521 an Brücke und Pool (install.sh), dann Sichtprüfung am Handy
           — zurück als: P000 T000.92 (Freigabe der Entwicklerin; am 1.1. erfragt, nicht entschieden)
AI-P131-3: Laden-Zeichen am Chip (⟳) am Handy prüfen, bei Ersatzzeichen durch ein Zeichen aus den
           geladenen Schriften oder ein Icon ersetzen — zurück als: Bug BUG-0522
AI-P131-4: Nachweis am echten Evo ohne Anfassen des Live-Hubs: Test-Hub aus dem E2E-Werkzeug gegen die
           echte Brücke — zurück als: Nachtrag in .claude/skills/hub-neustart-live/references/betrieb.md
```
