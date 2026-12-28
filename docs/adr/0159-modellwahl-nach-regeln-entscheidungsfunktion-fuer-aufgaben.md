# ADR-0159 — Modellwahl nach Regeln: Entscheidungsfunktion für Aufgaben

Status: vorgeschlagen (EPIC-P102 T102.1, 23.12.2026; Go der Entwicklerin bzw. des Entwicklers für Stufe 1 am
23.12.2026; Abnahme ist das Menschen-Gate am Epic-Ende) · Bezug: [EPIC-P102](../../epics/EPIC-P102-routing-loops-swarm-lokal-zuerst.md),
ADR-0004, ADR-0078 (mit Nachträgen), ADR-0140, ADR-0155 (§7), [EPIC-P88](../../epics/EPIC-P88-empfehlungen-routing.md), PRD §8.5.

## Kontext

Leitsatz aus EPIC-P102 §1: **Jede Aufgabe bekommt das günstigste Modell, das sie sicher schafft — lokal zuerst,
und ein Limit ist Eingabe, kein Unfall.** Die Wahl soll nachvollziehbar und begründet sein.

Stand vor diesem ADR, gelesen am 23.12.2026 auf `main` 62595b931:

| Teil | Stand | Folge |
|---|---|---|
| Swarm | Der Koordinator setzt je Aufgabe `adapter` und `model` selbst (`SwarmTaskPlan`, `packages/contracts/src/swarm/swarm.ts`); ein zweiter Dispatch wiederholt dasselbe Modell. | Die Modellwahl ist Freitext im Plan — ohne Regel, Kontingent oder Eskalation. |
| ralph-hub | Agent und Modell stehen beim Start fest (ADR-0140). | Ein Modell für das ganze Epic, obwohl ein Wechsel je Turn billig wäre. |
| Kontingent | `UsageQuota` (ADR-0004) reist auf Events; der Hub hält den letzten Stand je Adapter-Id. | Der Stand existiert, aber niemand entscheidet nach ihm. |
| Lokal | Halogen antwortet `/health` (JSON, mit Slots) und seit Version 0.18 `/metrics` (ADR-0078, Nachträge vom 17.11. und 23.11.2026); der Hub liest beides für die Metrikseite (P59) und die Inferenz-Ansicht (P79). | Der Hub weiß nicht, ob die Lokal-Spur frei ist. |
| securesight-factory | `harness/routing.py` entscheidet produktiv nach Regeln: `risk_floor`, `escalation`, `failover`. | Belegt, dass Regeln allein tragen. Das Repo wird hier nicht geändert. |

Es fehlt **eine** Entscheidungsfunktion, die Swarm, ralph und später P117 (ADR-0155 §7) aufrufen, statt das Modell
vom Koordinator oder vom Start festlegen zu lassen. Dieses ADR legt sie als reine Vertragsfunktionen fest
(Stufe 1, T102.1–T102.3). **Nicht Teil:** der Journal-Speicher (T102.4), Plan-Vertrag und Dispatch des Swarms
(T102.6), ralph (T102.8), die Lokal-Spur (T102.7), Skill-Karten (T102.5), das Router-Modell (T102.10/.11) und der
Modus `aus` | `vorschlagen` | `automatisch` — er steuert, ob eine Entscheidung wirkt, nicht wie sie fällt.

Die Epic-Datei nannte „ADR-0147“. Diese Nummer trägt P104; das Routing-ADR ist 0159.

## Entscheidung

### 1. Eine reine Funktion im Vertrag

`routeTask(task, environment) → Entscheidung`, in `packages/contracts/src/routing/`.

- **Rein:** keine Uhr, kein Zufall, kein I/O; die Eingaben bleiben unverändert; gleiche Eingabe ergibt dieselbe
  Entscheidung. Zeit kommt als Parameter (`now`), nicht aus `Date.now()`.
- **Ort:** der Vertrag, weil drei Verbraucher dieselben Regeln brauchen — ein Hub-Feature (Swarm), ein
  Loop-Paket (ralph-hub) und P117 — und nur `@ancientvoid/contracts` alle erreichen dürfen. Wie
  `harness/gates.ts` ist das reine Politik über Vertragsformen.
- **Geprüft am Eingang und am Ausgang:** Eine ungültige Aufgabe oder Umgebung (unbekannte Klasse, dritte
  Eskalation, Reserve außerhalb 0–1) wirft den Zod-Fehler. Das ist ein Fehler des Aufrufers und wird nie still zu
  einer Entscheidung. Was die Funktion verlässt, entspricht immer `RoutingDecision`.
- **Kein Modellname im Code** (AC-P102-1): Welche Modelle eine Stufe bilden, steht allein in der Policy. Ein
  Wächter liest den Quelltext von `routing/` und schlägt bei einem Modellnamen an, auch im Kommentar.

### 2. Eingabe der Aufgabe

`RoutingTask` — strict, jedes Feld Pflicht:

| Feld | Wert | Bedeutung |
|---|---|---|
| `class` | `easy` \| `medium` \| `hard` \| `design` | Aufgabenklasse (P87) |
| `risks` | Teilmenge von `safety` \| `write-path` \| `contract` \| `design` | Risiko der Aufgabe |
| `check` | Prüfbefehl oder `null` | Maschinelle Prüfung; ohne gilt mindestens G |
| `skills` | Liste von Skill-Namen | Skill-Karten (T102.5) — hier nur geführt, nicht entschieden |
| `classOrigin` | `note` \| `coordinator` \| `rule` \| `router` | Herkunft der Klasse; steht im Grund |
| `escalations` | 0, 1 oder 2 | Bisherige Eskalationen dieser Aufgabe (Regel 4) |

### 3. Stufen sind Level

`L` lokal, `G` günstig in der Cloud, `S` stark — aufsteigend (`ROUTING_TIERS`, Level 0, 1, 2). Die Regeln rechnen
mit dem Level, nicht mit dem Zeichen. Anbieter- und Modellnamen in einer Stufe nennt nur die Policy.

### 4. Regeln, in dieser Reihenfolge

1. **Boden aus Klasse und Risiko.** `easy` → L, `medium` → G, `hard` und `design` → S. Risiko `safety` oder
   `write-path` hebt mindestens auf S (übernommen aus securesight-factory `harness/routing.py`, Regel
   `risk_floor`). Ohne `check` gilt mindestens G — nie L. Die Gründe nennen nur Hebel, die den Boden wirklich
   heben: Ein Risiko, das an einer Klasse mit Boden S nichts ändert, steht nicht im Grund.
2. **Kandidaten:** Allowlist ∩ Stufe ≥ Boden ∩ verfügbar. Je Kandidat prüft die Funktion in genau dieser
   Reihenfolge — Boden, Allowlist, Verfügbarkeit — und der erste zutreffende Grund ist der entscheidende.
   *Verfügbar* heißt `free`, oder `scarce` mit Stufe ≥ `minTier`. Ein Adapter ohne Verfügbarkeitseintrag gilt
   als unbekannt und nie als frei.
3. **Reihenfolge:** Die niedrigste zulässige Stufe gewinnt; deshalb gewinnt L immer, wenn L zulässig und frei
   ist (Grund `local_first`). In einer Stufe gewinnt der Anbieter mit der größten Restreserve, bei Gleichstand
   der mit weniger laufenden Dispatches, dann die Reihenfolge der Policy (übernommen aus
   securesight-factory `harness/routing.py`, Regel `failover`). Eine **unbekannte** Reserve steht hinter jeder
   bekannten.
4. **Eskalation** (übernommen aus securesight-factory `harness/routing.py`, Regel `escalation`): Jede
   Eskalation hebt den Boden eine Stufe, höchstens bis S, höchstens zweimal je Aufgabe. Zwei Eskalationen enden
   für jede Klasse bei S. Die Zahl führt der Aufrufer.
5. **Ergebnis:** siehe unten. Leere Kandidatenmenge ⇒ `blocked`. Es gibt **keinen stillen Rückfall** auf einen
   anderen Anbieter (Factory REQ-2201): Außerhalb von Allowlist, Stufe und Verfügbarkeit wird nichts gesucht.

### 5. Ergebnis

`RoutingDecision` ist eine diskriminierte Union mit `outcome`:

```text
routed   { outcome, adapter, model, tier, floor, reasons[], candidates[], excluded[{ candidate, reason }] }
blocked  { outcome, floor, reasons[], candidates: [], excluded[{ candidate, reason }] }
```

- `floor` ist der Boden nach Regel 1 und Eskalation; er steht auch bei `blocked`, damit das Journal sagt, was
  gefehlt hat.
- `reasons[]` führt jeden Grund als `{ code, text }`: einen stabilen Code für Maschinen (Journal, Export als
  Router-Datensatz in T102.4) und einen Satz für Menschen. Bei `routed` stehen zuerst die Hebel des Bodens,
   dann die Eskalation, dann Stufe und Reihenfolge.
- `candidates[]` sind die zulässigen Kandidaten in bevorzugter Reihenfolge, der Gewinner zuerst.
- `excluded[]` führt jeden Kandidaten, der nicht gewählt wurde, mit seinem entscheidenden Grund.
- `blocked.reasons` nennt die **Ursachen**: alle Ausschlüsse außer denen unter dem Boden — die trifft jede
  Aufgabe. Steht in Policy und Allowlist nichts auf dem Boden, sind genau sie der Grund.

### 6. Verfügbarkeit ist Eingabe

`routeTask` liest die Verfügbarkeit, sie entsteht außerhalb der Entscheidung. `ProviderAvailability` je
Adapter-Id ist eine diskriminierte Union mit `state` und trägt immer `reserve` (0–1, `null` = unbekannt) und
`running` (laufende Dispatches):

| `state` | Bedeutung | zusätzliche Felder |
|---|---|---|
| `free` | nimmt Aufgaben jeder Stufe an | — |
| `scarce` | knapp: nur noch Stufen ab `minTier` — die Reserve bleibt Planung und Review | `minTier`, `reason` |
| `excluded` | nimmt nichts an | `reason`, `until` (ISO-8601, `null` = keine Zeit gemeldet oder keine Frist) |

**Anbieter ist die Adapter-Id** (`Adapter.id`). Der Hub führt den Kontingent-Stand bereits je Adapter-Id
(ADR-0004); eine zweite Anbieter-Kennung würde zwei Wahrheiten schaffen.

Die Ableitung aus Beobachtungen ist rein (`cloudAvailability`, `localAvailability`); `collectAvailability` ruft
über einen **injizierten** Fetcher ab (`RoutingFetch`, gebunden in der Composition, N26) und füttert sie. Zeit
kommt als Parameter, Zeitgrenzen setzt die Bindung des Fetchers. Die Reihenfolge der Zeilen ist die Stärke der
Sperre — was weiter oben steht, heißt im Grund:

| Quelle | Beobachtung | Zustand | Grund (`code`) |
|---|---|---|---|
| Cloud | 429 mit gemeldetem Reset in der Zukunft | `excluded` bis Reset | `rate_limited`, Zeit im Grund |
| Cloud | 429 ohne lesbaren Reset, so frisch wie ein Kontingent-Stand (≤ 30 min) | `excluded` bis Antwort + 30 min | `rate_limited` |
| Cloud | höchster Fensterverbrauch ≥ 95 % | `excluded` bis zum spätesten Reset der erschöpften Fenster | `quota_exhausted`, Zeit im Grund |
| Cloud | laufende Dispatches ≥ Parallelität | `excluded` | `parallelism_limit` |
| Cloud | Stand fehlt oder ist älter als 30 min | `scarce` ab S, Reserve unbekannt | `quota_unknown` „Stand unbekannt“ |
| Cloud | höchster Fensterverbrauch ≥ 70 % | `scarce` ab S | `quota_scarce` |
| Cloud | sonst | `free`, Reserve = 1 − höchster Verbrauch | — |
| Lokal | Messserie aktiv | `excluded` | `measurement_lock` |
| Lokal | `/health` nicht erreichbar oder kein 2xx | `excluded` | `tunnel_down` „nicht verfügbar (Tunnel)“ |
| Lokal | `/health` unlesbar oder nicht `status: "ok"` | `excluded` | `local_unhealthy` |
| Lokal | Slotzahl oder Belegung unbekannt | `excluded` | `slot_unknown` |
| Lokal | belegte Slots ≥ Slots | `excluded` | `local_busy` |
| Lokal | laufende Dispatches ≥ Parallelität | `excluded` | `parallelism_limit` |
| Lokal | sonst | `free`, Reserve unbekannt | — |

- **Unbekannt ist nie frei** (AC-P102-14, ← PM102-2): Ein fehlender oder veralteter Stand wird wie „≥ 70 %“
  behandelt und im Grund gesagt, auch wenn der alte Wert niedrig war.
- **Cloud** liest den bestehenden `UsageQuota`-Vertrag (ADR-0004): `windows[]` mit `utilization` und `resetsAt`.
  Es zählt das vollste Fenster. Verbrauch über 1,0 (live erfasst: 1,03) ist erschöpft.
- **Lokal** ist frei, wenn `/health` grün ist (`status: "ok"`) **und** in `/metrics` ein Slot frei ist: weniger
  belegte Slots (`llamacpp:requests_processing`) als `slots`. Die Slotzahl kommt aus `/health`, die Belegung aus
  `/metrics`. Fehlt eine von beiden, bleibt die Belegung unbekannt — nicht 0.
- **Tunnel gefallen** (AC-P102-15, Verfügbarkeits-Teil, ← PM102-3): L ist „nicht verfügbar (Tunnel)“. Das ist
  ein Zustand des Anbieters, kein Fehler des Laufs; der Sammler liefert ein Ergebnis und wirft nicht. Was mit
  einer laufenden L-Aufgabe geschieht, entscheidet T102.7.
- **Parallelität** je Anbieter aus der Policy, Vorgabe 1. Sie gilt zusätzlich zu den Slots der Engine: Bei
  Parallelität 1 belegt ein laufender Dispatch den lokalen Anbieter, auch wenn die Engine noch einen Slot hat.

### 7. Policy

Die Policy ist eine Datei (`RoutingPolicy`, strict) und die einzige Stelle mit Modellnamen:

```text
{ version: 1, thresholds: { quotaScarceAt, quotaExhaustedAt, quotaStaleAfterMin },
  providers: { <adapter-id>: { parallelism, tiers: { L: [], G: [], S: [] } } } }
```

- `thresholds` ist die Vorgabe 0,7 / 0,95 / 30 aus §3.4 des Epics — als Daten, nicht als Code. Fehlt es, gilt
  die Vorgabe; `quotaScarceAt` muss unter `quotaExhaustedAt` liegen.
- `parallelism` ist 1 bis 8, Vorgabe 1 („erhöht wird erst, wenn Messungen es belegen“). Fehlende Stufen sind leer.
- `parseRoutingPolicy` liest eine Policy und wirft bei ungültiger Form `RoutingPolicyError`. `code` nennt die
  verletzte Regel — `invalid_shape`, `threshold_order`, `empty_policy` (kein Anbieter mit Modell) oder
  `duplicate_model` (dieselbe Modell-Id in zwei Stufen eines Anbieters) —, `issues` die Fundstellen in Worten.
  Das Schema allein lehnt dieselben Fälle ab; ein direktes `.parse` umgeht die Regeln nicht.

### 8. Journal-Eintrag (K5, K7)

`RoutingJournalEntry` ist `{ version: 1, at, scope: { kind, id, task }, task, decision }`. `at` und der Bezug
setzt der Aufrufer; `scope.kind` ist ein freies Wort (`swarm`, `loop`, `session`), damit künftige Läufe alte
Leser nicht brechen.

- **K5:** Ein Eintrag muss serialisiert unter 4 KB bleiben. Für die Beispiele unten misst er 1 092 Byte
  (geroutet) und 1 089 Byte (`blocked`). Die Listen sind nicht gedeckelt — ein Kandidat entspricht einem Modell
  der Policy —, deshalb **prüft der Schreiber die Größe vor dem Schreiben** (T102.4). Über 4 KB lagert die
  EventStore einen Eintrag als Blob aus, und `kind` ginge verloren.
- **K7:** Die Funktion ist rein und hält keinen Zustand. Das Journal ist das Einzige, was das Routing dauerhaft
  hat, und es wird woanders geschrieben (T102.4). Aus seinen Zeilen ist jede Entscheidung rekonstruierbar:
  Aufgabe, Boden, Gründe, Kandidaten und Ausschlüsse stehen im Eintrag.

### 9. Namen: Entwurf des Epics → Vertrag

Die Bezeichner sind Englisch wie im übrigen Vertrag; die Gründe sind Sätze für Menschen.

| Entwurf (EPIC-P102 §3.3) | Vertrag |
|---|---|
| `routeTask(task, umgebung)` | `routeTask(task, environment)` |
| `klasse`: `einfach` \| `mittel` \| `schwer` \| `gestaltung` | `class`: `easy` \| `medium` \| `hard` \| `design` |
| `risiko[]`: `sicherheit`, `schreibpfad`, `contract`, `gestaltung` | `risks[]`: `safety`, `write-path`, `contract`, `design` |
| `pruefung` | `check` (Befehl oder `null`) |
| `skills[]` | `skills[]` |
| Herkunft: `vermerk` \| `koordinator` \| `regel` \| `router` | `classOrigin`: `note` \| `coordinator` \| `rule` \| `router` |
| Stufen `L` \| `G` \| `S` | `tier`: `"L"` \| `"G"` \| `"S"` (Level aufsteigend) |
| „der nächste Versuch … eine Stufe höher“ | `escalations`: 0 \| 1 \| 2 |
| Anbieter | Adapter-Id (`Adapter.id`) |
| Allowlist | `environment.allowlist { adapters, models }`; leer erlaubt nichts |
| `{ adapter, model, stufe, grund[] }` | `{ outcome, adapter, model, tier, floor, reasons[] }` |
| `grund[]` | `reasons[]`: `{ code, text }` je Grund |
| `kandidaten[]` | `candidates[]`: `{ adapter, model, tier }`, Gewinner zuerst |
| `ausgeschlossen[{ kandidat, grund }]` | `excluded[]`: `{ candidate, reason }` |
| `blocked` | `outcome: "blocked"` mit `floor`, `reasons[]`, `excluded[]` |

## Beispiele

Alt und neu am selben Weg — eine Aufgabe des Swarms. **Alt:** der Plan legt Adapter und Modell fest (gültig
nach `SwarmTaskPlan`), und zwar auf Stärke, egal wie klein die Aufgabe ist:

```json alt
{ "id": "T3", "title": "README kürzen", "prompt": "…", "adapter": "fixture-cloud-a", "model": "fixture/a-s", "dependsOn": [] }
```

**Neu:** der Plan trägt die Aufgabe (T102.6), und `routeTask` entscheidet. Modell-Ids sind Platzhalter
(`fixture/…`), wie im Prüfprotokoll von P84.

Policy — Katalog ∩ Allowlist, als Datei:

```json policy
{
  "version": 1,
  "providers": {
    "fixture-local": {"parallelism":1,"tiers":{"L":["fixture/local"]}},
    "fixture-cloud-a": {"parallelism":2,"tiers":{"G":["fixture/a-g"],"S":["fixture/a-s"]}},
    "fixture-cloud-b": {"parallelism":2,"tiers":{"G":["fixture/b-g"]}}
  }
}
```

Die Aufgabe und der Rahmen des Laufs (Swarm-Frame, Loop):

```json task
{
  "class": "easy",
  "risks": [],
  "check": "npm run test:fast",
  "skills": ["write-tests"],
  "classOrigin": "note",
  "escalations": 0
}
```

```json allowlist
{
  "adapters": ["fixture-local","fixture-cloud-a"],
  "models": ["fixture/local","fixture/a-g","fixture/a-s"]
}
```

Die Verfügbarkeit, wie `collectAvailability` sie liefert. Der lokale Anbieter ist frei, der eine Cloud-Anbieter
ist knapp (72 %), der andere hat keinen Stand — beides heißt: nur noch Stufe S:

```json availability
{
  "fixture-local": {"state":"free","reserve":null,"running":0},
  "fixture-cloud-a": {
    "state": "scarce",
    "minTier": "S",
    "reason": {
      "code": "quota_scarce",
      "text": "Kontingent 72 % verbraucht: nur noch Stufe S (Reserve für Planung und Review)"
    },
    "reserve": 0.28,
    "running": 1
  },
  "fixture-cloud-b": {
    "state": "scarce",
    "minTier": "S",
    "reason": {
      "code": "quota_unknown",
      "text": "Stand unbekannt (keine Meldung): wie knapp behandelt, nur Stufe S"
    },
    "reserve": null,
    "running": 0
  }
}
```

Die Entscheidung: Boden L, L ist frei, also lokal — die Cloud bleibt für Aufgaben, die sie brauchen:

```json decision
{
  "outcome": "routed",
  "adapter": "fixture-local",
  "model": "fixture/local",
  "tier": "L",
  "floor": "L",
  "reasons": [
    {"code":"class_floor","text":"Klasse einfach ⇒ Boden L"},
    {"code":"class_origin","text":"Klasse aus dem Vermerk im Epic"},
    {"code":"local_first","text":"Lokal zuerst: L ist zulässig und frei"}
  ],
  "candidates": [
    {"adapter":"fixture-local","model":"fixture/local","tier":"L"},
    {"adapter":"fixture-cloud-a","model":"fixture/a-s","tier":"S"}
  ],
  "excluded": [
    {
      "candidate": {"adapter":"fixture-cloud-a","model":"fixture/a-g","tier":"G"},
      "reason": {
        "code": "quota_scarce",
        "text": "Kontingent 72 % verbraucht: nur noch Stufe S (Reserve für Planung und Review)"
      }
    },
    {
      "candidate": {"adapter":"fixture-cloud-b","model":"fixture/b-g","tier":"G"},
      "reason": {"code":"not_allowlisted","text":"Adapter fixture-cloud-b steht nicht im Rahmen des Laufs"}
    }
  ]
}
```

Eine blockierte Entscheidung: eine schwere Aufgabe mit Sicherheitsrisiko und einer Eskalation braucht S; der
Cloud-Anbieter ist erschöpft, und der lokale Anbieter ist rot. Es gibt keinen Rückfall — der Grund sagt, woran:

```json blocked-task
{
  "class": "hard",
  "risks": ["safety"],
  "check": "npm run test:fast",
  "skills": [],
  "classOrigin": "coordinator",
  "escalations": 1
}
```

```json blocked-availability
{
  "fixture-local": {
    "state": "excluded",
    "until": null,
    "reason": {"code":"local_unhealthy","text":"Halogen /health nicht grün (status: error)"},
    "reserve": null,
    "running": 0
  },
  "fixture-cloud-a": {
    "state": "excluded",
    "until": "2026-12-23T18:00:00.000Z",
    "reason": {
      "code": "quota_exhausted",
      "text": "Kontingent 97 % verbraucht: ausgeschlossen bis 2026-12-23T18:00:00.000Z"
    },
    "reserve": 0.03,
    "running": 0
  }
}
```

```json blocked-decision
{
  "outcome": "blocked",
  "floor": "S",
  "reasons": [
    {
      "code": "quota_exhausted",
      "text": "Kontingent 97 % verbraucht: ausgeschlossen bis 2026-12-23T18:00:00.000Z"
    }
  ],
  "candidates": [],
  "excluded": [
    {
      "candidate": {"adapter":"fixture-local","model":"fixture/local","tier":"L"},
      "reason": {"code":"below_floor","text":"Stufe L liegt unter dem Boden S"}
    },
    {
      "candidate": {"adapter":"fixture-cloud-a","model":"fixture/a-g","tier":"G"},
      "reason": {"code":"below_floor","text":"Stufe G liegt unter dem Boden S"}
    },
    {
      "candidate": {"adapter":"fixture-cloud-a","model":"fixture/a-s","tier":"S"},
      "reason": {
        "code": "quota_exhausted",
        "text": "Kontingent 97 % verbraucht: ausgeschlossen bis 2026-12-23T18:00:00.000Z"
      }
    },
    {
      "candidate": {"adapter":"fixture-cloud-b","model":"fixture/b-g","tier":"G"},
      "reason": {"code":"below_floor","text":"Stufe G liegt unter dem Boden S"}
    }
  ]
}
```

(Der rote lokale Anbieter steht hier nicht unter den Ursachen: Für eine Aufgabe mit Boden S konnte er nie
helfen.) Die Blöcke sind ausgeführt: `packages/contracts/test/routing/adr-examples.test.ts` liest sie aus dieser
Datei, und `routeTask` muss die dokumentierte Entscheidung liefern.

## Konsequenzen

- **Vertrag, additiv:** `packages/contracts/src/routing/` ist neu; nichts Bestehendes ändert sich. P117 (T117.18)
  kann die Funktion über einen Port aufrufen, ohne einen zweiten Router zu bauen.
- **Additiv gegenüber dem Entwurf des Epics:** Die Entscheidung trägt `outcome` und `floor`; `blocked` führt
  `excluded[]` und ein leeres `candidates[]`; ein Grund ist `{ code, text }`; die Eskalation kommt als Zahl.
- **Was die Folgeaufgaben übernehmen:** T102.4 schreibt den Journal-Eintrag und prüft vorher die Größe (K5).
  T102.6 und T102.8 übersetzen Swarm-Frame und Loop in die Allowlist — eine leere Allowlist erlaubt nichts, die
  Entscheidung ist dann `blocked` mit Grund. T102.7 liest die Belegungsdatei bzw. die Unit-Liste in `~/AGENTS.md`
  und meldet die Messserie als `MeasurementSeries`. Die Composition bindet den Fetcher mit Zeitgrenze.
- **Bewusst eng:** Die Belegung der Slots kommt nur aus `/metrics`. Hinter einem Gateway, das den Pfad nicht
  durchreicht (ADR-0078, Nachtrag 17.11.2026), bleibt L gesperrt mit dem Grund „Belegung unbekannt“ — das kostet
  Cloud-Tokens, nicht Sicherheit. Ein Rückfall auf `in_flight` aus `/health` wäre ein eigener Nachtrag.
- **Bewusst geordnet:** An der Parallelitätsgrenze nimmt ein Anbieter gar nichts an; sein Grund heißt dann
  `parallelism_limit`, auch wenn sein Kontingent-Stand unbekannt ist. Frei ist er so nie (AC-P102-14).
- **Eine 429 ohne Reset** wirkt so lange, wie ein Kontingent-Stand als frisch gilt. Das Epic nennt für diesen
  Fall keine Frist; 30 min ist die Vorgabe der Policy.
- **Ein Wächter gegen Modellnamen** (`no-model-names.test.ts`) liest den Quelltext von `routing/`.
- **Nicht umgesetzt:** der Modus. Er steuert, ob eine Entscheidung wirkt, und gehört zu den Verbrauchern
  (T102.6, T102.8, T102.9).

## Nachtrag 28.12.2026 — Journal und Router-Datensatz (T102.4)

- **Ablage:** `routing/journal.jsonl` unter dem Hub-Datenverzeichnis, nur angehängt. Eine Zeile je Entscheidung
  (`op: "decision"`), eine je Rückmeldung (`op: "feedback"`, die letzte gilt). Die Rückmeldung steht neben dem
  Eintrag aus §8, nicht darin; `RoutingJournalEntry` bleibt unverändert.
- **Zusätzlich je Entscheidung:** Projekt und Aufgabentext (≤ 500 Zeichen) mit Verfasser `human` | `coordinator`.
  Geheimnisse werden vor dem Schreiben entfernt. Eine Zeile über 4 KiB wird abgewiesen (K5).
- **Rechte:** Jedes Merkmal des Datensatzes trägt seine Herkunft (`human`, `rule`, `router`). Vom Koordinator
  Geschriebenes fehlt, bis P89 T89.3 es freigibt, und wird gezählt. Ist der Text oder die Klasse vom Koordinator,
  gilt auch für Risiken, Prüfbefehl und Skills: nicht dabei.
- **Label:** die günstigste Stufe, deren Ergebnis die Prüfung bestand, je Aufgabe über alle Versuche; die
  Merkmale stammen aus dem ersten Versuch. Aufgaben ohne bestandene Prüfung zählt der Export und lässt sie weg.

## Nachtrag 28.12.2026 — Skill-Karten, Skill-Treue, Stichprobe (T102.5)

- **Karten:** `.agents/skills/_routing/einfach.md` und `mittel.md` (Symlink auf den Skill-Ordner). L und G tragen die
  Karte ihrer Klasse samt Dateirahmen und Prüfbefehl; ohne Karte entsteht kein Prompt. S bekommt keine.
- **Treue:** Prüfbefehl nicht gelaufen oder Datei außerhalb des Rahmens zählt wie eine rote Prüfung. Grundlage ist,
  was das Harness beobachtet, nie die Aussage des Modells.
- **Stichprobe:** S prüft jedes L-Ergebnis mit Teständerung und jedes zehnte; die Zählung kommt aus dem Journal.
  Ein verworfenes Ergebnis ist im Router-Datensatz kein Label. Die Rückmeldung trägt `violations` und `sample`.

## Verweise

- [EPIC-P102](../../epics/EPIC-P102-routing-loops-swarm-lokal-zuerst.md) (§3.3 Entscheidungsfunktion, §3.4
  Verfügbarkeit, T102.1–T102.3, AC-P102-1, -2, -3, -14, -15) · Tracker
  [#797](https://github.com/securesight-ai/AncientVoid/issues/797)
- [EPIC-P88](../../epics/EPIC-P88-empfehlungen-routing.md) — Modus und „Kontingentausfall schließt vorübergehend
  aus“ (AC-P88-13)
- [ADR-0004](0004-account-level-usage-quota.md) — `UsageQuota`, Kontingent je Adapter-Id
- [ADR-0078](0078-ki-server-metriken-sampler.md) — Halogen `/health` und `/metrics`, Nachträge 17.11. und
  23.11.2026
- [ADR-0140](0140-loop-agenten-aus-dem-katalog.md) — ralph-hub startet mit festem Modell
- [ADR-0155](0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md) §7 — die Entscheidung kommt aus
  P102 über einen Port
- Herkunft der Regeln: securesight-factory `harness/routing.py` — `risk_floor`, `escalation`, `failover`;
  REQ-2201 (kein stiller Rückfall). Das Repo wird hier nicht geändert.
- Tests: `packages/contracts/test/routing/` — `policy`, `journal`, `no-model-names`, `route-task`,
  `availability`, `adr-examples`
