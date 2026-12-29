# 0184: Inferenz: nur der Adapter kennt seine Engine — Registry, offene Art, eine Sonde, Werte im Stromweg

- **Status:** vorgeschlagen — Go der Entwicklerin für [EPIC-P131](../../epics/active/EPIC-P131-inferenz-alle-lokalen-modelle-echtzeit.md) am 29.12.2026; die Annahme dieses ADRs liegt beim Menschen (Kreuzfreigabe ADRs)
- **Date:** 2026-12-29
- **Evidence:** [P0058](../../sim/P0058-eine-neue-inferenz-engine-braucht.md), [P0059](../../sim/P0059-was-kann-loom-serve-melden.md)
- **Ergänzt:** [ADR-0125](0125-inferenz-token-tempo.md) (Vertrag `inference/`, Seite), [ADR-0023](0023-honest-metrics.md) (`null` ≠ 0), [ADR-0116](0116-pforte-pro-modell-endpoint.md) (Pforte, unverändert), [ADR-0146](0146-feature-schichten-architektur.md) (Schichten)

## Anlass

Die Inferenz-Seite kennt drei Engine-Arten — `strata`, `halogen`, `llamacpp` — und zwar an vier Stellen
im Hub: als geschlossenes Enum im Vertrag (`packages/contracts/src/inference/tempo.ts:14`), noch einmal in
der Konfiguration (`apps/hub/src/features/inference/infrastructure/config.ts:31`), als Verzweigungen im
Tracker (`application/tracker.ts:99, 114, 128–130`) und in `promReading(kind)` (`domain/prom-engines.ts:58,
76, 192`). Die Fähigkeiten einer Engine stehen dort fest eingetragen (`prom-engines.ts:187`), nicht gemessen.
Die Seite hingegen verzweigt nirgends auf die Art; sie rendert aus `features` und den `null`-Blöcken.

Die Modelle des Evo laufen über den Pool (`scripts/evo/server.mjs`) als `loom-serve`. Im Repo las niemand
dessen `/metrics`; der Pool fragt nur `/v1/status` nach der Registrierung (`server.mjs:146–152`), und die
Loom-Raten im Messlauf vom 23.12. kamen von einer äußeren Sonde. Die Planung schloss daraus, die Engine
melde keine Werte. **Die Sonde am 29.12.2026 widerlegte das**
([P0059](../../sim/P0059-was-kann-loom-serve-melden.md)): `/metrics` liefert 36 Familien `loom_serve_*` —
Token-Zähler, Live-Zustand, Anfragen-Zähler, Histogramme für Dauer und Zeit bis zur ersten Ausgabe, KV-Pool;
`/health` antwortet `{"status":"ok"}`; `/cache` fehlt.

## Entscheidung

**1. Grenze für alle Engines.** Nur ein Adapter kennt seine Engine. Schnittstelle `EngineAdapter` in
`application/` (darf HTTP; reine Auswertung bleibt in `domain/`): `art`, `lese(quelle, umgebung) →
EngineReading` (Normalform aus `domain/engine.ts`), optional `aufloesen(quelle) → Quelle[]` für Verbünde
(viele Modelle hinter einem Endpunkt). Eine Registry `art → EngineAdapter` ist die einzige Stelle, an der
Namen vorkommen. Der Tracker führt aus, was der Adapter erklärt (Accept-Kopf, Nebenpfade, Auswertung).

**2. Die Art ist ein offener Name.** `kind` in Vertrag und Konfiguration wird `z.string()` mit der Form
der Quellen-ID (1–32 Zeichen, `[a-z0-9][a-z0-9_-]`). Die bekannten Werte stehen in der Doku. Eine unbekannte
Art ist ein Fehler beim Start, der die bekannten Arten nennt — nie eine stille Quelle ohne Werte (K9).
PWA und Hub werden aus einem Stand ausgeliefert; eine ältere PWA lehnt eine neue Art so ab wie heute ein
neues Enum-Glied.

**3. Die Seite rendert aus `features`, nie aus dem Namen.** `InferenceFeatures` bleibt bei vier Flags
(`perRequest`, `hardware`, `history`, `totals`). Was fehlt, sagen die `null`-Blöcke und die Hinweise
(ADR-0023). Ein Wächter hält die Grenze: kein Vergleich auf `kind` in `features/inference` außerhalb der
Registry und keiner in `features/statistics` außerhalb der `aimetrics`-Quellen.

**4. Die Sonde hat einen Fragekatalog und eine Bewertung.** Der Vertrag nennt die lesenden Fragen an jeden
Endpunkt — `metrics` (`/metrics`), `health` (`/health`), `cache` (`/cache`), `models` (`/v1/models`) und
`usage_strom` (eine Ein-Token-Anfrage mit `stream_options.include_usage`) — und die Rohform ihrer Antwort
(Status, Größe, welche Felder). Die Bewertung `bewerte(roh) → { features, hinweise }` ist eine reine Funktion
im Vertragspaket und liegt genau einmal da. Unbekannte oder leere Antwort: Fähigkeit `false` und ein Hinweis
mit dem Namen der Frage — geworfen wird nicht, geraten nie. Wer fragt, ist egal: der Adapter für direkt
erreichbare Engines, der Pool für Loopback-Engines auf dem Evo (seine `prove()` wird zum Strom mit
`include_usage`). Rohantworten werden nicht gespeichert.

**5. Stufenleiter statt Erfundens.** Der Adapter nimmt die reichste Quelle, die die Sonde belegt, und
kombiniert, wo mehrere da sind: Stufe 1 Engine-eigene Metrik (Prometheus, `/health`, `/cache`), Stufe 2
Stromweg (ein Proxy misst, was er weiterleitet: Zeit bis zum ersten Stück, Tempo, Ausgabe, Dauer,
Parallelität), Stufe 3 Erreichbarkeit (`/v1/models`, Unit, Prozess). Fehlt eine Stufe, bleibt `null`, und die
Seite nennt den Grund.

**6. Die Echtzeitwerte der Pool-Modelle entstehen an zwei Stellen: bei der Engine und im Stromweg.** Der
Pool liest `/metrics` je geladenem Modell auf Loopback des Evo und reicht nur die gebrauchten Zähler, Gauges
und Histogramm-Summen durch — Tempo heißt „tok/s“, weil `output_tokens_total` ein echter Token-Zähler ist;
Live-Zustand, TTFT- und Dauer-Histogramm und KV-Pool kommen dazu. Dazu leitet der Pool jede Antwort weiter
und misst dabei, an den bereits zeilenweise zerlegten Stücken, ohne zu puffern und ohne den Strom zu ändern:
die exakte Zeile je Antwort für Protokoll und Verteilung. Der Stromzähler ist ein eigener Baustein ohne
Abhängigkeit vom Pool. Heißt die Einheit „Stücke/s“, meldet die Engine keinen Token-Zähler
(`server_counters_available 0`) oder der erste Delta steht noch aus — nie heißt sie „tok/s“. Vorlaufraten
bleiben für Pool-Modelle `null`, solange die Sonde keine eigene Vorlaufzeit findet (auf Loom ist die Zeit
bis zum ersten Stück von der Länge unabhängig).
**7. Wiederherstellung (K7).** Die Tafel des Pools ist flüchtig: Nach einem Neustart des Dienstes ist jedes
Modell „verfügbar“, Zähler und Antworten beginnen neu, rekonstruierbar aus der Prozesstabelle. Die
Verteilungen überleben im Hub (`inference-requests.jsonl`, eine Zeile je Antwort mit der Modell-ID als
Quelle). Fällt ein Modell mitten in der Antwort aus, steht „gesperrt“ mit Grund und Uhrzeit in der Tafel,
bevor der Worker daraus geht.

### Fundstellen (Stand `main 94ece09fa`)

| Wo | Heute | Danach |
|---|---|---|
| Registry | `tracker.ts:82` Quellen aus der Konfiguration; `:99, 114, 128–130` Verzweigungen auf die Art | `application/adapters.ts` mit Schnittstelle und Registry; `tracker.ts` ohne Vergleich auf `kind` |
| Pool | `server.mjs:329` `relay()` im Stromweg; `:167` `prove()` als Ein-Token-Anfrage; `:418–436` Socket mit `holders`, `evict`, `warm`, Chat | Stromzähler als eigenes Modul, `prove()` fragt `usage_strom`, `GET /status` mit Tafel und Rohform |
| Brücke | `bridge.mjs:360` Server mit `/v1/models`, `/v1/warm`, `/v1/chat/completions`; `:60` `stream()`, `:114` `ask()` als Vermittler-Aufrufe | `GET /v1/status` hinter denselben drei Bedingungen, Zwischenspeicher mit adaptivelem Nachladen |

## Folgen

- Eine neue Engine ist Adapter + Konfigurationseintrag + Fixture-Test an aufgezeichneten Rohdaten. Vertrag,
  Tracker und Seite bleiben unberührt; die Checkliste steht in `docs/inference-token-tempo.md`.
- Die heutigen drei Adapter werden hinter die Schnittstelle gezogen, ohne Verhalten zu ändern: Die
  bestehenden Tracker-Fälle bleiben ohne geänderte Erwartung grün. Ihre Fähigkeiten werden gemessen, nicht
  behauptet.
- `aimetrics` (P59) hat dieselbe Kopplung (`halogen-health.ts`, `halogen-log.ts`) und bleibt unberührt; die
  Registry ist der Anschluss, wenn P59 später dorthin wandert.
- Jeder Abruf der Brücke ist ein Start von `av-zugang ssh`. Die Brücke hält die Tafel vor und holt adaptiv
  nach; die Obergrenze der Vermittler-Aufrufe je Minute ist eine Akzeptanzbedingung des Epics.
- Der Pool-Socket bekommt einen lesenden Pfad, der nur IDs, Labels und Zahlen trägt — keine Pfade,
  Anschlüsse, Prozess-IDs oder Kennungen.
