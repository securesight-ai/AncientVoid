# EPIC-P102 — Routing für Loops und Swarm: Modell je Aufgabe, lokal zuerst, Kontingent im Blick

**Status:** in Umsetzung (Nutzerauftrag 04.12.2026; Go der Entwicklerin bzw. des Entwicklers für Stufe 1 am 23.12.2026): T102.1–T102.3 Entscheidungskern umgesetzt (23.12.2026, PR #1702), T102.4–T102.9 und Stufe 2 offen · **Phase:** P102 · **Dauer:** Stufe 1 ca. 3 Agenten-Wochen, Spike 1 Woche, Stufe 2 erst nach Go (1–2 Wochen) · **Tracker:** [#797](https://github.com/securesight-ai/AncientVoid/issues/797)
**Abhängigkeit:** keine blockierende. Quer-Epic wie P88 und P89 und zieht **deren Routing-Kern vor**. P102 setzt die Regelstufe aus [P88](EPIC-P88-empfehlungen-routing.md) für Loops und Swarm um (T88.1/T88.3 in schmaler Form, T88.7, T88.8, T88.9, T88.10) und übernimmt aus [P89](EPIC-P89-eigene-kleine-modelle.md) Spur B den Router-Spike (Teil von T89.1) sowie dessen Inferenz (T89.8). Arbeitsmodelle (P89 Spur A) bleiben in P89. Kontingent kommt aus dem bestehenden `UsageQuota`-Contract (ADR-0004); [P95](EPIC-P95-kontingent-und-strom-statusseite.md) verbessert die Quelle, ist aber keine Voraussetzung.

**Startvermerk (04.12.2026):** `main` auf `5083c834`. Offen ist ein PR, #737 (Loop-Panel-Aktivität, BUG-0347–0349). Er berührt das Loop-Panel aus T102.9; dort deshalb auf seinen Merge aufsetzen. Andere laufende Arbeit am Routing gibt es nicht.

**Startvermerk (23.12.2026):** Start von `main` `62595b931` für T102.1–T102.3. Kein anderer PR, Branch oder Session berührt Routing: `gh pr list` zeigt keine offenen PRs, `git ls-remote` keinen Routing-Branch, und die letzten fünf Commits an `packages/contracts/src` gehören zu P122, P100 und P96. Die ADR-Nummer weicht vom Entwurf: 0147 trägt P104, das Routing-ADR ist [ADR-0159](../docs/adr/0159-modellwahl-nach-regeln-entscheidungsfunktion-fuer-aufgaben.md).

## 1. Ziel

Jede Aufgabe eines Loops oder Swarms bekommt das **günstigste Modell, das sie sicher schafft**. Die Wahl ist nachvollziehbar und begründet, und sie lernt aus Ergebnissen. Dabei gilt:

- **Lokal zuerst, und zwar durchgehend:** Das Modell auf evox2 arbeitet, solange es Aufgaben gibt, die es kann. Cloud-Tokens gehen an Aufgaben, die sie brauchen.
- **Limits sind Eingabe, kein Unfall:** Ein knapper Anbieter wird vorher entlastet, ein erschöpfter bis zum Reset ausgeschlossen. Für Planung und Review bleibt eine Reserve.
- **Schwächere Modelle mit Geländer:** Sie bekommen nur Aufgaben mit maschineller Prüfung, eine Skill-Karte und einen engen Dateirahmen.
- **Ein eigenes Router-Modell**, wenn die Daten es tragen. Es **schätzt** die Aufgabenklasse; die Regeln **entscheiden** den Kandidaten. So bleibt das Modell austauschbar und die Sicherheit regelbasiert (Muster Gatekeeper, ADR-0024).
- **Abnahme am echten Projekt:** Die AncientVoid-Homepage (Repo `securesight-ai/AncientVoid-Homepage`, Epics H2–H8) wird mit dem Swarm gebaut und gemessen.

## 2. Scope (In / Out)

### In

- Entscheidungsfunktion für **Aufgaben** (Swarm-Task, ralph-Turn) mit Klasse, Boden, Stufen, Verfügbarkeit, Eskalation und Journal.
- Swarm: Der Koordinator plant Klasse, Risiko, Skills und Prüfbefehl; das Modell vergibt der Hub. Robustes Plan-Lesen. Eskalation beim zweiten Dispatch. 🧍-Zeilen gelten als Menschen-Gate.
- ralph-hub: Modell **je Turn** aus der aktuellen Aufgabenzeile statt einmal beim Start.
- Lokal-Spur: eine Warteschlange, die das lokale Modell stets mit passender Arbeit versorgt, inklusive Begleitarbeit. Sie weicht, wenn die GPU anderweitig gebraucht wird.
- Skill-Karten je Aufgabenklasse und Stufe.
- Sichtbarkeit: Modell, Stufe und Grund je Dispatch und Turn (Swarm-Ansicht, Loop-Panel).
- Router-Spike auf evox2 (Werkzeuge, Basismodelle, Daten, Go/No-go). Bei Go: Router-Modell hinter den Regeln, zuerst im Schattenbetrieb.
- Homepage als Testfall mit Messbericht.

### Out

- Feintuning von **Arbeitsmodellen** (P89 Spur A).
- Empfehlungs-Reiter und Beleglage im UI (P88 T88.2, T88.5, T88.6). P102 schreibt nur die Daten, die diese Teile später lesen.
- Neue Kontingent-Quellen und die Statusseite (P95).
- `securesight-factory`: Ihr Routing (`harness/routing.py`) dient als Vorbild und Datenquelle, wird aber hier nicht geändert.
- Ein Gateway-Produkt wie LiteLLM oder Portkey. Der Hub startet Harness-CLIs, er proxyt keine API-Aufrufe (siehe 3.9).

## 3. Design-Details

### 3.1 Bestand (geprüft 04.12.2026)

| Teil | Stand | Lücke |
|---|---|---|
| **Swarm** (`packages/core/src/modules/swarm/coordinator.ts`, Contract `packages/contracts/src/swarm/swarm.ts`) | Der Koordinator (Standard `hermes`) plant bis zu `maxTasks` Aufgaben und setzt je Aufgabe `adapter` und `model` selbst. Erlaubt ist alles aus `frame.adapters` und der Allowlist `frame.models`; eine leere Liste bedeutet „nur Standardmodell“. Mehr als einen Dispatch je Aufgabe gibt es nur bei `maxDispatchesPerTask`, und auch dann mit **demselben** Adapter und Modell. | Keine Regel, kein Kontingent, keine Eskalation, keine Skills. Die Modellwahl ist ein LLM-Freitext in einem Plan. |
| **Swarm im Betrieb** (`data/swarm/swarms.jsonl`) | Seit der Umbenennung gibt es genau **einen** Lauf, und der war die Homepage (02.12., 21:57). Er endete mit dem Gate `plan_unreadable`: Der Koordinator lieferte einen ` ```swarm `-Block, den der Hub nicht las. Am 03.12. um 14:57 wurde der Lauf abgebrochen. Das Journal schrieb dabei rund 3 600 Zeilen pro Stunde (38 142 Zeilen, 62 MB für einen Lauf); #724 behob das am 03.12. um 12:26. | Plan-Lesen ist der erste Stolperstein. Belastbare Erfahrung mit Swarm-Läufen fehlt. |
| **ralph-hub** (`packages/loops/ralph-hub/src/index.ts`) | Agent und Modell kommen beim Start aus dem Katalog (ADR-0140, T88.8a): `headless.argv` mit `{model}`, und `options.command` steht im Snapshot fest. Jeder Turn ist ein eigener CLI-Prozess. | Ein Modell für das ganze Epic. Ein Wechsel je Turn wäre billig, ist aber nicht vorgesehen. |
| **securesight-factory** (`harness/routing.py`, `policies/modell-routing.json`) | **Produktiv, Heuristik zuerst:** Stufen `einfach`/`mittel`/`planung` (haiku/sonnet/opus bzw. glm-5.3-flash/glm-5.3); `risk_floor` (Sicherheit und Schreibpfad ⇒ planung); `escalation` (eine Stufe je rotem Check, höchstens bis planung); `failover` ab 70 % Kontingent auf zai, `planung` bleibt beim Haupt-Provider; `record()` und Misrouting-Tests. | Fehlende Fitness je Harness×Aufgabe, kein lokaler Anbieter, kein lernendes Modell (eigene CURRENT_STATE). |
| **Lokal (evox2)** | Ryzen AI Max+ 395, 123 GB Unified Memory, gfx1151, llama.cpp über Vulkan. Halogen läuft dauerhaft (:18099, Tunnel nach omarchy), dazu Qwen3-Coder-30B-A3B. Die GPU teilen sich Halogen, ComfyUI und die P84/P87-Messläufe. Seit 20.11. gab es mehrere GPU-Hänger (SDMA/MES), nach denen nur ein Reboot half. | Keine Belegungsabfrage für Routing. Der Hub weiß nicht, ob die Lokal-Spur gerade frei ist. |

**Folgerung:** Das Gerüst ist da (Allowlist, Katalog, headless argv, Dispatches), und die Factory beweist, dass Regeln allein schon tragen. Es fehlt eine **gemeinsame Entscheidungsfunktion**, die Swarm und ralph aufrufen, statt das Modell vom Koordinator oder vom Start festlegen zu lassen.

### 3.2 Bewertung des Nutzerwunsches

| Wunsch | Bewertung | Umsetzung |
|---|---|---|
| Jede Aufgabe bekommt ein Modell nach Komplexität | **Sinnvoll**, aber nicht nur nach Komplexität. Ebenso zählen **Risiko** (Sicherheit, Schreibpfade, Gestaltung) und **Prüfbarkeit**: Ohne maschinelle Prüfung darf ein schwaches Modell nicht arbeiten. | Klasse × Boden × Prüfbarkeit (3.3) |
| Skills für schwächere Modelle | **Sehr sinnvoll.** Das ist der größte Hebel für kleine Modelle (P87-Hypothese). | Skill-Karten (3.6) |
| Verteilung über Provider mit Limits | **Sinnvoll.** Die Factory macht das schon mit Failover bei 70 % und einer Reserve für Planung. | Verfügbarkeit (3.4) |
| Lokales Modell durchgehend nutzen | **Sinnvoll** mit zwei Einschränkungen: Die GPU ist geteilt, und „durchgehend“ darf nicht heißen, dass das lokale Modell Aufgaben über seiner Klasse bekommt. Lösung: eine **arbeitserhaltende** Lokal-Spur und Begleitarbeit, die nie leerläuft. | Lokal-Spur (3.5) |
| Eigenes, feingetuntes Router-Modell | **Sinnvoll, aber nicht als erster Schritt.** Ohne gelabelte Ergebnisse lernt der Router nur Vorurteile. Forschung und Praxis zeigen: Kleine Klassifikatoren (ModernBERT-Klasse) routen schneller und ebenso gut wie LLM-Router; nach Fehlschlägen bringt eine gelernte Wahl zwischen „billig nachbessern“ und „eskalieren“ mehr als eine feste Kaskade (CodeRescue 2026). | Erst Regeln und Journal (Stufe 1), dann der Spike, dann der Router als Klassenschätzer hinter den Regeln (Stufe 2) |
| Homepage per Swarm bauen | **Guter Testfall**: echte Aufgaben, Menschen-Checkpoints, gemischte Klassen (Gerüst, Inhalte, Gestaltung). Die Gestaltungs-Epics (H3, H4, H6) haben jedoch einen **Boden „stark“**, sonst leidet die UI-Qualität. | Testfall (3.10) |

### 3.3 Entscheidungsfunktion (ADR-0159, Contract `packages/contracts/src/routing/`)

Eine **reine Funktion** `routeTask(task, umgebung) → Entscheidung`. Swarm-Coordinator, ralph-hub und später Automationen rufen sie auf.

**Eingabe der Aufgabe:**

- `klasse`: `einfach` (Doku, Suche, Zusammenfassen, kleine Fixes), `mittel` (Slice umsetzen, Tests, Bugfix), `schwer` (Architektur, unklare Fehler, mehrere Pakete), `gestaltung` (UI mit Wow-Anspruch, Mockups).
- `risiko[]`: `sicherheit`, `schreibpfad`, `contract`, `gestaltung`.
- `pruefung`: ein Prüfbefehl oder `null`.
- `skills[]`
- Herkunft der Klasse: `vermerk` (im Epic), `koordinator`, `regel` oder `router`.

**Stufen:**

- `L` lokal (evox2: Halogen, Qwen3-Coder)
- `G` günstig in der Cloud (z. B. GLM-5.3, Sonnet, Haiku)
- `S` stark (z. B. Opus)

Welche Modelle konkret in einer Stufe stehen, sagt die Policy aus dem Katalog und der Allowlist. Im Code steht kein Modellname.

**Regeln (in dieser Reihenfolge):**

1. **Boden aus Klasse und Risiko:**
   - `einfach` → L
   - `mittel` → G
   - `schwer` und `gestaltung` → S
   - Risiko `sicherheit` oder `schreibpfad` hebt mindestens auf S (wie `risk_floor` in der Factory).
   - Ohne `pruefung` gilt mindestens G.
2. **Kandidaten:** Allowlist ∩ Stufe ≥ Boden ∩ verfügbar (3.4).
3. **Reihenfolge:**
   - Die niedrigste zulässige Stufe gewinnt.
   - Innerhalb einer Stufe gewinnt der Anbieter mit der größten Restreserve; bei Gleichstand der mit weniger laufenden Dispatches.
   - L gewinnt immer, wenn L zulässig und frei ist.
4. **Eskalation:** Ein roter Prüfbefehl, ein rotes Gate oder ein Worker ohne Ergebnis hebt den nächsten Versuch um **eine** Stufe, höchstens bis S, höchstens zweimal je Aufgabe. Liegt die Eskalationsquote einer Klasse über 25 % (Fenster: 20 Aufgaben), schlägt das Journal vor, die Klasse höher einzustufen. Das ist ein Vorschlag an den Menschen, keine automatische Änderung.
5. **Ergebnis:**
   - `{ adapter, model, stufe, grund[], kandidaten[], ausgeschlossen[{kandidat, grund}] }`
   - Leere Kandidatenmenge ⇒ `blocked` mit Grund. Es gibt **keinen stillen Rückfall** auf einen anderen Anbieter (Factory REQ-2201).

Modus wie P88: `aus` | `vorschlagen` | `automatisch`, je Swarm und je Loop. Standard für P102 ist `automatisch` mit sichtbarem Grund.

### 3.4 Verfügbarkeit: Kontingent, Gesundheit, Reserve

- **Cloud:**
  - Liegt der letzte `UsageQuota`-Stand eines Fensters bei ≥ 70 %, nimmt der Anbieter neue Aufgaben nur noch für Stufe S an. Planung und Review behalten so die Reserve (Factory `failover`, `exempt_tiers`).
  - Ab ≥ 95 % oder bei einer 429-Antwort ist der Anbieter **bis zum gemeldeten Reset** ausgeschlossen (P88: „Kontingentausfall schließt vorübergehend aus“).
  - Unbekannter oder veralteter Stand (älter als 30 min) wird wie „≥ 70 %“ behandelt und im Grund genannt („Stand unbekannt“), niemals als „frei“.
- **Lokal:**
  - Frei heißt: Halogen-`/health` ist grün **und** in `/metrics` ist ein Slot frei (Tunnel :18099).
  - Eine laufende Messserie (P84/P87) oder ComfyUI-Arbeit belegt die GPU. Das meldet eine Belegungsdatei bzw. die Unit-Liste in `~/AGENTS.md`; während einer Messserie ist L für Routing gesperrt, damit Messwerte nicht verfälscht werden.
  - Fällt der Tunnel aus, ist L „nicht verfügbar (Tunnel)“. Das ist kein Fehler des Laufs.
- **Parallelität je Anbieter:** Höchstzahl gleichzeitiger Dispatches aus der Policy. Für evox2 gilt anfangs 1, erhöht wird erst, wenn Messungen es belegen.

### 3.5 Lokal-Spur: das lokale Modell ist nie arbeitslos

- **Arbeitserhaltend:** Wird der L-Slot frei, holt der Hub die nächste bereite Aufgabe mit Boden ≤ L aus **allen** laufenden Swarms und Loops desselben Nutzers. Steht keine an, nimmt er Begleitarbeit.
- **Begleitarbeit** (immer L, nie auf dem kritischen Pfad, jederzeit verwerfbar):
  - Kontext vorab sammeln: Graph-Abfrage, betroffene Dateien und Tests für die nächste S- oder G-Aufgabe. Das spart Cloud-Tokens beim Einlesen.
  - Ergebnis zusammenfassen und den Journal-Eintrag schreiben.
  - Vorprüfung eines Diffs gegen die Skill-Checkliste, bevor der S-Review läuft.
  - Prüfbefehl laufen lassen und Fehlerausgaben verdichten.
- **Weichen:** Belegt eine Messserie oder ComfyUI die GPU, wird L leer gemeldet. Begleitarbeit fällt dann einfach weg; Pflichtarbeit wandert auf G.
- **Messgröße:** Auslastung der Lokal-Spur in Prozent der Laufzeit und Anteil der Tokens, die lokal verarbeitet wurden. Beides steht im Bericht (T102.12).

### 3.6 Skill-Karten für L und G

Eine Skill-Karte ist kurz (≤ 60 Zeilen) und steht in `.claude/skills/_routing/<klasse>.md` oder als Verweis auf einen bestehenden Skill (`bugfix`, `write-tests`, `mockup` …). Sie enthält:

- **Arbeitsrahmen:** erlaubte Pfade und Befehle, „frag nicht, melde blocked“.
- **Schrittfolge** mit dem Prüfbefehl als letztem Schritt.
- **Abbruchregeln:** nach zwei roten Prüfungen aufhören und den Fehler wörtlich melden.
- **Ausgabeform:** Diff, Prüfausgabe, ein Satz Ergebnis.

Für L und G ist die Karte **Pflicht** und wird dem Prompt vorangestellt. S bekommt nur Verweise. Die **Skill-Treue** wird gemessen: Lief der Prüfbefehl? Blieb der Dateirahmen eingehalten? Ein Verstoß zählt wie eine rote Prüfung und löst eine Eskalation aus.

Grüne Tests allein beweisen bei schwachen Modellen wenig: Praxisberichte zeigen, dass Agenten Tests durch fest eingetragene Werte „bestehen“. Deshalb prüft S **jedes zehnte** L-Ergebnis sowie jedes L-Ergebnis mit Teständerungen als Stichprobe. Das Ergebnis landet im Journal.

### 3.7 Swarm

- **Plan-Vertrag:** Je Aufgabe plant der Koordinator `klasse`, `risiko`, `pruefung` und `skills`. `model` aus dem Plan ist nur noch ein **Wunsch**, den die Entscheidungsfunktion als Kandidat prüft. Bis zur Migration liest der Hub die Altform tolerant (ADR-0077 §6).
- **Koordinator:** Er plant selbst auf Stufe S, denn ein schlechter Plan verteuert alles danach. Die Stufe des Koordinators steht im Journal.
- **Plan-Lesen:** Der Fall `plan_unreadable` vom 02.12. wird Fixture.
  - Der Hub repariert Fences, abgeschnittenes JSON und Kommentare tolerant.
  - Ist der Plan danach noch unlesbar, bekommt der Koordinator **eine** Rückfrage mit dem Schemafehler, statt den Lauf sofort an ein Gate zu geben.
- **Dispatch:** `dispatchReady` ruft `routeTask` auf. Ein zweiter Dispatch eskaliert nach 3.3 Regel 4 und wiederholt nicht mehr dasselbe Modell.
- **Menschen-Gates:** Aufgaben, die eine 🧍-Zeile tragen oder auf eine solche zeigen, enden als Gate `worker_question` mit dem Text der Zeile. Ein Worker hakt sie nie selbst ab (Homepage-Checkpoint-Protokoll).

### 3.8 ralph-hub

- **Klasse je Aufgabe:**
  - Ein Vermerk am Zeilenende im Epic: `{klasse: mittel, prüfung: npm test}`. Fehlt er, gilt der Epic-Kopf `**Modell:**` als Boden (Opus ⇒ S).
  - Fehlt beides, schätzt die Regel die Klasse (Stichworte, Dateizahl) und schreibt in den Grund: „geschätzt“.
- **Je Turn:** Der Hub bestimmt aus `.ralph/<ziel>-state.json` die nächste offene Zeile, ruft `routeTask` auf und setzt `{model}` in `headless.argv` des gewählten Adapters. Der Startbefehl im Snapshot bleibt die Vorgabe für „Routing aus“ (K7).
- **Eskalation:** Ein roter Gate-Turn auf derselben Zeile hebt die Stufe für den nächsten Turn.

### 3.9 Router-Modell (Spike T102.10, Stufe 2 T102.11)

**Rolle:** Das Modell schätzt `klasse` und optional „Erfolgswahrscheinlichkeit je Stufe“ aus Aufgabentext und Strukturmerkmalen. Die Regeln aus 3.3 bleiben die Entscheidung. Ist der Router unsicher, langsam (> 200 ms) oder fällt er aus, gilt die Regelschätzung. Gestartet wird im **Schattenbetrieb** (schätzen und journalen, nicht wirken).

**Kandidaten im Spike:** Lizenzen sind im Spike zu prüfen, die Werte stammen aus Sekundärquellen.

| Ansatz | Basis | Warum | Training auf evox2 |
|---|---|---|---|
| Klassifikator (Encoder) | **mmBERT-small/base** (mehrsprachig, ModernBERT-Architektur) oder **ModernGBERT** (nur Deutsch) | Etwa 20–30 ms je Anfrage, auch auf der CPU. Encoder-Klassifikatoren routen in Studien gleich gut oder besser als LLM-Router. Unsere Aufgaben sind deutsch. | **CPU** (16 Kerne) reicht für etwa 150 M Parameter, also ohne Risiko für die geteilte GPU |
| Kleines LLM mit LoRA-Klassenkopf | **Qwen3-0.6B / 1.7B** (Apache 2.0) | Längerer Kontext (ganze Aufgabenzeile mit Epic-Ausschnitt), mehrsprachig | GPU (gfx1151) mit Unsloth bzw. TRL+PEFT. Bekannte Probleme: NaN bei kompiliertem Forward, Hänger bei bf16. Gegenmittel: fp32 oder eager-Attention, nur wenn Halogen gestoppt ist |
| Präferenz-Router (Referenz) | **Arch-Router-1.5B** (Katanemo, Qwen2.5-Basis) | Ordnet Aufgaben ohne Training per Beschreibung den Routen zu, gute Nullpunkt-Referenz | Kein Training. **Lizenz Katanemo-Research ungeklärt ⇒ nur Vergleich, nicht produktiv** |
| Nur Regeln | — | Basislinie, wie in der Factory | — |

**Werkzeuge** (alle Open Source):

- HF Transformers mit TRL/PEFT als Grundlage.
- Unsloth (für gfx1151 gibt es Community-Toolboxen; nach Upgrades zieht es CUDA-Wheels).
- LLaMA-Factory als Alternative.
- Für die Inferenz: ONNX Runtime auf der CPU (Encoder) bzw. das bestehende llama.cpp/Vulkan (Qwen-GGUF).

RouteLLM (nur stark gegen schwach, seit 2024 kaum gepflegt) sowie LiteLLM und Portkey (Gateways für Lastverteilung, keine Schwierigkeitsschätzung) passen nicht zum Hub-Modell, weil der Hub CLIs startet und keine API proxyt. Sie dienen höchstens als Ideenquelle.

**Daten (Label = günstigste Stufe, deren Ergebnis die Prüfung bestand):**

- Entscheidungs-Journal aus P102 (Homepage-Lauf).
- `record()`-Speicher und Misrouting-Fälle der Factory.
- P84/P87-Serien (Klasse × Modell × Ergebnis).

**Mindestmenge für Go:** ≥ 300 gelabelte Aufgaben aus ≥ 3 Projekten, je Klasse ≥ 40. Zurückgehaltene Prüfmenge nach Projekt getrennt (P89 T89.4: Benchmark-Aufgaben gesperrt).

**Rechte:**

- Merkmale sind Aufgabentexte von Menschen (Epics) und Strukturmerkmale.
- Pläne, die ein Cloud-Koordinator geschrieben hat, gehen erst ins Training, wenn P89 T89.3 sie freigibt. Bis dahin werden sie ausgefiltert.
- Labels sind Prüfergebnisse und damit eigene Daten.

**Go/No-go:** Der Router senkt gegenüber den Regeln auf der Prüfmenge die Kosten je **angenommener** Aufgabe um ≥ 15 %, ohne dass die Abnahmequote um mehr als 2 Punkte fällt. Sonst No-go: Die Regeln bleiben, und der Spike-Bericht nennt, wie viele Daten noch fehlen.

### 3.10 Testfall Homepage

Das Repo `AncientVoid-Homepage` hat 55 offene Aufgaben in H2–H8 mit 🧍-Checkpoints. Vorbereitung dort (eigener PR in jenem Repo):

- Klassenvermerke an jeder Zeile von H2–H8.
- In `AGENTS.md`: „Swarm, ralph und Factory nie gleichzeitig am selben Epic“.
- Prüfbefehle aus dem Skript-Vertrag.

Ablauf:

1. **H2 Gerüst per Swarm.** Überwiegend `einfach`/`mittel`, also ein hoher L- und G-Anteil. Danach parallel **H7 Inhalte** (mittel) und **H3** (gestaltung ⇒ S, endet mit 🧍 H3.5).
2. **H4 und H6** (gestaltung) laufen auf Boden S. Teilaufgaben ohne Gestaltung (Tests, Budget, Barrierefreiheits-Checks) dürfen tiefer.
3. **H5 und H8** sind gemischt.

Messung je Epic:

- Anteil der Aufgaben und Tokens je Stufe.
- Lokal-Auslastung.
- Abnahmequote der Prüfungen.
- Eskalationsquote.
- Kosten je angenommener Aufgabe.
- Kontingent-Ausschlüsse.
- Zahl der respektierten Menschen-Gates.

Vergleichswert: H1 ist komplett auf S gelaufen (Opus, Sitzung vom 03.12.).

## 4. Aufgaben

**Stufe 1: Regeln, Swarm, ralph, Lokal-Spur**

- [x] **T102.1** ADR-0159 und Contract `routing/`: Aufgabe, Stufe, Entscheidung, Grund, Journal-Eintrag; Policy-Datei mit Stufen je Anbieter, Schwellen, Parallelität. → AC-P102-1 · Umgesetzt 23.12.2026: [#1702](https://github.com/securesight-ai/AncientVoid/pull/1702) — `packages/contracts/test/routing/policy.test.ts`, `journal.test.ts`, `no-model-names.test.ts`. Das ADR bleibt „vorgeschlagen“, bis das Menschen-Gate es annimmt (AC-P102-1).
- [x] **T102.2** `routeTask` als reine Funktion mit Tabellen-Tests: Boden, Reihenfolge, Eskalation, leere Menge ⇒ blocked. Die Regeln der Factory werden mit Herkunftsvermerk übernommen. → AC-P102-2 · Umgesetzt 23.12.2026: [#1702](https://github.com/securesight-ai/AncientVoid/pull/1702) — `packages/contracts/test/routing/route-task.test.ts` (Tabellen je Regel, darunter die vier benannten Fälle), `adr-examples.test.ts`.
- [x] **T102.3** Verfügbarkeit: Kontingent aus `UsageQuota` (70 %, 95 %, 429 bis Reset, „unbekannt“ wie knapp); lokale Belegung aus Halogen `/health` und `/metrics` sowie aus der Messserien-Sperre; Parallelität je Anbieter. → AC-P102-3 · Umgesetzt 23.12.2026: [#1702](https://github.com/securesight-ai/AncientVoid/pull/1702) — `packages/contracts/test/routing/availability.test.ts` (Fixture-Tests für AC-P102-3, AC-P102-14 und den Verfügbarkeits-Teil von AC-P102-15).
- [ ] **T102.4** Entscheidungs-Journal mit Rückmeldung (Prüfergebnis, Versuche, Tokens, Dauer, Kosten, Herkunft der Klasse); Export als Router-Datensatz mit Rechtefeld je Merkmal. Erledigt P88 T88.9 für Loops und Swarm mit. → AC-P102-4
- [ ] **T102.5** Skill-Karten für `einfach` und `mittel` mit Pflicht-Prüfbefehl, Messung der Skill-Treue und S-Stichprobe für L-Ergebnisse. → AC-P102-5
- [ ] **T102.6** Swarm:
  - Plan-Vertrag mit `klasse`, `risiko`, `pruefung`, `skills`; Altform tolerant lesen.
  - Koordinator auf S.
  - Plan-Lesen robust, mit der Fixture vom 02.12. und einer Rückfrage.
  - `dispatchReady` über `routeTask`, Eskalation beim zweiten Dispatch.
  - 🧍-Zeilen werden Gates.

  Erledigt P88 T88.7. → AC-P102-6
- [ ] **T102.7** Lokal-Spur: arbeitserhaltende Warteschlange über die Swarms und Loops eines Nutzers, Begleitarbeit (Kontext, Zusammenfassung, Vorprüfung), Weichen bei GPU-Belegung, Auslastungsmessung. → AC-P102-7
- [ ] **T102.8** ralph-hub: Klassenvermerk bzw. Epic-Kopf lesen, `routeTask` je Turn, `{model}` in `headless.argv`, Eskalation nach rotem Gate-Turn; ohne Routing gilt die Startvorgabe aus dem Snapshot. Erledigt P88 T88.8 (Loops) und T88.10. → AC-P102-8
- [ ] **T102.9** Oberfläche: In der Swarm-Ansicht und im Loop-Panel stehen je Dispatch und Turn Modell, Stufe und Grund; Modus aus/vorschlagen/automatisch beim Anlegen. Spec `routing-swarm-loop.spec.ts`; Handy und Desktop. Setzt auf #737 auf. → AC-P102-9

**Spike und Stufe 2**

- [ ] **T102.10** Router-Spike auf evox2 (Spur B aus P89 T89.1):
  - Datenstand gegen die Mindestmenge.
  - mmBERT bzw. ModernGBERT (CPU) gegen Qwen3-0.6B-LoRA (GPU, nur wenn die GPU frei ist), Arch-Router als Referenz, Regeln als Basislinie.
  - Werkzeugwahl, Latenz, Lizenzen.
  - Bericht `docs/2026-12-xx_router-spike.md` mit Go/No-go.

  → AC-P102-10
- [ ] **T102.11** Nur bei Go: Router hinter den Regeln als Klassenschätzer. Zuerst Schattenbetrieb über ≥ 50 Aufgaben, dann wirksam; Rückfall bei Unsicherheit, Timeout oder Ausfall. Erledigt P89 T89.8. → AC-P102-11

**Testfall und Abschluss**

- [ ] **T102.12** Testfall Homepage:
  - Vorbereitungs-PR im Homepage-Repo (Klassenvermerke, Prüfbefehle, Regel zum Nebeneinander der Loops).
  - Swarm-Läufe in der Reihenfolge aus 3.10.
  - Messbericht `docs/2026-12-xx_swarm-homepage-bericht.md` mit den Messgrößen aus 3.10 und dem H1-Vergleich.

  Die Menschen-Checkpoints dort bleiben beim Menschen. → AC-P102-12
- [ ] **T102.13** Guide-Eintrag „Routing für Loops und Swarm“, P000-Eintrag für die Abnahme am Gerät, README-Status, P88/P89 auf die übernommenen Zeilen verweisen. → AC-P102-9

## 5. Acceptance Criteria

- **AC-P102-1:** ADR-0159 ist angenommen. Contract und Policy-Schema mit Tests. Es steht kein Modellname im Code, nur in der Policy bzw. im Katalog.
- **AC-P102-2:** Tabellen-Tests decken jede Regel aus 3.3 ab, darunter: Sicherheitsrisiko ⇒ S; ohne Prüfbefehl nie L; zwei Eskalationen ⇒ Ende bei S; leere Menge ⇒ `blocked` mit Grund und ohne Rückfall.
- **AC-P102-3:** Fixture-Tests: 70 % ⇒ nur noch S; 429 ⇒ Ausschluss bis Reset mit Zeit im Grund; veralteter Stand ⇒ „unbekannt“ wie knapp; Halogen-Health rot ⇒ L nicht verfügbar; aktive Messserie ⇒ L gesperrt.
- **AC-P102-4:** Jede Entscheidung hat einen Journal-Eintrag mit Rückmeldung. Der Export lässt Merkmale ohne Rechtefreigabe weg; ein Test belegt das an einem Koordinator-Plan.
- **AC-P102-5:** L- und G-Prompts tragen ihre Skill-Karte (Test am erzeugten Prompt). Läuft der Prüfbefehl nicht oder wird der Dateirahmen verletzt, zählt das als rot und eskaliert. Die S-Stichprobe wird nachweislich gezogen.
- **AC-P102-6:** Die Fixture `plan_unreadable` vom 02.12. wird gelesen oder führt zu genau einer Rückfrage. Ein zweiter Dispatch läuft eine Stufe höher. Eine Aufgabe mit 🧍-Zeile endet als Gate und nie als `done`.
- **AC-P102-7:** Bei freiem L-Slot und einer passenden bereiten Aufgabe startet sie innerhalb eines Coordinator-Takts auf L. Ohne bereite Aufgabe läuft Begleitarbeit. Die Auslastung steht im Journal.
- **AC-P102-8:** Ein Epic mit gemischten Klassenvermerken erzeugt Turns mit unterschiedlichen Modellen (Test mit Dummy-Adapter). Ein roter Gate-Turn hebt die Stufe. Mit Routing aus läuft die Startvorgabe unverändert.
- **AC-P102-9:** Modell, Stufe und Grund sind auf Handy und Desktop sichtbar; die Spec ist grün; Guide und README sind ergänzt.
- **AC-P102-10:** Der Spike-Bericht enthält Datenstand, Messwerte je Ansatz (Klassen-Treffer, Kosten je angenommener Aufgabe, Latenz), Lizenzprüfung und ein begründetes Go/No-go.
- **AC-P102-11:** Nur bei Go: Ein Schattenbericht über ≥ 50 Aufgaben liegt vor. Rückfall-Tests decken Timeout, Ausfall und Unsicherheit ab. Der Router kann keinen Kandidaten außerhalb der Regelmenge wählen (Test).
- **AC-P102-12:** Der Homepage-Bericht liegt vor, mit allen Messgrößen aus 3.10. Kein Menschen-Gate wurde von einem Agenten geschlossen, und kein Anbieter wurde über 95 % gefahren.

### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P102-13:** Wenn ein lokales Ergebnis die Prüfung besteht, aber die Aufgabe nicht löst (fest eingetragene Testwerte), dann muss das System es über die S-Stichprobe finden, die Aufgabe wieder öffnen und die Klasse für L im Journal als „unterschätzt“ markieren (← PM102-1). Beweis: Test mit präpariertem Diff (Hardcode) in der Stichprobe.
- **AC-P102-14:** Wenn der Kontingent-Stand fehlt oder veraltet ist, dann muss das System den Anbieter als knapp behandeln und „Stand unbekannt“ im Grund zeigen, nie „frei“ (← PM102-2). Beweis: T102.3-Fixture.
- **AC-P102-15:** Wenn die evox2-GPU hängt oder der Tunnel fällt, während eine L-Aufgabe läuft, dann muss das System den Dispatch nach Turn-Zeitlimit als `unknown` beenden, L sperren, bis Health wieder grün ist, und die Aufgabe auf G neu vergeben (← PM102-3). Beweis: Test mit simuliertem Health-Ausfall.
- **AC-P102-16:** Wenn die Eskalationsquote einer Klasse 25 % übersteigt, dann muss das System das im Journal und in der Ansicht als Vorschlag zur Höherstufung melden, ohne die Policy selbst zu ändern (← PM102-4). Beweis: Tabellen-Test über ein Journal-Fenster.
- **AC-P102-17:** Wenn der Koordinator einen unlesbaren Plan liefert, dann muss das System reparieren oder genau einmal zurückfragen und danach ein Gate mit der Rohantwort zeigen, nie still abbrechen (← PM102-5). Beweis: Fixture vom 02.12.
- **AC-P102-18:** Wenn der Router-Datensatz Koordinator-Texte ohne Rechtefreigabe enthält, dann muss der Export sie verwerfen und die Zahl melden (← PM102-6). Beweis: T102.4-Test.

- **AC-P102-19:** Wenn Swarm und Ralph dasselbe Epic gleichzeitig starten, dann muss der Hub den zweiten Lauf vor dem ersten Schreibzugriff ablehnen (← PM102-8). Beweis durch den Parallelstart in T102.6/T102.8.

## 6. Premortem

1. **PM102-1 Lokal sieht grün aus, ist aber falsch.** Schwache Modelle „bestehen“ Tests durch Abkürzungen. ⇒ Pflicht-Prüfbefehl, Skill-Treue, S-Stichprobe, Wiedereröffnen.
2. **PM102-2 Das Limit kommt überraschend.** Kontingent-Meldungen sind lückenhaft (P95 noch Entwurf). ⇒ „Unbekannt“ gilt als knapp, 429 sperrt bis Reset, Reserve für S.
3. **PM102-3 Die geteilte GPU bricht weg.** Auf evox2 gab es seit 20.11. mehrfach GPU-Hänger, und Messserien teilen sich die GPU. ⇒ L nur bei grüner Health, Sperre während Messserien, Router-Training bevorzugt auf der CPU, GPU-Training nur bei gestopptem Halogen und mit fp32/eager.
4. **PM102-4 Eskalation kostet mehr als gleich stark.** Liegt die Eskalationsquote über 25 %, ist die Kaskade teurer als der direkte Weg (Praxisberichte). ⇒ Quote je Klasse messen und Höherstufung vorschlagen; Kosten je angenommener Aufgabe als Hauptgröße.
5. **PM102-5 Der Swarm scheitert schon am Plan.** So geschah es am 02.12. beim ersten Homepage-Lauf. ⇒ Koordinator auf S, tolerantes Lesen, eine Rückfrage, Fixture.
6. **PM102-6 Der Router lernt aus fremden Rechten oder aus zu wenig Daten.** ⇒ Rechtefeld je Merkmal (P89 T89.3), Mindestmenge, Prüfmenge nach Projekt getrennt, No-go ist ein gültiges Ergebnis.
7. **PM102-7 Die Gestaltungsqualität der Homepage sinkt.** Planungsunsicherheit, kein Störfall: Der Boden S für `gestaltung` und die 🧍-Checkpoints halten die Qualität; der Bericht vergleicht mit H1.
8. **PM102-8 Zwei Läufe am selben Epic.** Swarm und ralph schreiben dieselbe Epic-Datei. ⇒ Die Regel kommt in die Homepage-`AGENTS.md`, und der Hub weist einen zweiten Lauf auf dasselbe Ziel ab (Test in T102.6/T102.8).

## 7. Definition of Done

AC-P102-1 bis -19 sind durch benannte Tests, Specs oder Berichte belegt; AC-P102-11 nur bei Go. `lint`, `typecheck`, `check:context` und `check:arch` sind grün; `npm run gate` ist lokal grün, und der GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR ist grün. Jede neue Ansicht und jeder Ablauf hat eine Spec in `e2e/specs/`. Routing ist in den Swarm- und Loop-Einstellungen erreichbar und im Guide beschrieben. Die Abnahme am Gerät ist nach P000 verschoben (Eintrag dort). P88 und P89 verweisen auf die übernommenen Zeilen. Das Tracker-Issue ist angelegt und gesichtet (`docs/issues.md`).
