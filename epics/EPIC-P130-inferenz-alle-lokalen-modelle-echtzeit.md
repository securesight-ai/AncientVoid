# EPIC-P130 — Inferenz-Seite: alle lokalen Modelle erkennen, Echtzeitwerte je Modell

**Status:** Planungsentwurf (Nutzerauftrag 29.12.2026: „Unsere Inferenz-Seite muss auch andere Modelle
außer unserem Halogen erkennen und die Realtime-Werte anzeigen können“). Keine Karte umgesetzt; Umsetzung
beginnt mit dem Go der Entwicklerin. · **Phase:** P130 · **Dauer:** 8 Karten, etwa vier bis fünf
Arbeitstage zuzüglich Messzeit am Evo · **Tracker:** noch keine Issue.
**Abhängigkeit:** keine blockierende Vorgänger-Phase. [P129](EPIC-P129-sessionstart-companions-harnesses.md)
läuft parallel und berührt weder `features/inference` noch `scripts/evo`; das Gating „P129 grün vor P130“
wird mit dem Go der Entwicklerin außer Kraft gesetzt, wie bei P117 und P118. Enger Bezug:
[P118 — Zustand der lokalen Modelle](EPIC-P118-lokale-modelle-zustand.md) teilt mit diesem Epic Quelle,
Brücke und Tracker-Art (§3.7).

Startcheck für die Planung (29.12.2026) auf `main 89a6c3064`:
- Offene PRs gegen `main`: #1994 (Kontingent-Balken, PWA), #1992 (Sessionsteuerung, Hub), #1981
  (Chat-Fläche, PWA), #1984–#1986 (Dependabot). Keiner berührt `apps/hub/src/features/inference`,
  den Inferenz-Teil von `apps/pwa/src/features/statistics` oder `scripts/evo`.
- Worktrees mit Bezug: keiner (`feat/netz-*`, `docs/p102-stand-live`, `ralph_EPIC-P101` arbeiten woanders).
- P118 ist Planungsentwurf ohne umgesetzte Karte. Vor T130.3 ist festzulegen, welches Epic die gemeinsame
  Leitung baut (§3.7); dieses Epic nimmt sie, wenn P118 nicht schon läuft.
- Weg zum Evo: `av-zugang check evo` war am 29.12.2026, 00:31 Uhr in Ordnung (`sim/P0042`); die Brücke auf
  dem Hub-Rechner steht noch auf dem 26.12.2026 (`bash scripts/evo/install.sh` holt sie auf `main`).
- Der Zugang `evo` und die Werte des Evo sind nur über den Vermittler erreichbar; dieser Plan hat nichts
  davon angefasst. Die Sonde in T130.1 ist der erste echte Abruf.

## 1. Ziel

Ich öffne **Statistik → Inferenz** und sehe jedes Modell des Evo — Halogen und die fünf Modelle des Pools
— als eigene Quelle. Für das Modell, das gerade antwortet, sehe ich Tempo, Zeit bis zum ersten Stück,
belegten Grafikspeicher und Dauer **während** die Antwort läuft, nicht erst danach. Für jedes Pool-Modell
sehe ich zudem die letzten Antworten und deren Verteilung, weil der Pool jede Antwort selbst weiterleitet.

Erfolg im [PRD §9](2026-09-12-PRD-Unified-AI-Agent-Command-Center.md) misst sich an flüssigem Verlauf
(K2), kleinen Antworten (K5), Rekonstruktion nach Neustart (K7), sichtbarem Grund statt stillem Versagen
(K9) und Anzeige ohne Netz (K10).

## 2. Scope (In / Out)

| In | Out |
|---|---|
| Chips je Modell des Evo, auch wenn es nicht geladen ist | Start und Stopp eines Modells aus der App (die Wahl lädt, T7.5) |
| Echtzeitwerte während einer Antwort: Tempo, Zeit seit dem ersten Stück, Speicher, laufende Antworten | Gerätewerte des Evo (Auslastung, Strom, Temperatur) — kommen weiter von P81 |
| Letzte 12 Antworten je Pool-Modell mit Zeit bis zum ersten Stück, Dauer, Ende | Qualitäts- oder Benchmarkmessung ([Masterplan](../docs/messlauf/2026-12-19-halobench-evo.md)) |
| Verteilungen (Perzentile) für Pool-Modelle aus der eigenen Historie | Die Frage-Karte (`ModellFrage.tsx`) an Pool-Modelle — eigener Auftrag |
| Eine Leitung: Pool → Brücke → Hub, Zustand **und** Werte in einem Abruf | Weitere Engines (vLLM, Ollama, llama.cpp auf anderem Rechner) — die Leitung ist wiederverwendbar, dieser Epic baut sie nur für den Evo |
| Die Seite sagt, welche Zahl eine Messung ist und welche eine Zählung | Die P59-Seite „KI-Server-Metriken“ (`aimetrics`, Halogen-Log) bleibt, wie sie ist |

## 3. Design-Details

### 3.1 Stand heute (`main 89a6c3064`)

| Wo | Was | Beleg |
|---|---|---|
| Vertrag | Drei Engine-Arten: `strata`, `halogen`, `llamacpp` — keine für den Pool | `packages/contracts/src/inference/tempo.ts:14` |
| Hub-Konfiguration | `kind` auf dieselben drei festgelegt | `apps/hub/src/features/inference/infrastructure/config.ts:31` |
| Tracker | Quellen entstehen einmal aus der Konfiguration und ändern sich nicht mehr | `apps/hub/src/features/inference/application/tracker.ts:82–93` |
| Adapter | Liest Prometheus-Text plus `/health` und `/cache`; der Modellname kommt aus `health.model` | `domain/prom-engines.ts:57–60`, `:163` |
| Pool | Startet `loom-serve` ohne Metrik-Flag; fragt nur `/v1/status` nach der Registrierung; kennt je Modell `busy`, `used` (GiB), `url` | `scripts/evo/server.mjs:146–152`, `:228–237`, `:260` |
| Pool | Sitzt im Stromweg jeder Antwort: `relay()` sieht Anfang, jedes Stück und das Ende | `scripts/evo/server.mjs:329–414` |
| Pool | Socket kennt `holders`, `evict`, `warm` und Chat — keinen Zustands- oder Messpfad | `scripts/evo/server.mjs:416–502` |
| Brücke | Kennt `GET /v1/models`, `POST /v1/warm`, `POST /v1/chat/completions` — nichts zum Lesen | `scripts/evo/bridge.mjs:360–394` |
| Katalog | Fünf Pool-Modelle auf Loopback-Anschlüssen 18341–18346 auf dem Evo, Halogen auf 18099 | `scripts/evo/catalog.mjs:15–127` |
| Messung | `loom-serve` schreibt keine Vorlaufzeiten; die Loom-Raten im Messlauf kamen von einer äußeren Sonde | `docs/messlauf/2026-12-23-evo-modellvergleich-spezial-engines.md:73` |
| Seite | Chips aus der Quellenliste; Halbierung auf 2 s | `InferencePage.tsx:55–64`, `use-inference.ts:7` |

Die Pool-Modelle sind vom Hub-Rechner aus nicht direkt erreichbar: ihre Anschlüsse binden auf Loopback
des Evo. Alles, was die Seite zeigen soll, muss durch den Pool-Socket, die Brücke und den Hub.

### 3.2 Wo die Echtzeitwerte entstehen: im Pool

`loom-serve` meldet nach dem Stand des Repos keine Tempo- oder Zeitwerte, und die Zeit bis zum ersten
Token ist auf Loom bei 643 bis 13.883 Token praktisch konstant bei etwa 1,0 s (Messlauf 23.12., Abschnitt
2.1). Ein Lesen bei der Engine scheidet damit aus, bis die Sonde in T130.1 etwas anderes belegt.

Der Pool leitet jede Antwort weiter und misst dabei. Er ist die einzige Stelle, die gleichzeitig
**Anfang, jedes Stück, Ende, Speicher und Zustand** eines Modells kennt. Je Antwort hält er fest:

| Größe | Herkunft | Bemerkung |
|---|---|---|
| `t0` | Absenden der Anfrage an `loom-serve` | **nach** dem Laden (`acquire`); Ladezeit gehört zum Zustand „lädt“ (P118), nicht zur Antwort |
| `tFirst` | erstes nicht leeres Stück (`delta.content`, `delta.reasoning_content` oder Werkzeugaufruf) | Zeit bis zum ersten Stück = `tFirst − t0` |
| `tEnd`, `dauer` | Ende des Stroms oder Abbruch | |
| `ausgabe` | `usage.completion_tokens`, falls die Engine sie meldet; sonst Zahl der Inhalt-Stücke | nur die Engine-Zahl heißt „Token“ (§3.3) |
| `prompt` | `usage.prompt_tokens`; sonst `null` | |
| `tempo` | Ausgabe seit `tFirst` geteilt durch `tEnd − tFirst` | während der Antwort: bis jetzt |
| `finish` | `finish_reason` aus dem Schluss; `abgebrochen`, `stopp`, `fehler` aus dem Pool | die Regel zur Erkennung des Schlusses steht schon in `relay()` |

**Während** einer Antwort liest `/status` die laufende Zahl: Stücke seit `tFirst` geteilt durch die Zeit
seit `tFirst`. Das ist der Realtime-Wert, den die Seite alle 2 s bekommt.

**Vorlauf bleibt leer.** Auf Loom ist „Prompt-Token geteilt durch Zeit bis zum ersten Stück“ keine
Vorlaufrate — die Zeit ist ja von der Länge unabhängig. `prefillTokS` bleibt für Pool-Modelle `null`,
bis die Sonde eine eigene Vorlaufzeit findet; die Seite zeigt Prompt-Token und Zeit bis zum ersten Stück
getrennt (ADR-0023: nicht gemeldet ist nie 0).

### 3.3 Token oder Stücke — ehrlich benannt

Die Sonde (T130.1) klärt, ob `loom-serve` `usage` im Strom meldet, ob es `stream_options.include_usage`
versteht und ob es `/metrics` oder `/health` bietet. Daraus folgen zwei Fälle:

| Sonde | Pool | Seite |
|---|---|---|
| `usage` vorhanden | Der Pool ergänzt die Anfrage um `stream_options` in `shape()` und lässt den Schluss mit leerem `choices` nicht in die Antwort der Werkzeuge | „tok/s“ |
| keine `usage` | Der Pool zählt Inhalt-Stücke | „Stücke/s“ — nie „tok/s“ |

Ein Stück ist, was das Repo schon für Halogen so nennt („kam 150 s lang kein Textstück von Halogen“,
`docs/local-llm.md`). Die Zahl ist brauchbar, um **Verlauf** zu sehen (schneller, langsamer, hängt),
nicht um Modelle zu vergleichen. Die Seite sagt das in einem Hinweis.

### 3.4 Tafel im Pool und `GET /status`

`server.mjs` hält je Katalogmodell eine Zeile im Speicher: Zustand (aus P118 §3.1: verfügbar, lädt,
aktiv, wartet, gesperrt), Grund und Uhrzeit, `busy`, `used` (GiB), seit Laden gezählte Anfragen und
Ausgabe, die letzten 12 abgeschlossenen Antworten (§3.2) und die laufende Antwort (seit `t0`, seit
`tFirst`, Tempo bis jetzt). `GET /status` am bestehenden Socket liefert alle Zeilen.

Ausfall mitten in der Antwort (Grafikprozessor-Reset, 26.12.2026): `retire()` setzt die Zeile auf
„gesperrt“ mit dem Satz aus `failure()` und der Uhrzeit, **bevor** der Worker aus der Tafel geht, und
hält sie mindestens einen Abstand lang — sonst zeigt die Seite unter dem Namen des Modells die Werte
der letzten Antwort, als liefen sie noch.

Nach einem Neustart des Pool-Dienstes ist jedes Modell „verfügbar“; Zähler und Antworten sind flüchtig
(K7: aus der Prozesstabelle rekonstruierbar, wie P118 §3.2). Die Verteilungen überleben im Hub
(§3.6).

### 3.5 Brücke: ein Lese-Pfad mit Zwischenspeicher

`bridge.mjs` bekommt `GET /v1/status` mit denselben drei Bedingungen wie heute (Loopback, Host,
Kennung, kein Origin). Sie holt die Tafel vom Pool-Socket — **jeder Abruf ist ein Start von
`av-zugang ssh`**. Bei 2 s Takt der Seite wäre das ein Dauerlauf auf dem Hub-Rechner. Deshalb hält die
Brücke die letzte Antwort bereit und holt neu: jede Sekunde, solange ein Modell `busy` ist, sonst alle
zehn Sekunden. Die Antwort trägt das Alter der Tafel; die Seite zeigt es (K10).

Antwort der Brücke: Modell-IDs, Labels, Zustände, Zahlen. Keine Pfade (`dir`), keine Anschlüsse, keine
Prozess-IDs, keine Kennung — bei 12 Modellen unter 4 KB (K5, wie P118 PM118-4). Fehlt der Pool, antwortet
die Brücke 502 mit dem Satz ab „Evo: “ und der Zeile von ssh oder curl (`unreachable()`), wie heute.

### 3.6 Hub: Tracker-Art `pool` mit dynamischen Quellen

Konfiguration: ein Eintrag `{ "id": "evo", "kind": "pool", "url": "http://127.0.0.1:18340", "label": "Evo" }`
neben dem bestehenden Halogen-Eintrag, der unverändert bleibt.

- `domain/pool.ts` (neu) liest die Brücke und legt die Zeilen in der Normalform ab (`engine.ts`);
  fehlende Zahlen sind `null`.
- Der Tracker wandelt einen `pool`-Eintrag in **eine Quelle je Katalogmodell** um, mit fester ID
  `evo:<Katalog-ID>` (stabil für die JSONL-Historie, K7). Ein Modell, das nicht geladen ist, bleibt in
  der Liste mit `status.ok` und ohne `live` — „verfügbar, nicht geladen“, kein Fehler, keine Nullen.
- Jede abgeschlossene Antwort wird mit `source = evo:<Katalog-ID>` in den Request-Store geschrieben;
  `features.perRequest = true` für Pool-Modelle. Damit rechnen Perzentile und Protokoll für sie —
  für Halogen geht das nicht (P79, Premortem 2).
- Bridge weg: alle `evo:*` tragen denselben Fehlersatz mit Zeitpunkt; die Halogen-Quelle bleibt grün.
- Ein eigener `intervalSec` für `pool` (Vorschlag 2 s, wie P118 §3.4); die Brücke drosselt den Vermittler.

### 3.7 Ein Vertrag, eine Leitung — Abstimmung mit P118

P118 plant für den **Zustand** (`/status`, Brücke, Tracker-Art `pool`, optionales Vertragsfeld) genau die
Leitung, die dieses Epic für die **Werte** braucht, und schließt Leistungswerte ausdrücklich aus. Zwei
Leitungsbauten wären doppelte Arbeit mit zwei Formaten (PM130-7). Deshalb:

- Ein Endpunkt (`/status`), ein Vertrag (`InferencePoolStatus` als optionales Feld der Inferenz-Quelle,
  erweitert um die Zahlen aus §3.2), ein ADR.
- T130.1 legt vor T130.3 fest, in welcher Reihenfolge P118 und P130 bauen: P130 die Leitung samt
  Zustandszeilen (die Zeile fällt beim Messen mit an), P118 Karte „Lokale Modelle“ und Zeichen im Dock
  darauf — oder umgekehrt. Die Entscheidung steht im Startvermerk von T130.1.
- Die Änderung am Vertrag (`InferenceEngineKind` um `pool`, neues Feld) braucht das ADR (Regel 1,
  `docs/adr/`, nächste freie Nummer 0179).

### 3.8 PWA

- Chips: je Modell eines, mit Zustandszeichen (P118); Halogen bleibt sein Chip. Nicht geladene Modelle
  sind wählbar und zeigen „verfügbar, nicht geladen“ mit Planwert in GiB statt Karten voller „—“.
- Heldenzeilen für ein Pool-Modell: Tempo (tok/s oder Stücke/s), Zeit bis zum ersten Stück, Ausgabe,
  Anfragen · Wiederverwendung (leer, wo Loom nichts meldet). Unterzeile: Alter der Tafel.
- Kacheln: Laufen (seit `t0`, seit `tFirst`, Tempo bis jetzt, Speicher, freier Speicher), Verteilung,
  Protokoll, Seit Laden. Hardware-Kachel nur mit Speicher; Gerätewerte kommen von P81.
- Der Satz für „keine Quellen“ (`statistics.empty.noEngines`) nennt die Evo-Brücke.
- Ohne Netz bleibt der letzte Stand mit Uhrzeit (K10). Texte de und en; kein fester Text im Markup.

## 4. Aufgaben (Checkliste T130.m)

- [ ] **T130.1** Start, Sonde, ADR (K9, AC1/AC14). Startcheck am Tag des Begins (PRs, Sessions, Stand
  von P118) und Reihenfolgeentscheidung aus §3.7 im Startvermerk. Sonde am Evo über den Vermittler, je
  Frage mit Befehl, Antwort und Uhrzeit hier festgehalten: Hat `loom-serve` `/metrics` oder `/health`?
  Meldet es `usage` im Strom — ohne und mit `stream_options.include_usage`? Nennt `/dev/kfd` den
  Gesamtspeicher? ADR: Werte entstehen im Pool, Vertragserweiterung, Wiederherstellung; drei
  Fundstellen mit Zeile (Pool, Brücke, Tracker).
- [ ] **T130.2** Nach 1, Vertrag (K5, AC6/AC14). `InferenceEngineKind` um `pool`; `InferencePoolStatus`
  mit Zustand, Grund, Zahlen, letzten Antworten (höchstens 12) und laufender Antwort; optionales Feld an
  der Quelle. Contracttest: fehlendes Feld, leere Liste, 12 Modelle unter 4 KB (Brücke) und Snapshot
  unter 12 KB (P79 §Ausstieg 5).
- [ ] **T130.3** Nach 2, Pool (K2/K7, AC3/AC4/AC5/AC7/AC8). Zähler je Antwort in `relay()` an den
  bereits zeilenweise zerlegten Stücken (`toolname.mjs`), ohne zusätzliche Pufferung; Tafel und
  `GET /status`; Ausfall setzt „gesperrt“ vor dem Räumen. `scripts/evo/server.test.mjs` mit Strömen:
  Zeit bis zum ersten Stück, Zählung, Schluss ohne Ende, Abbruch durch die Fahrer, zwei Antworten
  parallel, Durchsatz mit und ohne Zähler.
- [ ] **T130.4** Nach 3, Brücke (K5/K9, AC6/AC9). `GET /v1/status` hinter den drei Bedingungen;
  Zwischenspeicher mit adaptivem Nachladen; Alter der Tafel im Antwortkopf; 502 mit Satz bei fehlendem
  Pool. `scripts/evo/bridge.test.mjs` mit einem Stand-in für `av-zugang`: 403 ohne Kennung und mit
  Origin, Verbote (Pfad, Anschluss, Prozess-ID), Zahl der Vermittler-Aufrufe je Minute unter Last und
  im Leerlauf.
- [ ] **T130.5** Nach 4, Hub (K7/K9, AC10/AC11/AC12). `domain/pool.ts`, dynamische Quellen im Tracker,
  `kind: "pool"` in `config.ts`, Request-Store je Modell-ID. `apps/hub/test/features/inference/
  inference-tracker.test.ts`: drei Modelle, Wechsel lädt → aktiv, Brücke weg → ein Satz für alle `evo:*`
  bei grünem Halogen, Perzentile aus dem Store; `routes.test.ts`: 404 für unbekanntes Modell mit
  `verfuegbare`; Recovery-Test nach Hub-Neustart.
- [ ] **T130.6** Nach 5, PWA (K10, AC2/AC3/AC10/AC13). Chips je Modell, Heldenzeilen, Kacheln, Texte
  de und en, Satz für „keine Quellen“. `e2e/specs/inferenz-pool-echtzeit.spec.ts` mit Brücken-Attrappe
  am Test-Hub: Werte wechseln zwischen zwei Abrufen, ein Modell lädt, ein Modell nicht geladen, Brücke
  weg, Halogen bleibt. `layout.spec.ts` für 390×844 mit sechs Chips.
- [ ] **T130.7** Nach 6, Betrieb und Doku (K9, AC3/AC15). `scripts/evo/install.sh` verteilt Pool und
  Brücke; `docs/local-llm.md` (Karte, Werte, Grenzen „Stücke/s“), `docs/inference-token-tempo.md`
  (Zeile „Pool (`pool`)“ in der Tabelle), `docs/referenz-config.md`, `docs/funktionsinventar.md`.
  Nachweis am Evo: je zwei Modelle eine echte Antwort mit wandernden Werten in der App; Screenshot
  mit Link im Chat, nicht als Pfad.
- [ ] **T130.8** Nach 7, Menschen-Abnahme (K2/K10). Sichtprüfung am Handy — Chips, Werte während einer Antwort, Wechsel des Modells, Alter der Tafel ohne Netz — nach P000 verschoben (Eintrag dort, §3). (T000.90)

Reihenfolge: T130.1 und T130.2 zuerst; T130.3 → T130.4 → T130.5 → T130.6 ist die Kette der Leitung.
T130.7 braucht T130.3–T130.6.

## 5. Acceptance Criteria (AC-P130-k)

- **AC-P130-1:** Wenn die Sonde am Evo gelaufen ist, dann muss dieses Epic je Frage (Metrik-Endpunkt,
  Health, `usage` ohne und mit `stream_options`, Gesamtspeicher) die Antwort mit Befehl und Uhrzeit
  tragen. Beweis: Startvermerk T130.1.
- **AC-P130-2:** Wenn die Brücke den Katalog ausliefert, dann muss die Inferenz-Seite jedes Modell des
  Evo als eigenen Chip zeigen, mit dem Namen aus dem Katalog, auch wenn es nicht geladen ist. Beweis:
  `e2e/specs/inferenz-pool-echtzeit.spec.ts`.
- **AC-P130-3:** Wenn ein Modell des Pools antwortet, dann muss die Seite während der Antwort Tempo,
  Zeit seit dem ersten Stück und belegten Speicher zeigen, und mindestens der Tempo-Wert muss sich
  zwischen zwei Abrufen (2 s) ändern. Beweis: Spec mit Attrappe; Nachweis am Evo (T130.7).
- **AC-P130-4:** Wenn eine Antwort endet, dann muss die Seite für dieses Modell Zeit bis zum ersten
  Stück, Ausgabe und Dauer der letzten 12 Antworten und deren Perzentile zeigen. Beweis:
  `scripts/evo/server.test.mjs`, `inference-tracker.test.ts`, Spec.
- **AC-P130-5:** Wenn die Engine keine `usage` meldet, dann muss die Seite die Zahl als „Stücke/s“
  bezeichnen und darf sie nicht als „tok/s“ ausgeben. (← PM130-1) Beweis: Pool-Test, Spec.
- **AC-P130-6:** Wenn die Brücke die Tafel ausliefert, dann darf die Antwort bei 12 Modellen 4 KB nicht
  überschreiten und keine Pfade, Anschlüsse, Prozess-IDs oder Schlüssel enthalten. (← PM130-6) Beweis:
  `scripts/evo/bridge.test.mjs`, Contracttest.
- **AC-P130-7:** Wenn der Zähler aktiv ist, dann muss die Antwort dasselbe Strombild liefern — gleiche
  Stücke in gleicher Reihenfolge, Zeit bis zum ersten Stück und Durchsatz innerhalb von 5 %.
  (← PM130-2) Beweis: `scripts/evo/server.test.mjs`, Vergleich mit und ohne Zähler.
- **AC-P130-8:** Wenn ein Modell mitten in der Antwort ausfällt, dann muss die Tafel „gesperrt“ mit
  Grund und Uhrzeit mindestens einen Abstand lang melden und die Antwort als abgebrochen führen.
  (← PM130-3) Beweis: `scripts/evo/server.test.mjs`.
- **AC-P130-9:** Wenn die Seite offen ist, dann darf die Brücke höchstens 60 Vermittler-Aufrufe je
  Minute unter Last und 6 im Leerlauf starten. (← PM130-4) Beweis: `scripts/evo/bridge.test.mjs`.
- **AC-P130-10:** Wenn das aktive Modell wechselt, dann muss jede Zahl die Modell-ID und die Uhrzeit des
  letzten Stücks tragen, und ein Modell ohne Antwort seit dem Laden muss `live: null` melden.
  (← PM130-5) Beweis: `inference-tracker.test.ts`, Spec.
- **AC-P130-11:** Wenn die Brücke nicht antwortet, dann müssen die Pool-Chips „nicht erreichbar“ mit
  Zeitpunkt zeigen und die Halogen-Quelle unverändert bleiben. Beweis: `routes.test.ts`, Spec.
- **AC-P130-12:** Wenn der Hub neu startet, dann müssen die Verteilungen der Pool-Modelle aus der
  JSONL-Historie wieder dastehen und die Tafel nach einem Abstand. Beweis: Recovery-Test (Tracker-Store).
- **AC-P130-13:** Wenn die App kein Netz hat, dann muss die Seite den letzten Stand mit Uhrzeit zeigen.
  Beweis: Spec.
- **AC-P130-14:** Wenn P118 und P130 beide umgesetzt sind, dann muss ein Abruf der Brücke Zustand und
  Werte je Modell tragen — es gibt keinen zweiten Lese-Pfad. (← PM130-7) Beweis: Contracttest, ADR.
- **AC-P130-15:** Der Ablauf ist am Evo mit mindestens zwei Modellen belegt, mit Screenshot und Link im
  Chat. Beweis: T130.7.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM130-1 Erfundene Token.** Loom meldet keine `usage`; der Pool zählt Stücke, und die Seite schreibt
   „52 tok/s“, obwohl es 52 Stücke waren. Die Zahl ist mit Halogens tok/s nicht vergleichbar und würde
   Modelle falsch ordnen. ⇒ Sonde zuerst (T130.1); ohne `usage` heißt die Zahl „Stücke/s“, mit Hinweis;
   nie „tok/s“ (AC-P130-5).
2. **PM130-2 Der Zähler bremst den Strom.** Ein zweiter Parser oder ein Puffer je Stück verzögert die
   Antwort; die Seite misst ein Tempo, das der Pool selbst verursacht hat (K2). ⇒ Der Zähler arbeitet
   auf den bereits zerlegten Zeilen in `relay()`, ohne zu puffern; Vergleich mit und ohne Zähler (AC-P130-7).
3. **PM130-3 Ausfall fällt unter den Tisch.** Der Grafikprozessor resettet, `retire()` räumt den Worker
   weg, und die Seite zeigt unter dem Modellnamen die Werte der letzten Antwort weiter, als liefe sie.
   ⇒ „gesperrt“ mit Grund und Uhrzeit vor dem Räumen, einen Abstand lang; die Antwort als abgebrochen
   (AC-P130-8).
4. **PM130-4 Vermittler als Flasche.** Jeder Abruf der Brücke startet `av-zugang ssh`; bei 2 s Takt
   entsteht ein Dauerlauf auf dem Hub-Rechner, oder der Vermittler drosselt und die Brücke antwortet
   immer langsamer. ⇒ Zwischenspeicher in der Brücke, adaptiv; gemessene Obergrenze (AC-P130-9).
5. **PM130-5 Werte beim Wechsel vertauscht.** Zwischen zwei Abrufen wechselt das Modell (Halogen ↔
   Pool, Qwen4 ↔ Muse); die Seite zeigt die Zahlen des alten unter dem Namen des neuen. ⇒ jede Zahl
   trägt Modell-ID und Uhrzeit des letzten Stücks; ohne Antwort seit Laden ist `live: null` (AC-P130-10).
6. **PM130-6 Brücke als Loch.** `/v1/status` gibt mehr frei als nötig: Modellordner (`dir`), Anschlüsse,
   Prozess-IDs, die Kennung. ⇒ Antwort nur mit IDs, Labels und Zahlen; Test auf Verbote (AC-P130-6).
7. **PM130-7 Zwei Leitungen.** P118 baut `/status` für den Zustand, P130 für die Werte — zwei Formate,
   zwei Pfade, zwei Wahrheiten. ⇒ ein Endpunkt, ein Vertrag, ein ADR; Reihenfolge in T130.1 festgelegt
   (AC-P130-14).
8. **PM130-8 Planungsunsicherheit, kein Störfall.** Ob der Vermittler dem Hub den Pfad `/metrics` von
   Halogen auf dem Evo freigibt, ist aus dem Repo nicht zu sehen (P0041: gesperrte Abfragepfade). Das
   betrifft den Halogen-Chip, nicht die Pool-Modelle. Im Startcheck von T130.1 prüfen; fehlt der Zugang,
   per `hubctl zugang vorschlagen` melden, nicht umgehen.

## 7. Definition of Done

Tests, Lint und Typecheck grün; jede neue Fläche und jeder Ablauf hat eine Spec in `e2e/specs/`;
`npm run gate` lokal grün; der GitHub-Actions-Lauf (`verify`, `e2e`) auf dem Abschluss-PR grün. Rote CI
nur wegen der Umgebung wird benannt, nie als Pass gezählt ([docs/testing-e2e.md](../docs/testing-e2e.md)).

Erreichbarkeit: Die Chips sind Teil der Inferenz-Seite, ohne neue Route; das Funktionsinventar nennt
sie. Der Ablauf ist am Evo mit mindestens zwei Modellen belegt (AC-P130-15), nicht nur an der Attrappe.
Das ADR ist angenommen oder beim Menschen zur Annahme offen gelegt. Die Menschen-Abnahme am Handy ist
in [P000](EPIC-000-testsuite-fuer-menschen.md) eingetragen (T000.90).
