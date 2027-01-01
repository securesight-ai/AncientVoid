# EPIC-P118 — Zustand der lokalen Modelle: der Modellpool in der App sichtbar

**Status:** Planungsentwurf (Nutzerauftrag 19.12.2026: „Ladezustand in der App“: Epic mit Schnitt und Abnahmekriterien). Die gemeinsame Statusabfrage ist mit P131 umgesetzt. Die P118-spezifischen Kriterien sind noch offen. · **Phase:** P118 · **Dauer:** 5–7 Karten, etwa drei Arbeitstage · **Tracker:** [#2140](https://github.com/securesight-ai/AncientVoid/issues/2140)
**Abhängigkeit:** [P117 Multi-Modell-Sessions](EPIC-P117-multi-modell-sessions.md) ist in Umsetzung (offen: T117.17–T117.19). P118 berührt die Inferenz-Schicht und die Modellwahl im Dock aus T117.6, nicht T117.18/.19. P117 startete am 17.12.2026 mit außer Kraft gesetztem Gating; für P118 entscheidet die Entwicklerin ebenso, ob sie parallel läuft.

Startcheck am 19.12.2026 auf origin/main `d936985e3`:
- Gemergt und Grundlage: [#1475](https://github.com/securesight-ai/AncientVoid/pull/1475) (Modellpool auf dem Evo, Modellwahl in Pi und OpenCode, seit 20:19 Uhr im Live-Hub). Betrieb und Grenzen stehen in [docs/local-llm.md](../docs/local-llm.md), Zahlen im [Messlauf](../docs/messlauf/2026-12-19-halobench-evo.md).
- Offen gegen main: #1461 (T112.126, Sessions-API und instanzbezogene Verdrahtung). Es verschiebt die Verdrahtung der Session-Routen; vor T118.7 ist der Stand von main die Basis. #1461 wartet auf CI. #1468 (Notifications-Test, Konflikt) hat keinen Bezug.
- Sessions und Worktrees: diese Planung lief in einem Session-Worktree ohne laufenden Prozess darunter. Kein anderer Zweig bearbeitet `features/inference` oder `scripts/evo`.
- Messwerte, die den Schnitt bestimmen: Kaltstart der vier Katalogmodelle 4,5 bis 7,5 s, Leerlaufabbau nach 5 Minuten, Abweisen eines Starts bei Speicherdruck (Messlauf, 19.12.).

## 1. Ziel

Ich wähle ein lokales Modell und sehe in der App, ob es verfügbar ist, gerade
lädt, aktiv ist, wartet oder gesperrt ist, und warum. Dieselbe Antwort steht
am Modell im Dock und auf der Inferenz-Seite.

Erfolg im [PRD §9](2026-09-12-PRD-Unified-AI-Agent-Command-Center.md) misst
sich an flüssigem Verlauf (K2), kleinen Ereignissen (K5), Rekonstruktion nach
Neustart (K7), sichtbarem Grund statt stillem Versagen (K9) und Anzeige ohne
Netz (K10).

## 2. Scope (In / Out)

| Absicht | Umsetzung | Grenze |
|---|---|---|
| Zustand je Modell | Pool-Dienst führt eine Tafel, Brücke gibt sie lesend frei | Fünf Zustände, Grund mit Uhrzeit |
| Zustand in der App | Karte „Lokale Modelle“ auf der Inferenz-Seite, Zeichen am gewählten Modell im Dock | Nur zeigen, nicht steuern |
| Eine Quelle | Hub liest den Zustand über den bestehenden Inferenz-Tracker | Ein Abruf für Karte und Dock |
| Nicht erreichbar | Karte sagt es mit Zeitpunkt | Der Rest der Seite bleibt |

Nicht Teil: Start und Stopp eines Modells aus der App (die Wahl lädt, T7.5),
automatische Modellwahl ([P117](EPIC-P117-multi-modell-sessions.md) T117.18/.19,
[P102](EPIC-P102-routing-loops-swarm-lokal-zuerst.md)), Leistungs- und
Qualitätsmessung ([Masterplan](../docs/messlauf/2026-12-19-halobench-evo.md)),
ein Pool für andere Geräte (eigener Auftrag: Katalog und Vermittlername sind
heute auf den Evo zugeschnitten).

## 3. Design-Details

### 3.1 Zustände und Gründe

Je Modell genau ein Zustand:

| Zustand | Bedeutung | Zahlen daneben |
|---|---|---|
| verfügbar | im Katalog, kein Prozess | Planwert in GiB |
| lädt | eine Anfrage wartet auf den Start | seit Sekunden |
| aktiv | Prozess geladen; beschäftigt oder in Leerlauf | belegter Speicher, letzte Antwort |
| wartet | Anfrage gestellt, Einzel-Slot oder Zulassung besetzt | Zahl der Wartenden, seit Sekunden |
| gesperrt | letzter Start abgelehnt | Grund, Uhrzeit |

Gründe sind wenige, lokalisierte Schlüssel: `ram_budget`, `speicherdruck`,
`start_fehlgeschlagen`, `unbekannt`. Der Wortlaut der Engine steht gekürzt im
Detail, nicht in der Kartenzeile. Nicht gemeldete Zahlen sind `null`, nie 0
(ADR-0023).

### 3.2 Quelle: Pool-Dienst

`scripts/evo/server.mjs` hält die Tafel im Speicher und liefert sie über
`GET /status` am bestehenden Unix-Socket. Die Tafel folgt aus den eigenen
Vorgängen: `acquire` setzt lädt, wartet oder gesperrt; Readiness und `finally`
setzen aktiv; die Leerlaufschleife setzt verfügbar. Nach einem Neustart des
Dienstes ist jedes Modell verfügbar; Gründe sind flüchtig und tragen die
Uhrzeit. Damit ist der Zustand aus der Prozesstabelle rekonstruierbar (K7),
ohne eigene Datei.

### 3.3 Brücke

`scripts/evo/bridge.mjs` reicht `GET /status` durch, mit denselben drei
Bedingungen wie heute (Loopback, Host, Kennung, kein Origin). Die Antwort
enthält Modell-IDs, Zustände, Gründe und Zahlen, keine Pfade, Schlüssel oder
Prozess-IDs, und bleibt unter 4 KB (K5).

### 3.4 Hub

Der Inferenz-Tracker in `apps/hub/src/features/inference` bekommt die
Engine-Art `pool`. Sie liest die Brücke auf Loopback; kein Aufruf geht über
SSH. Der Vertrag liegt in `@ancientvoid/contracts` als optionales Feld der
Inferenz-Quelle, damit ältere Hubs die Antwort unverändert lassen. Die
Änderung am Vertrag braucht ein ADR (Regel 1). Abstand 2 s für diese Quelle,
weil ein Kaltstart 4,5 bis 7,5 s dauert.

### 3.5 PWA

Die Inferenz-Seite (`features/statistics`) zeigt die Karte „Lokale Modelle“
mit einer Zeile je Modell. Das Dock (`SessionConfigure`) zeigt am gewählten
Modell lädt, wartet oder gesperrt mit Grund; verfügbar und aktiv bekommen kein
Zeichen, damit die Kopfzeile auf 390×844 ihre Höhe behält (PR 1475). Beide
lesen denselben Abruf; das Dock fragt nicht selbst ab (K2). Ohne Netz bleibt
der letzte Stand mit Uhrzeit stehen (K10). Die Karte ist über die Suche und
das Funktionsinventar erreichbar.

### 3.6 Sicherheit

Die Brücke bleibt lesend bis auf die Vervollständigung. Die App startet und
stoppt keine Modelle. Die Kennung der Brücke ist öffentlich, wie heute.

### Abgleich mit P131 am 31.12.2026

[ADR-0184](../../docs/adr/0184-inferenz-adapter-registry-offene-art-sonde-stromweg.md)
beschreibt die gemeinsame Abfrage. Für T118.1–6 den vorhandenen Weg erweitern.
Der ursprüngliche Entwurf in §3 beschreibt noch den Stand vor P131.

- `scripts/evo/server.mjs` meldet in `zustandVon` bereits alle fünf Zustände.
  Ein vorhandener Worker hat Vorrang vor wartenden Anfragen. Damit ist die zweite
  Anfrage am selben Slot (AC4) noch nicht belegt. Für AC2 fehlt der Nachweis
  eines kurzen Starts über mindestens ein Abrufintervall.
- Pool `/status` und Brücke `/v1/status` liefern auch Echtzeitwerte. Für AC6
  die tatsächlich übertragene Antwort für zwölf Modelle messen und auf verbotene
  Felder prüfen. Ein einzelner Statuswert belegt das Größenlimit nicht.
- `e2e/specs/inferenz-pool-echtzeit.spec.ts` prüft bereits Ladeanzeige,
  Brückenausfall und letzten Stand ohne Netz. Offen sind unter anderem die
  Zeitangaben, der Abgleich mit dem Dock beim Modellwechsel (AC7) und
  die Wiederherstellung nach Hub-Neustart (AC8).

## 4. Aufgaben (Checkliste T118.m)

- [ ] **T118.1** Startcheck und ADR (K5/K7, AC1). Zustände, Gründe, Vertragserweiterung und Wiederherstellung in einem ADR festhalten. Für Pool, Brücke und Tracker je eine Fundstelle mit Zeile.
- [ ] **T118.2** Nach 1, Vertrag (K5, AC6). Optionales Feld der Inferenz-Quelle für den Poolzustand; `inference`-Contracttest prüft fehlendes Feld, leere Liste und 12 Modelle unter 4 KB.
- [ ] **T118.3** Nach 2, Pool-Dienst (K7, AC2/AC3/AC4). Tafel und `/status`; `scripts/evo/server.test.mjs` mit Stand-in für lädt bis aktiv, Ablehnung mit Grund, zwei Anfragen am selben Slot.
- [ ] **T118.4** Nach 3, Brücke (K5/K9, AC5/AC6). `GET /status`; Test für 403 ohne Kennung und mit Origin, 4 KB bei 12 Modellen, 502 mit Text bei fehlendem Pool.
- [ ] **T118.5** Nach 4, Hub (K7/K9, AC5/AC7). Engine-Art `pool` im Tracker, Abschnitt im Inferenz-Snapshot; Routentest mit falscher Brücke; Recovery-Test nach Hub-Neustart.
- [ ] **T118.6** Nach 5, PWA Inferenz-Seite (K10, AC1/AC3/AC8). Karte „Lokale Modelle“, Texte de und en, Zeitstempel ohne Netz. `e2e/specs/inferenz-pool.spec.ts` mit Brücken-Attrappe am Test-Hub.
- [ ] **T118.7** Nach 5 und #1461, PWA Dock (K2, AC1/AC7). Zeichen am gewählten Modell, Fälle in derselben Spec, plus 390×844 aus `layout.spec.ts`.
- [ ] **T118.8** Nach 3–5, Betrieb (K9, AC3). `scripts/evo/install.sh` verteilt den neuen Dienst und die Brücke, `docs/local-llm.md` beschreibt die Karte. Nachweis am Evo mit einem Kaltstart.
- [x] **T118.9** Nach 6–8, Menschen-Abnahme (K2). Karte und Zeichen auf dem Handy nach P000 verschoben (Eintrag dort, §3). (T000.79)

Reihenfolge: T118.1 und T118.2 zuerst. T118.6 und T118.7 sind unabhängig
voneinander, beide brauchen T118.5.

## 5. Acceptance Criteria (AC-P118-k)

- **AC-P118-1:** Wenn eine Anfrage den Start eines Modells auslöst, dann muss die App „lädt“ zeigen, solange der Start läuft, und nach der ersten Antwort „aktiv“. Beweis: `e2e/specs/inferenz-pool.spec.ts`.
- **AC-P118-2:** Wenn der Start kürzer dauert als ein Abstand, dann muss der Pool-Dienst „lädt“ bis zur ersten Antwort und einen Abstand lang melden. (← PM118-1) Beweis: `scripts/evo/server.test.mjs`.
- **AC-P118-3:** Wenn der Pool einen Start ablehnt, dann muss die App „gesperrt“ mit Grund und Uhrzeit zeigen, in wenigen festen Worten. (← PM118-2) Beweis: `scripts/evo/server.test.mjs`, Spec.
- **AC-P118-4:** Wenn zwei Anfragen dasselbe Modell mit einem Slot treffen, dann muss der Pool-Dienst die zweite als „wartet“ führen. Beweis: `scripts/evo/server.test.mjs`.
- **AC-P118-5:** Wenn die Brücke nicht antwortet, dann muss die Karte „nicht erreichbar“ mit Zeitpunkt zeigen und der Rest der Inferenz-Seite unverändert bleiben. Beweis: Routentest.
- **AC-P118-6:** Wenn die Brücke den Zustand ausliefert, dann darf die Antwort bei 12 Modellen 4 KB nicht überschreiten und keine Pfade, Schlüssel oder Prozess-IDs enthalten. (← PM118-4) Beweis: Brücken-Test, Contracttest.
- **AC-P118-7:** Wenn die App Dock und Karte gleichzeitig offen hat, dann müssen beide für dasselbe Modell denselben Zustand zeigen, auch nach einem Wechsel in derselben Sitzung. (← PM118-3) Beweis: Spec.
- **AC-P118-8:** Wenn der Hub neu startet, dann muss der Pool-Zustand nach einem Abstand wieder dastehen, ohne dass eine Sitzung ihr gewähltes Modell verliert. Beweis: Recovery-Test.
- **AC-P118-9:** Wenn die App kein Netz hat, dann muss die Karte den letzten Zustand mit Uhrzeit zeigen. Beweis: Spec.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM118-1 Kurzloader:** Ein Kaltstart dauert 4,5 bis 7,5 s, ein Abstand 5 s. Die App zeigt „lädt“ nie oder nur einmal blitzartig. ⇒ Abstand 2 s für diese Quelle, und der Pool hält „lädt“ bis zur ersten Antwort und einen Abstand lang (AC-P118-2).
2. **PM118-2 Lesbarer Grund:** Die Meldung der Engine ist englisch, lang und wechselt. In der Kartenzeile wird sie unleserlich oder verrät Pfade. ⇒ wenige Gründschlüssel in der Zeile, der Wortlaut gekürzt im Detail (AC-P118-3).
3. **PM118-3 Zwei Wahrheiten:** Das Dock zeigt das Modell der Sitzung, die Karte den Pool. Nach einem Wechsel laufen sie auseinander und widersprechen sich. ⇒ eine Quelle, beide lesen dieselbe Modell-ID aus demselben Abruf (AC-P118-7).
4. **PM118-4 Brücke als Loch:** `/status` gibt mehr frei als nötig: Pfade, Prozess-IDs, Kennungen. ⇒ Antwort nur mit IDs, Zuständen und Zahlen; Test auf Verbote (AC-P118-6).
5. **PM118-5 Last durch Abrufe:** Planungsunsicherheit, kein Störfall. Abrufe im Sekundentakt könnten den Hub-Rechner oder die Brücke belasten. Der Abruf geht nur an Loopback; die Messung liegt in T118.5.

## 7. Definition of Done

Tests, Lint und Typecheck grün; jede neue Fläche und jeder Ablauf hat eine Spec
in `e2e/specs/`; `npm run gate` lokal grün; der GitHub-Actions-Lauf (`verify`,
`e2e`) auf dem Abschluss-PR grün. Rote CI nur wegen der Umgebung wird benannt,
nie als Pass gezählt ([docs/testing-e2e.md](../docs/testing-e2e.md)).

Erreichbarkeit: Die Karte ist über Suche und Funktionsinventar auffindbar
(`docs/funktionsinventar.md` nachziehen), das Zeichen im Dock ist Teil der
Modellwahl. Der Ablauf ist am Evo mit einem echten Kaltstart belegt, nicht nur
an der Attrappe. Die Menschen-Abnahme auf dem Handy ist in
[P000](EPIC-000-testsuite-fuer-menschen.md) eingetragen.
