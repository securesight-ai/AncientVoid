---
id: P0090
title: Live-Nachweis in der App fehlt: der Live-Hub hat keinen pool-Eintrag, Nachweis am Test-Hub gegen das echte Evo
status: solved
area: evo
opened: 2027-01-01
updated: 2027-01-01
models: [GLM-5.4]
adr: []
skills: [hub-neustart-live]
superseded_by:
---

# P0090: Live-Nachweis in der App fehlt: der Live-Hub hat keinen pool-Eintrag, Nachweis am Test-Hub gegen das echte Evo

**Suspected cause:** Kein Code fehlt, nur ein Konfigurationseintrag — und eine überholte Standaussage. Der Live-Hub läuft seit
29.12.2026, 23:42 UTC auf `a70167f77` (#2060); das ist **nach** den Merges von T131.2–T131.8 (Dateigeschichte im Live-Checkout:
`pool-adapter.ts` aus `b9c7ec091`, `InferencePage.tsx` aus `9359b0c5e`, Brücke aus `1df12bb0a`; `InferencePage.tsx` und der ganze
Inferenz-Code von Hub, Vertrag und Seite sind zwischen `a70167f77` und `main 393fa4e3b` identisch, nur `scripts/evo/{catalog,
install.sh}` und zwei Tests weichen ab). Die Epic-Notiz „Der Live-Hub steht noch vor T131.2–T131.8 — Rollout blockiert“ und der
Schluss des Messlaufs 29.12. stimmten damit nicht mehr. Was wirklich fehlt: `inference.engines` der Live-Konfiguration
(`hub.config.json` im Wurzelverzeichnis des Haupt-Checkouts) nennt nur `evox2-halogen`, keinen Eintrag mit `kind: "pool"`; und der
Nachweis „in der App“ wurde nie als Screenshot der Seite erbracht, nur an der Brücke (`sim/P0059` V2). Ist das richtig, zeigt
derselbe Code am Test-Hub mit `pool`-Eintrag die Modelle des Evo live, ohne dass der Live-Hub angefasst werden muss.

## Attempts

- V1 2027-01-01 (EPIC-P131 T131.9, AC-P131-15: Nachweis in der App am echten Evo; zwei Läufe)
  - **Context:** GLM-5.4 in OpenCode; Session-Worktree auf `main` (`393fa4e3b`, später `6b2ae5c44`; `npm ci` frisch);
    E2E-Werkzeug des Repos (`e2e/support/hub.ts`: echter Hub-Prozess aus `apps/hub/src/main.ts`, eigener Datenordner, eigenes
    Token, PWA aus `apps/pwa/dist-e2e` — nicht das Live-Verzeichnis); Playwright Chromium, Projekt „mobile“, 390×844. Evo: EVO-X2,
    vor Lauf 1 kein `loom-serve`-Prozess, alle fünf Katalogmodelle „verfügbar“ (`GET /v1/status` an der Brücke). Brücke
    `ancientvoid-evo` auf `127.0.0.1:18340` am Hub-Rechner (Stand `1df12bb0a`), Kennung öffentlich (`ancientvoid-local`). Live-Hub
    lief während beider Läufe unberührt weiter (`a70167f7`, `runtimeDirty: true` wegen fremder uncommitteter Studio-Arbeit, 12
    Dateien seit 30.12.).
  - **Change:** Wegwerf-Spec (nicht committet) mit `hubOptions.inference.engines` = Live-Halogen-Eintrag unverändert
    (`evox2-halogen`, `http://127.0.0.1:18099/metrics`) **plus** `{ id: "evo", kind: "pool", url: "http://127.0.0.1:18340",
    label: "Evo" }` — genau der Eintrag, den T131.9 für die Live-Konfiguration vorsieht; `intervalSec: 1`. Ablauf: Seite
    Statistik → Inferenz öffnen, Gemma 4 12B und Muse Glimmer 1.5 30B über die **Hub-Route** `POST /api/inference/evo`
    vorwärmen (derselbe Weg wie die Oberfläche), dann zwei Antworten zugleich über die Brücke (`POST /v1/chat/completions`,
    Strom, `max_tokens` 900, nur explizite Pool-IDs — nie `laufend` oder die Halogen-ID, die hätte Halogens Units am Evo
    gestartet). Während der Antworten: Screenshots im Wechsel der Chips und je 0,5 s `GET /api/inference/sources` vom Test-Hub
    als Maschinenwerte. Danach Protokoll je Modell. Lauf 2 ergänzte die Karten „Im Moment“ und die Hinweise während der Antwort.
  - **Why:** AC-P131-15 und DoD verlangen den Ablauf am Evo mit mindestens zwei Modellen „in der App“ mit Screenshot; der
    Live-Hub durfte dafür nicht angefasst werden (fremde uncommittete Arbeit im Live-Checkout, Neustart träfe alle Sessions).
  - **Hypothesis:** Mit dem `pool`-Eintrag zeigt die unveränderte Seite die Echtzeitwerte der beiden Modelle aus der echten
    Brücke, und der Tempo-Wert wandert während der Antwort — der fehlende Nachweis war allein der fehlende Konfigurationseintrag.
  - **Expected (before the test):** (1) `GET /api/inference/sources` am Test-Hub führt sechs Quellen: fünf `evo:<Katalog-ID>`
    (Gemma 4 12B, Qwen4 35B A3B, Muse Glimmer 1.5 30B, Inkling 2 Mini, NemoChonk Nano 95B) und `evox2-halogen`; die Seite zeigt
    sechs Chips, ungeladene mit „verfügbar, nicht geladen“. (2) Nach dem Vorwärmen stehen beide Modelle auf „aktiv“ mit
    „belegt … GiB von 24 GiB Plan“, Kaltstart je Modell unter 10 s (29.12. gemessen 3,2–6,0 s). (3) Während der Antworten je
    Modell mindestens drei Abrufe in Folge mit **verschiedenem** `kurz.decodeTokS` (AC-P131-3: Tempo wechselt zwischen zwei
    Abrufen), Werte in 10–150 tok/s (unbekannt im Einzelnen, erste Messung); ungeladene Modelle ohne Tempo (AC-P131-10). (4)
    Danach trägt das Protokoll je Modell mindestens eine Zeile mit Dauer, Zeit bis zum ersten Stück und `output` ≥ 100
    (`usage_strom: ja`, 29.12.), und die Seite nennt die Einheit „tok/s“ (AC-P131-21). (5) Kein unbehandelter Fehler der PWA
    (die Fixture lässt sonst den Test scheitern). (6) Offen, erste Messung: Der Halogen-Eintrag zeigt am Hub-Rechner „nicht
    erreichbar“ (18099 bindet auf dem Evo) — die Seite muss das als Hinweis zeigen, nicht abstürzen.
  - **Result:** **Erwartungen (1)–(6) eingetroffen, mit zwei Befunden außerhalb der Erwartung.** *Lauf 1* (07:38 UTC, Kaltstart):
    (1) sechs Chips ✓. (2) Gemma `verfügbar → lädt (3,5 s) → aktiv`, Muse `lädt (8 s) → aktiv`; Pool-Journal 4 395 ms und
    6 320 ms, belegt 7,4 und 21,8 GiB ✓ — **aber** der erste Vorwärm-Auftrag über die Hub-Route lieferte **503 „Evo-Brücke oder
    Modell nicht verfügbar“**, obwohl das Modell lud (der zweite 200). Ursache gefunden und behoben: Die Brücke hielt Halogen für
    laufend (Merker stimmte seit dem 30.12. nicht mehr; das Unit-Journal am Evo zeigt den letzten Halogen-Stopp am 31.12. 10:33,
    mein Auftrag hat nichts angehalten) und schrieb die Zeile „Halogen wird angehalten“ vor dem Kopf — ohne `Content-Type`, den die
    Hub-Route verlangt (10-Zeilen-Probe: `res.write()` vor `writeHead` → `content-type: null`). → **BUG-0520**, PR #2120
    (Test ohne Fix rot: `expected undefined to be 'application/x-ndjson'`), gemergt. (3) Gemma 52,9 → 56 → 52,3 → 52 → 56 → 36 →
    28 → 31,9 → 32 → 28 → 0 tok/s (6 verschiedene Werte in den Proben), Muse 24 → 13 → 39,3 → 40 → 48 → 32 → 24 → 23,9 → 16 → 24 →
    40,1 → 40 (7) ✓; Ströme 22,4 s / 28,8 s. (4) Protokollzeile Gemma `output 900, decodeTokS 41,1, ttftS 0,234, finish length`;
    Seite „DECODE JETZT 56,0 tok/s“ ✓. (5) kein PWA-Fehler ✓. (6) Halogen-Chip „nicht erreichbar“ mit Satz, Evo-Chips grün ✓.
    **Zweiter Befund im Bild:** „lädt · belegt **0,0 GiB** von 24 GiB Plan“ — die Tafel gab die 0 vor der Messung aus
    (`server.mjs`, Worker entsteht mit `used: 0`) → **BUG-0521**, PR #2122 (rot: `expected { belegt: +0 } to deeply equal
    { belegt: null }`), gemergt. **Dritter Befund im Bild:** das Laden-Zeichen „⟳“ am Chip war ein Ersatzzeichen-Kasten →
    **BUG-0522** (offen; am Handy zu prüfen, P000 T000.92). *Lauf 2* (07:45 UTC, Modelle geladen): Spec 57,3 s **grün** mit allen
    Maschinenprüfungen; Vorwärmen 200/`ready` für beide; Decode auf der Seite Gemma 34,0 → 32,0 → 29,0 → 28,1 → 28,0 → 31,1 →
    27,9 → 32,0 tok/s, Muse 8,0 → 18,0 → 24,0 → 16,0 → 16,1 → 24,0 → 32,0 → 40,0 tok/s (je 10 verschiedene Werte); Hinweis
    „Antwort läuft seit 2,5 s, erstes Stück nach 0,31 s, 19 Stücke“ bis „28,5 s … 222 Stücke“; Karte „Im Moment“: Phase execute,
    läuft parallel 1, Laufzeit 2,5 s; „Daten 2 s alt“; Output gesamt 948 → 1.801 (Gemma) und 903 → 1.737 (Muse); Protokoll
    900 Token / 30,5 tok/s / TTFT 311 ms und 868 / 23,3 / 1,1 s. **Nebenbefund K7:** Der frische Hub von Lauf 2 zeigte in
    „Letzte Anfragen“ auch die Zeilen von Lauf 1 — die Verteilung kommt aus der Tafel des Pools (AC-P131-12).
  - **Decision:** V1 **adopted** — AC-P131-15 ist belegt ([Messlauf](../docs/messlauf/2027-01-01-p131-live-in-der-app.md),
    Beleg im Epic T131.9). Zwei Defekte behoben (BUG-0520 S2, BUG-0521 S4), zwei offen (BUG-0522, BUG-0523 — die Grenzregel
    steht nur als Vitest-Test, nicht in `check:arch`, obwohl die DoD es verlangt). Kein ADR: Die Erkenntnis setzt keine neue
    Regel für Architektur, Werkzeug oder Grenze; sie ist ein Nachtrag im Skill `hub-neustart-live` (Wegwerf-Spec gegen die echte
    Brücke statt Kratz-Hub von Hand, Vorwärmen über die Hub-Route und der Zustand „lädt“ gehören in jeden Live-Nachweis, Stand des
    Live-Hubs aus `/api/health` lesen statt aus Notizen). Der Live-Schritt selbst — `pool`-Eintrag in der Live-Konfiguration und
    Neustart des Live-Hubs — greift in den Produktiv-Hub ein und blieb am 1.1. ohne Entscheidung der Entwicklerin (Frage verworfen);
    er liegt in P000 T000.92.
  - **Evidence:** Messlauf `docs/messlauf/2027-01-01-p131-live-in-der-app.md`; Maschinenwerte und Screenshots im Arbeitsordner der
    Session (`output/p131/`); PR #2120 (`scripts/evo/bridge.test.mjs` 26/26), PR #2122 (`scripts/evo/server.test.mjs` 30/30);
    Pool-Journal 2027-01-01 07:38:12–07:38:23 UTC (`evo ready gemma-4-12b 4395 ms, belegt 7.4 GiB`); `/api/health` des Live-Hubs
    (`runtimeSha a70167f7`, `runtimeDirty: true`); `node scripts/gen-reference.mjs --check` („Referenz ist frisch“).
