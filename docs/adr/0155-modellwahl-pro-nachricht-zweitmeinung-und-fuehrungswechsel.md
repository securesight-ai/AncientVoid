# ADR-0155 — Modellwahl pro Nachricht, Zweitmeinung und Führungswechsel

Status: vorgeschlagen (EPIC-P117 T117.1, 17.12.2026; Gegenprüfung 17.12.2026 eingearbeitet;
Nachtrag 17.12.2026 nach T117.7 und CLI-Help-Text, nach T117.9 die Freigabe umgesetzt, nach
T117.10 das isolierte Ziel, nach T117.14 der Führungswechsel; Stand 18.12.2026: T117.1–T117.16 sind
auf `main`, die Live-Messungen vom 17.12.2026 belegen Claude mit `turnModel: "restart"` (T117.5) und
`isolatedReview` (T117.10), §7 wartet auf P102, Messvergleich und Live-Abnahmen sind nach P000
verschoben — Messwerte und Grenzen in der [Retro des Epics](../../epics/EPIC-P117-multi-modell-sessions.md#retro);
Abnahme ist das Menschen-Gate am Epic-Ende) · Bezug: [EPIC-P117](../../epics/EPIC-P117-multi-modell-sessions.md),
ADR-0018, ADR-0033, ADR-0039, ADR-0061, ADR-0074, ADR-0098, ADR-0114, ADR-0119, ADR-0122, ADR-0133,
ADR-0146, PRD §8.5.

## Kontext

Ich arbeite mit Modell A, für genau eine Frage mit B, danach mit A weiter; ich lasse einen Diff von
einem zweiten Anbieter lesen; ich gebe die Arbeit ausdrücklich an eine andere Session ab. Ein Leitsatz:
**der Lauf prüft und genehmigt sich nie selbst, jede Führung ist technisch exklusiv, und was gewählt
wurde ist nicht das, was gelaufen ist.**

Stand vor diesem ADR, belegt am 17.12.2026 auf `main` 31172f3ab:

| Adapter | Dauerhafte Wahl | Einzelzug | Modellmeldung | Isoliertes Review |
|---|---|---|---|---|
| Dummy | aus — `modelChoice: "none"`, `modelSwitch: false` (`packages/adapters/dummy/src/index.ts:85`) | nicht vorhanden; `steer(prompt)` bucht nur (`:103-115`) | keine (`cost: false`, `usage: false`, `:85`) | **von Natur aus**: kein Worker, keine Datei, keine Shell (`startGenerating`, `:185-263`; `spawnWorker` kommt nicht vor) |
| Claude | belegt — `--model` je Prozess (`packages/adapters/claude/src/runtime.ts:65`), `set_model` im laufenden Prozess (`index.ts:193`) | **unbelegt, deshalb aus**: die stdin-Zeile eines Prompts trägt kein Modell (`runtime.ts:76-78`); `runtime.ts:13-18` nimmt an, dass `--resume` keinen Wechsel annimmt; `test/adapter-lifecycle.test.ts:36-39` belegt am Stub nur das *Beibehalten* desselben Modells | am Prozessstart (`system/init`, `normalize.ts:282`), am Zug nur bedingt (`claude.result`, `:307-324`); `recover()` trägt das Modell nicht (`index.ts:229-237`) | **nicht belegt**: kein `--tools`/`--disallowedTools` im Adapter; `plan`-Modus unbelegt |
| ACP | belegt — `session/set_config_option` / `session/set_model` (`packages/adapters/acp/src/config.ts:170,173`) | **aus**: `session/prompt` trägt nur `{ sessionId, prompt }` (`turns.ts:182`); Setzen→Prompt→Setzen schließt das Epic aus | nur als Bestätigung einer Wahl (`acp.model`, `turns.ts:126-134`), keine Zug-Meldung | **nicht belegt**: Tools werden nur abgelehnt, *soweit der Agent fragt* (`index.ts:70-71`, `turns.ts:68-90`) |

Weiter belegt:

- ADR-0122 (Sandbox) und `teamTaint` (ADR-0119) sind **nicht umgesetzt** (T83.8 offen, kein Code in
  `apps/` oder `packages/`). Der Hub startet jeden Worker mit `cwd = session.workdir`
  (`apps/hub/src/features/sessions/application/adapter-context.ts:120-131`); ein Read-only erzwingt
  niemand. Ein leeres Verzeichnis als Projekt geht: `{ workInProject: true }` oder
  `workspaceMode: "direct"` (`application/session-workplace.ts:109-121`).
- `--tools ""` nutzt nur der Prompt-Enhancer — zusammen mit `--dangerously-skip-permissions` und im
  Projektordner (`apps/hub/src/features/prompts/application/enhance-cli.ts:25`). Das belegt, dass die
  Flagge angenommen wird, nicht dass sie isoliert.
- Die Zuordnung von Zügen zu Modellen benennt nach einem Wechsel alle früheren Züge auf das neueste
  Modell um (`apps/hub/src/features/sessions/application/session-queries.ts:144-153` →
  `apps/hub/src/features/runs/application/derive.ts:33`, `DELETE` + `INSERT` in `turn-metric-store.ts:47-55`).
- Ein Prompt erreicht den Adapter über mehrere Wege, nicht nur `steerNow`: `session-steer.ts:281-283`,
  `approval-flow.ts:187-210` (freigegebener Agent), `session-open.ts:327` (`continueStopped`),
  `resume-session.ts` (`resumeNow`, `automaticResume`, `repairNow`) und `start-session.ts:266`
  (`launchAdapter`). Stopp und Parken gehen absichtlich nicht durch die Session-Kette
  (`session-halt.ts:60-66`); eine Übergabe heute auch nicht.
- Die automatische Wiederaufnahme ist standardmäßig an (`apps/hub/src/composition/config-base.ts:107`,
  `session-interruption.ts:26`). Ein persistenter Worker, der verschwindet, plant nach 250 ms eine
  Unterbrechung ein (`session-turn.ts:212`, `session-steer.ts:110`). Bestehende Neustarts machen
  deshalb den alten Abbruchcontroller ungültig und legen einen neuen an (`session-open.ts:249-250`).
- `EventStore.append` ersetzt Nutzlasten über 4096 Zeichen durch Vorschau und Blob
  (`infrastructure/eventstore.ts:143-157`) — auch `kind` und jedes Zusatzfeld gehen dann verloren.
  Sitzungsregeln und Zugriffshinweis hängen an den ausgelieferten Text
  (`session-rules.ts:111-121`, `session-runtime.ts:234-241`).
- Grenzen für die Umsetzung: Eingefrorene Testdateien (`interrupted-status.test.ts`) dürfen nicht
  geändert werden; Routen-Inventar und DB-Schema-Fixture sind Wächter-Dateien; `session-steer.ts`, `session-open.ts`, `sessions-service.ts` und
  `session-workplace.ts` liegen nahe an 400 Zeilen — neue Logik gehört in neue Dateien.

## Entscheidung

### 1. Begriffe

- **Sichtbare Arbeit** ist die erste Session-ID. Jede **technische Session** (Zweitmeinung, Ziel einer
  Führung) behält eigene ID, native Referenz, Berechtigungen und Ereignisse.
- Ein **Auftrag** trägt eine vom Client einmal erzeugte UUID `requestId`. Sie bindet Quelle, Bezug
  (Nachricht `seq` oder Diff-Stand `{ baseRef, headSha }`), Ziel, Modell und den Hash des genauen
  Inhalts. Gleiche ID und gleicher Inhalt liefern den bekannten Stand, andere Daten unter derselben ID
  sind ein Konflikt.
- Die **Projektion** ist reines Falten über dem Ereignisstrom (K7). Alte Sessions ohne Verknüpfungs-
  Ereignisse führen sich selbst und haben keine Aufträge.

### 2. Einmalwahl (Strang A)

**Vertrag** (`packages/contracts`): `SteerInput` prompt bekommt `model?: string`. `HarnessFeatures`
bekommt `turnModel?: "none" | "restart"` — fehlend heißt `none`. `restart` meldet ein Adapter nur,
wenn sein Hub-Weg das Modell an genau diesen Zug bindet, ohne die dauerhafte Wahl zu berühren.
`refuseSteer` lehnt ab: Fähigkeit nicht `restart`, leere oder ungültige Modell-ID (nach Trim leer,
länger als 200 Zeichen, Steuerzeichen).

**Hub — Ablehnung statt Einreihung.** Abgelehnt wird bei laufendem Zug (`starting`, `working`,
`waiting_approval`), wenn der Prompt ohnehin sofort gedacht ist (`wantsNow`: mitten im Zug, nächster
Zug, belegter Endpunkt), bei nicht leerer Warteschlange, fehlender Fähigkeit, ungültiger oder — sofern
der Adapter einen Katalog meldet — nicht angebotener ID, an einem technischen Ziel (§3, §4) und für
Aufrufer der Klasse `fleet`. Der Text bleibt im Entwurf. Die Prüfung steht vor dem Queue-Zweig.

**Hub — Ablauf `restart` über bestehende Wege, kein Prozess-Kill im Adapter:**

1. *Absicht dauerhaft*: `session.turn_model { inputId, model }` (klein, überlebt K5) und die Zeile
   `session_inputs (session_id, input_id, content_hash, state = "pending")` — vor jeder Wirkung.
2. *Lebenden Prozess beenden*: der normale Stopp-Weg (alter Abbruchcontroller ungültig, neuer — wie
   `continueStopped`, `session-open.ts:249-250`). Scheitert er: Zeile `failed`, nichts wird gesendet.
3. *Wieder öffnen wie `continueStopped`*, mit `args.turnModel = B` und `args.oneTurn = true`: der
   Adapter startet einen Einmal-Prozess `--resume <id> --model B`, der mit dem Zug endet. `record.model`
   und `meta.model` bleiben A. Der nächste normale Prompt startet A wie heute.
4. *Abschluss*: Ack → Zeile `accepted`, `session.steer { steerKind: "prompt", ok, model }`.

**Auftrags-ID und Konflikt**: gleiche `inputId` und gleicher Hash liefern den bekannten Stand —
`accepted` → `duplicate input ignored`, `pending` → `input in flight — outcome of the earlier attempt is
unknown`. Anderer Hash: `{ ok: false, detail: "input conflict — dieselbe Anfrage-ID mit anderem Inhalt" }`.
Altbestand ohne Hash gilt als „Hash unbekannt" und verhält sich wie bisher.

**Beleg je Adapter**: Dummy meldet `restart` nur mit Konfigurationsschalter (wie `hubResume`) und ist
der Träger der Tests. Claude und ACP bleiben `none`, bis ein Live-Beleg zeigt, dass der Adapter ein
anderes Modell an genau einen Zug bindet; bis dahin meldet T117.5 den Strang für echte Adapter als
blockiert. Voraussetzung für Claude ist außerdem BUG-0414 (`recover()` verliert das Modell).

**Umgesetzt (T117.5, 17.12.2026):** An Claude Code 2.1.351 ist belegt, dass `--resume <id> --model B`
auf B läuft, unter derselben native Session — Claude meldet seitdem `turnModel: "restart"`, ACP bleibt
`none`. Die CLI behält das Einmal-Modell: ein Resume ohne `--model` läuft weiter auf B (PM117-1). Der
Einmal-Prozess nimmt deshalb den Prompt als Argument und endet mit dem Zug, der nächste normale Start
benennt die dauerhafte Wahl ausdrücklich (`--model A`), und ohne dauerhaft gewähltes Modell lehnt der
Adapter den Einmalzug vor jedem Spawn ab. Messung mit Grenzen: [Retro des Epics](../../epics/EPIC-P117-multi-modell-sessions.md#retro).

### 3. Zweitmeinung (Strang B)

**Ziel**: eine technische **Einmal-Session** mit einem leeren Verzeichnis als Projekt
(`<dataDir>/second-opinion/<requestId>/`, ein Verzeichnis je Ziel, vom Hub angelegt und entfernt),
ohne Arbeitsbaum, ohne Anhänge. `session.created` trägt `technical: "second_opinion"` und
`requestId`; `handoverFrom` ist die Quelle. Nach der ersten Annahme lehnt das Ziel jeden weiteren
Prompt, Resume, Reparatur und die automatische Wiederaufnahme ab — so kann ein verlorener Adapter-
Schalter nach einem Neustart nie Werkzeuge freigeben.

**Wortgleich**: Der Prompt wird ausgeliefert, wie er freigegeben wurde — ohne Sitzungsregeln-Block,
ohne Zugriffshinweis. Der Hash der Freigabe deckt genau den gesendeten Text.

**Kontextentwurf** (rein, neben `domain/handover.ts`): `buildSecondOpinionDraft` wählt Nachricht oder
Diff, lässt im Blindmodus Antwort und daraus abgeleitete Zusammenfassung weg und begrenzt auf
`SECOND_OPINION_MAX_BYTES = 96 000` UTF-8-Bytes ohne ein Zeichen zu zerschneiden; darüber wird abgelehnt,
nicht stumm gekürzt. Teile sind Auftrag, Auswahl (Nachricht oder Diff), Kriterien der Quelle
(`session.created`/Regeln-Übergabe), Testbefunde und offene Punkte aus dem Verlauf, jede Referenz mit
`seq` bzw. Stand. Fehlt ein Blob, steht die Stelle unter `missing`.

**Freigabe**: Vorschau und Versand prüfen serverseitig Leserecht, Projektgrenze, Kontingent (Budget der
Quelle nicht erschöpft, höchstens ein offener Auftrag je Quelle), Secret-Scan (keine Ausnahme) und die
gehende Freigabe — vor jeder Vorschau und erneut vor dem Versand. Die Vorschau gibt eine Einwilligung
zurück: HMAC über Akteur, `requestId`, Ziel, Quellrevision und Inhalts-Hash mit dem Sitzungsschlüssel
des Hub-Laufs, 10 Minuten gültig. Nach einem Neustart ist sie ungültig — absichtlich, eine Freigabe gilt
nur für den laufenden Hub; es ist keine wiederanzulaufende Zustandsquelle. Weicht beim Versand etwas ab,
gibt es **null** gehende Aufrufe.

**Umgesetzt (T117.9, 17.12.2026):** Die Freigabe ist
`v1.<Ablauf in ms>.<kanonischer JSON-Text der neun Ansprüche>.<HMAC-SHA256, Hex>`; signiert ist
der Rumpf, der Ablauf steht mit im MAC. `POST /api/sessions/:id/second-opinion/preview` antwortet
`{ prompt, bytes, parts, missing, consent, expiresAt }` — ein Geheimnis im Entwurf hält an (428),
ohne Ausnahme. `POST /api/sessions/:id/second-opinion` trägt denselben Body plus `consent` und
antwortet 202 `{ request, state: "vorbereitet" }`. Jede Abweichung ist 409
`{ error: "consent_stale", detail, message }` mit `detail` aus `revision_changed`, `target_changed`,
`content_changed`, `secret_found`, `expired`, `actor_mismatch`, `request_mismatch`, `invalid`
(geändert oder von einem früheren Hub-Lauf). Gleiche `requestId` mit unverändertem Inhalt: 200
`{ request, state, duplicate: true }`, mit anderen Daten 409 `request_conflict`; ein zweiter offener
Auftrag an derselben Quelle: 409 `open_request`. Der Port `startSecondOpinion({ request, prompt })`
bekommt den Prompt wortgleich nur im Speicher — er reist nie als Nutzlast (K5) — und wirft bis
T117.11 in der Composition (501), nachdem `vorbereitet` journalisiert ist. Vom Menschen gewählte
Zusatzteile (`chosen`) sind eigene Teile des Entwurfs und stehen unter dem Hash.

**Isolation**: nur Adapter mit `HarnessFeatures.isolatedReview === true`. Dummy: nichts ausführbar.
Claude: `--tools ""`, ohne Freigabe-Brücke, ohne `--add-dir`, Einstellungsquellen und MCP
abgeschaltet — und nur, nachdem das live belegt ist. Ein leeres `CLAUDE_CONFIG_DIR` kostet die
Anmeldung, und `--bare` liest kein OAuth (Claude Code 2.1.351, Help-Text vom 17.12.2026). Der Adapter
bestätigt die Form beim Start mit `claude.isolated_review`. Fehlt die Bestätigung, endet der Auftrag
`fehlgeschlagen { reason: "isolation_unconfirmed" }` und das Ziel wird gestoppt. `args.secondOpinion`,
`args.turnModel` und `args.oneTurn` sind intern: `POST /api/sessions` und `steer` verwerfen sie von
außen. Eine Zweitmeinung einer Zweitmeinung gibt es nicht (keine Rekursion). Ergebnisse sind fremde
Daten.

**Umgesetzt (T117.10, 17.12.2026):** Die Form ist am Live-CLI gemessen (Claude Code 2.1.351; fünf
Läufe in einem leeren Verzeichnis, Köderdatei und Hooks außerhalb: kein Köder gelesen, keine Datei
angelegt, kein Hook-Befehl ausgeführt, kein MCP-Server verbunden, null Werkzeugdefinitionen im
API-Auftrag, Anmeldung gehalten):
`claude -p <prompt> --output-format stream-json --verbose --tools "" --setting-sources "" --strict-mcp-config --permission-mode dontAsk --disable-slash-commands --no-session-persistence`
— der Prompt als Argument, der Prozess endet mit dem Zug. **Nicht gemessen** und deshalb vom Adapter
verneint: Hooks installierter Plugins und verwaltete Einstellungen (auf dem Messrechner nicht
vorhanden). Die Bestätigung ist ein Ereignis aus dem Lauf (`claude.isolated_review` aus der Init-Zeile:
keine Werkzeuge, keine MCP-Server, `dontAsk`, nur eingebaute Plugins, kein Hook), nie die Tatsache,
dass Schalter übergeben wurden; `confirmed: false` nennt den Grund. Dummy meldet `isolatedReview` von
Natur aus. Das Ziel entsteht über `sessions.startIsolatedTarget(source, request, prompt, actor)`: ein
leeres Verzeichnis je Auftrag (`<dataDir>/second-opinion/<requestId>/`, Port in der Application),
`session.created` trägt `technical: "second_opinion"` und `requestId` (vorne im Ereignis, K5), dazu
`session.second_opinion_in { requestId, fromSessionId }` am Ziel; die Fassade liefert die Ziel-Session
oder einen benannten Fehler (`target_unavailable`, `target_not_isolated`, `source_is_target`,
`content_mismatch`, `start_failed`). Der Prompt wird ohne Sitzungsregeln-Block und ohne
Zugriffshinweis ausgeliefert. **Einmal-Session:** das eine Prädikat „technisches Ziel" (Domain, aus dem
Journal, K7) lehnt an jedem Zustellort weiteren Prompt, Resume und Reparatur ab — auch auf dem
freigegebenen Weg und nach einem Hub-Neustart (kein `adapter.recover`, keine automatische
Wiederaufnahme; `session.recovery_blocked`). Stopp und Parken bleiben frei.

**Lebenszyklus**: `vorbereitet` wird journaliert, bevor das Ziel startet. Abbruch ist in `vorbereitet`
und `gestartet` möglich; ein Auftrag, der nach `vorbereitet` abgebrochen wurde, startet nie. Ohne
Ergebnis nach 10 Minuten (Konfiguration `secondOpinionTimeoutMinutes`) endet er `fehlgeschlagen
{ reason: "timeout" }`. Das Ergebnis liegt als Blob **an der Quelle** (`writeBlobRef` der
Quell-Session); das Ereignis an der Quelle trägt seinen Verweis (`result.blobRef`, `bytes`, `seq`).
Ein verspätetes Ergebnis nach Abbruch ändert den Zustand nicht und steuert nichts; es wird als
`session.second_opinion_late` festgehalten, damit nichts still verschwindet.

**Umgesetzt (T117.11, 17.12.2026):** Der Hub startet und begleitet das Ziel selbst (`SecondOpinionLife`,
gebunden an der Laufzeit der Sessions): nach `vorbereitet` legt er das Ziel über T117.10 an — unmittelbar
vor dem Anlegen liest er, ob der Auftrag noch offen ist, ein Abbruch gewinnt also gegen einen laufenden
Start — und trägt `gestartet { targetSessionId }` oder `fehlgeschlagen { reason }`; ein Starter, der wirft,
beendet den Auftrag vorher. Er liest das Journal des Ziels bei jedem Ereignis: eine Verneinung der
Isolation stoppt sofort, ein Zugende ohne Bestätigung nimmt kein Ergebnis an (`isolation_unconfirmed`);
`gestartet → fertig` legt die Antwort als Blob an der Quelle ab (`result { blobRef, bytes, seq }`).
`POST …/second-opinion/:requestId/abort` (nur Mensch, `sessions.second_opinion.abort`) und
`GET …/second-opinion` (Policy `read`) sind die beiden neuen Routen; `secondOpinionTimeoutMinutes`
(Standard 10) ist die Frist — die Uhr ist injizierbar. Wiederanlauf: Ziele sind an ihrem Record zu
erkennen, gelesen werden nur ihre Journale und die ihrer Quellen; ein `vorbereitet` ohne Ziel, das nie
eines bekam, gleicht der erste Blick auf die Quelle aus. Zwei Befunde aus der Code-Lesung: Ereignisse
nach dem Stopp verwirft der Hub ("adapter event after stop dropped") — ein verspätetes Ergebnis ist
eines, das zwischen Abbruch und Stopp oder während einer Pause im Journal des Ziels landet; und ein
Auftrag `fehlgeschlagen { target_interrupted }` gibt sein Ziel frei (`stopped`), statt es unterbrochen
zu lassen.

**Rollen**: Vorschau dürfen Mensch und Fleet, Versand und Abbruch nur Menschen (eigene Policy-
Operationen, kein Rückfall auf die Fallback-Regel).

### 4. Führungswechsel (Strang C)

**Anlass**: manuell („Hier weiterarbeiten") oder Providerfehler (P21, ADR-0039). Beide laufen über
`POST /api/sessions/:id/handover`; der manuelle Weg trägt `lead: true` und eine `requestId`. Der
P21-Pfad bleibt unverändert und verschiebt keine Führung.

**Führung**: In einer Kette (Ziele mit `handoverFrom`, Rückkehr) führt genau eine Session. Die
Projektion liest es aus den Ereignissen der jeweiligen Session: `führt` (ohne `lead_moving`,
oder nach `lead_arrived`), `wechselt` (nach `lead_moving` ohne Abschluss), `abgegeben` (nach
`lead_moved`). Ziel ohne `lead_arrived` lehnt Prompts ab.

**Ziel**: `new` (Adapter, Modell, Arbeitsort wie die Quelle) oder `existing` (Rückkehr in eine
verknüpfte, ruhige Session der Kette — so entsteht A→B→A mit unveränderten native IDs). Als
`existing` taugt nur eine Session, die **nicht selbst führt**: die Rückkehr geht in eine abgegebene
oder gesperrte Session, nie in die gerade führende.

**Reihenfolge**, ausgeführt in der Session-Kette der Quelle (serialisiert mit Prompts; eine zweite
gleichzeitige Übergabe endet mit 409 „Übergabe läuft bereits"; gleiche `requestId` mit anderem Inhalt
ist Konflikt):

1. *Vorbereiten*: `session.lead_moving { requestId, target }` — Quelle ruhig (kein Zug, leere
   Warteschlange), sonst abgelehnt.
2. *Ziel ohne Ausführung vorbereiten*: `new` legt den Record ohne Start an (`session.created` trägt
   `lead.requestId`, Status `stopped`, lehnt Prompts bis `lead_arrived`); `existing` legt nichts an.
3. *Quelle entschärfen*: eine lebende Quelle wird **gestoppt** (gibt die Sperre des Projektordners
   frei, bleibt fortsetzbar). Ab hier lehnt sie Prompts an allen Zustellorten ab.
4. *Verbuchen*: `session.lead_moved { requestId, to }` an der Quelle.
5. *Starten*: `new` startet mit dem Übergabetext; `existing` wird mit neuem Übergabetext
   fortgesetzt. Der Erfolg muss gemeldet sein. Danach `session.lead_arrived { requestId, from }` am Ziel.

Scheitert Schritt 2 oder 5 sicher: `session.lead_move_failed { requestId, reason }`, die Quelle ist
wieder frei, ein nie gestartetes Ziel wird archiviert.

**Wächter**: eine Funktion `leadRefusal(session)` — aufgerufen an allen Prompt-Zustellorten und unmittelbar
vor jedem `adapter.start`/`adapter.steer(prompt)`. Technische Ziele (§3) und Ziele ohne `lead_arrived`
sind dort ebenfalls abgewiesen.

### 5. Offline (K10)

Die PWA zeigt bei Zweitmeinung, Einmalwahl und Führung den letzten Stand mit Zeitstempel und sperrt
den Versand ohne Verbindung — nach dem Muster der Review-Notizen (Outbox mit Zeitstempel,
`use-review-outbox.ts`). Ein offline gewähltes Ziel wirkt nicht.

### 6. Wirkung (Strang D, T117.16)

Je Zug weist die vorhandene Ableitung aus (`deriveTurnMetrics`, `TurnMetric`) einmal aus: Modellquelle
(`angefordert` aus `session.turn_model` bzw. der dauerhaften Wahl zum Zugbeginn, `gemeldet` vom Adapter
bis Zugende, sonst `unbekannt`), Tokens, Dauer und übertragene Bytes (UTF-8 von ausgeliefertem Prompt
plus Antworten des Zuges). Keine zweite Projektion neben der bestehenden. Spiegelungsergebnisse an der
Quelle sind Rückverweise und zählen nicht erneut; fehlende Werte bleiben `null` und heißen „unbekannt".
Keine Kostenschätzung ohne Datenbasis.

**Umgesetzt (T117.16, 18.12.2026):** Die vorhandene Ableitung `deriveTurnMetrics` weist es aus
(`TurnMetric.modelSource`, `TurnMetric.bytes`, beide optional — Zeilen von davor tragen sie nicht). Die
Werte heißen am Draht `requested` / `reported` / `unknown`. Das Modell eines Zuges kommt aus dem Journal:
die Meldung des Adapters bis Zugende, sonst die Wahl des Hubs (`session.turn_model`, sonst die dauerhafte
Wahl aus `session.created`/`session.configured` zum Zugbeginn); `record.model` steht nur für Journale ohne
jede Aussage ein. Ein per K5 ausgelagerter Text wird aus seinem Blob gelesen — ist er nicht lesbar, bleibt
die Bytezahl `null`. Rückverweise `session.second_opinion*` tragen keine Nutzungsdaten der Quelle. Nicht
gezählt: Denken, Werkzeug-Ausgaben und Anhänge. Im Review gern streichbar (wie die Absätze zu T117.9–T117.11).

### 7. Empfehlung (Strang D, T117.18/19)

Die Entscheidung kommt aus P102 über einen Port; P117 baut keinen zweiten Router. Fehlt der Port, bleibt
die Wahl manuell und die Oberfläche zeigt „Manuell". Die Freigabe für eine automatische Wahl erteilt
der Mensch je Richtung gerätegebunden in den Einstellungen, der Hub führt sie als Journal-Eintrag
(`session.routing_opt_in`, Widerruf ebenso als Eintrag) und prüft sie unmittelbar vor der Zustellung;
fehlt sie oder das Kontingent, stoppt die Wahl mit sichtbarem Grund, statt still zu ersetzen.
Opt-in und Automatik werden erst nach positivem Vergleich aus §5 des Epics scharf geschaltet.

## Beispielpayloads

Alt und neu am selben Weg (`POST /api/sessions/:id/steer`):

```json
{ "kind": "prompt", "text": "Erkläre die Stelle", "inputId": "7c1e…", "clientId": "d1" }
{ "kind": "prompt", "text": "Erkläre die Stelle", "model": "opus", "inputId": "7c1e…", "clientId": "d1" }
```

Zweitmeinung — Vorschau, Versand, Abbruch:

```json
{ "requestId": "9f0c…", "kind": "diff", "subject": { "baseRef": "main", "headSha": "31172f3" },
  "adapter": "claude", "model": "opus", "blind": true,
  "chosen": [{ "name": "regel", "label": "Regeln", "ref": "AGENTS.md:12", "text": "…" }] }
{ "prompt": "…", "bytes": 42110, "missing": [],
  "parts": [{ "name": "Auftrag", "bytes": 900 }, { "name": "Diff main → 31172f3", "bytes": 41210 },
            { "name": "Auswahl · Regeln (AGENTS.md:12)", "bytes": 0 }],
  "consent": "v1.1765970000000.{…}.…", "expiresAt": "…" }
{ …derselbe Body…, "consent": "v1.…" }  →  202 { "request": { …die Absicht… }, "state": "vorbereitet" }
```

(Seit T117.11 trägt die Antwort des Versands den Stand aus dem Journal — `gestartet`, `fehlgeschlagen` oder
`abgebrochen` — und `targetSessionId`, sobald ein Ziel existiert.)

Führung, manuell, neu und als Rückkehr:

```json
{ "adapter": "claude", "model": "opus", "prompt": "…", "lead": true, "requestId": "b47a…" }
{ "target": { "kind": "existing", "sessionId": "S" }, "prompt": "…", "lead": true, "requestId": "c81d…" }
```

## Zustandsübergänge

| Objekt | Übergänge | Ereignis |
|---|---|---|
| Auftrag | vorbereitet → gestartet | `session.second_opinion` |
| Auftrag | vorbereitet / gestartet → abgebrochen | `session.second_opinion` |
| Auftrag | vorbereitet / gestartet → fehlgeschlagen; gestartet → fertig | `session.second_opinion` |
| Auftrag | abgebrochen + verspätetes Ergebnis: bleibt abgebrochen | `session.second_opinion_late` |
| Führung (Quelle) | führt → wechselt → abgegeben; wechselt oder abgegeben → führt (sicherer Fehlschlag vor oder nach dem Verbuchen, Rückholung) | `lead_moving`, `lead_moved` / `lead_move_failed`, `lead_reclaimed` |
| Führung (Ziel) | gesperrt → führt | `lead_arrived` |
| Einmalwahl | ruhig → Zug mit B → ruhig; Fehler im Zug B → ruhig | `session.turn_model`, `session.steer.model` |

## Crashfälle

| Absturz zwischen | Wiederanlauf (K7) |
|---|---|
| Einmalwahl: Absicht und Versand | Zeile `pending`: eine Wiederholung mit gleichem Hash heißt „outcome unknown", mit anderem Hash Konflikt; keine automatische Wiederholung. |
| Einmalwahl: Versand und Ack | wie oben; das Journal zeigt mit `session.main_turn_start` nach `session.turn_model`, ob der Zug lief. |
| Führung: Schritt 1 und 2 | kein Ziel mit `lead.requestId` für diese `requestId` → `lead_move_failed { reason: "hub_restart_before_target" }`, Quelle frei. |
| Führung: Schritt 2 und 5 | Ziel existiert, nie gestartet → `lead_move_failed { reason: "hub_restart_before_launch" }`, Quelle frei (fortsetzbar), Ziel wird archiviert. |
| Führung: Schritt 5 und `lead_arrived` | Ziel wird **nicht** automatisch fortgesetzt (Wächter); `lead_arrived` wird nachgetragen, die Quelle bleibt `abgegeben`. Ist das Ziel `interrupted`, entscheidet der Mensch wie bei jeder unterbrochenen Session (Reparatur/Weiter). |
| Führung: „Status unklar" | `lead_moved`, aber kein Ziel auffindbar: Quelle zeigt „Status unklar" und sperrt Prompts. Auswege: Ziel fortsetzen (trägt `lead_arrived` nach) oder `lead: "reclaim"` an der Quelle (`session.lead_reclaimed`), nur wenn keine Session der Kette führt. |
| Zweitmeinung: `vorbereitet` und Ziel | Ziel an `handoverFrom` und `session.created` wiederfinden: gefunden → `gestartet` nachtragen; nicht gefunden → `abgebrochen { reason: "hub_restart_before_target" }`. |
| Zweitmeinung: `gestartet` und Ergebnis | Ziel `interrupted` → `fehlgeschlagen { reason: "target_interrupted" }`; der Wächter verhindert die automatische Wiederaufnahme des Ziels. |
| Zweitmeinung: Abbruch und Stopp | Auftrag `abgebrochen` → der Stopp des Ziels wird nachgeholt, falls es noch läuft. |

## Verworfene Wege

- **`configure` → Prompt → `configure`**: bleibt nach einem Fehler am zweiten Modell hängen (PM117-1).
- **Prozess-Kill im Adapter** für die Einmalwahl: löst die Worker-Exit-Heuristik aus (Unterbrechung
  nach 250 ms, dann Wiederaufnahme auf A); bestehende Neustarts laufen darüber hinaus hub-seitig.
- **Modell in der stdin-Zeile oder im ACP-Prompt**: keins von beiden kennt das Protokoll.
- **Neuer Session-Status „vorbereitet"**: `VALID_TRANSITIONS` ist eingefroren (`interrupted-status.test.ts`).
- **Eigene Spalte `lead_from`** und ein Journal-Durchlauf aller Sessions beim Wiederanlauf: das Ziel ist über `handoverFrom` und `session.created` findbar, ohne zweite Wahrheit.
- **Sandbox nach ADR-0122 als Voraussetzung**: nicht umgesetzt; bis dahin bleiben Ziele auf dem eigenen Hub und Review-Ziele auf leeres Verzeichnis und bestätigte Form beschränkt.
- **Eigener Router in P117**: P102 bleibt zuständig.

## Konsequenzen

- **Verträge, additive**: `SteerInput.model`; `HarnessFeatures.turnModel`, `HarnessFeatures.isolatedReview`;
  `SessionSpec.args` (adapter-spezifisch: `turnModel`, `oneTurn`, `secondOpinion`); `SessionRecord` bleibt
  unverändert; neue Ereignisarten (`session.turn_model`, `session.second_opinion*`, `session.lead_*`,
  Adapter-Bestätigungen); `TurnMetric` (`modelSource`, `bytes`); Policy-Operationen. Alte Journale bleiben
  lesbar; fehlende Felder heißen „nicht vorhanden".
- **Schemen**: `session_inputs` um `content_hash` und `state` (nächste freie Migration; Fixture
  `db-schema.sql` und `db-schema.test.ts` ziehen nach); `turn_metrics` um `model_source` und `bytes`.
- **Wächter-Dateien** (`route-inventory.txt`, `db-schema.sql`) ändern sich bewusst im jeweiligen PR und
  werden dort für die Kreuzfreigabe ausdrücklich benannt.
- **Neue Routen** nur für die Zweitmeinung (Vorschau, Versand, Abbruch, Lesen); Einmalwahl und Führung
  nutzen bestehende Wege.
- **Fremdhost-Ziele** (Aufrufer der Klasse `fleet`) sind für Einmalwahl, Zweitmeinung und Führung gesperrt, bis ADR-0119 und ADR-0122 umgesetzt sind.
- **Alt-Hub, neuer Client**: ein Hub ohne die Fähigkeit würde `model` und `lead` still verwerfen; die PWA bietet die Wahl deshalb nur, wenn der Hub `turnModel`/`isolatedReview` meldet, und wertet das Echo aus (`session.steer.model` bzw. den Link).
- **Live belegt (17.12.2026, Claude Code 2.1.351):** `--resume <id> --model B` bindet B an den Zug
  (T117.5) — Claude meldet `turnModel: "restart"`; die Isolationsform hielt in sechs Läufen mit Köder
  (T117.10) — Claude meldet `isolatedReview`. Messwerte und Grenzen stehen in der
  [Retro des Epics](../../epics/EPIC-P117-multi-modell-sessions.md#retro) (AC-P117-1, AC-P117-6).
  **Offen** und nach P000 verschoben (T000.63, T000.64) bleibt die Abnahme am eigenen Rechner und
  unter dem Hub-Runner: nicht gemessen sind der Abbruch mitten im Einmalzug, Hooks installierter
  Plugins und verwaltete Einstellungen. Der Lauf durch den echten Hub-Runner ist nicht automatisch
  belegt; die Bestätigung im Lauf ersetzt niemanden, der die Form am eigenen Rechner gegen einen Köder
  prüft.
- **Offline (§5), Stand 18.12.2026 ([#1448](https://github.com/securesight-ai/AncientVoid/pull/1448)):** belegt sind
  die Zweitmeinung (`second-opinion.spec.ts`), die gesperrte Einmalwahl (`modus-modell.spec.ts`) und die Führung
  (`session-continuation.spec.ts`, siehe den Nachtrag T117.21 unten). Nicht belegt: der offline geöffnete Dialog und
  die offline geöffnete Session — die E2E-Konfiguration blockiert den Service Worker, ohne seinen Cache ist die
  Übersicht offline nicht erreichbar.
- **Empfehlung (§7):** nicht umgesetzt. Ohne Port bleibt die Wahl manuell; T117.18/19 warten auf P102.

## Nachtrag T117.14 (17.12.2026) — wie §4 umgesetzt ist

- **Start am Ziel angemeldet:** Schritt 5 schreibt zuerst `session.lead_moving { requestId, target }` auch **am Ziel**
  (dort `moving`), dann startet er, erst nach gemeldetem Erfolg folgt `lead_arrived`. Der Wiederanlauf unterscheidet
  so drei Lagen des Ziels: nie gestartet (`locked` bzw. `moved`), Start angemeldet ohne Meldung
  (`lead_move_failed { reason: "hub_restart_during_launch" }`), gestartet und nicht angekommen (Ankunft nachtragen).
- **Inhalt der Auftrags-ID:** `session.lead_moving` trägt optional `contentHash` (SHA-256 über Quelle, Ziel und
  Übergabetext). Fehlt das Feld, ist der Inhalt „unbekannt" — ein erneuter Auftrag unter derselben ID ist Konflikt.
- **„Status unklar"** steht im Ablehnungssatz des Wächters und als `session.recovery_blocked` an der Quelle.
  `lead: "reclaim"` setzt wartende Ziele der Kette auf `lead_moved { to: Quelle }` und verlangt, dass keine Session
  der Kette führt oder arbeitet. Ein gesperrtes Ziel fortzusetzen („trägt `lead_arrived` nach") ist nicht umgesetzt;
  der Weg ist: Ziel stoppen, dann zurückholen.
- **Technische Ziele** im Wächter erkannt an `session.created.technical` (Prädikat aus T117.4): nach dem ersten Start
  gesperrt. Ein Ziel der Führung zählt dafür nicht — seine Sperre ist der Zustand `locked`.

## Nachtrag T117.21 (18.12.2026) — wie §5 für die Führung umgesetzt ist

- **Zeitstempel der Führung:** die Hub-Zeit des jüngsten bekannten Ereignisses der Session (`lastKnownAt` in der
  Faltung der PWA), nicht die Uhr des Geräts — sie gehört zum Stand und steht ohne Verbindung still. Ohne lesbares
  Ereignis sagt der Kopf „kein vom Hub bestätigter Stand“ statt zu schweigen.
- **Gesperrt ohne Verbindung:** „Hier weiterarbeiten“ (der Dialog lädt dann nichts und zeigt die Sperre statt eines
  Netzfehlers) und „Führung zurückholen“. Kommt die Verbindung wieder, lädt der Dialog nach: ein leerer
  Übergabetext bekommt den Stand des Hubs, eigener Text bleibt.
- **Das Ziel einer abgegebenen Führung wird nur online geprüft:** offline bleibt der letzte Stand — ein Netzfehler
  ist kein „nicht auffindbar“ —, online wird die Prüfung wiederholt.
- **Belegt** in `e2e/specs/session-continuation.spec.ts`, je in mobile, tablet und desktop: „offline: Führung und
  Sperrgrund bleiben an der Quelle stehen…“, „offline: „Hier weiterarbeiten“ ist gesperrt…“ und die Offline-Phase
  von „Status unklar“. **Nicht belegt:** der offline geöffnete Dialog und die offline geöffnete Session — die
  E2E-Konfiguration blockiert den Service Worker, ohne seinen Cache ist die Übersicht offline nicht erreichbar.

## Verweise

- [EPIC-P117](../../epics/EPIC-P117-multi-modell-sessions.md) · BUG-0414 (Claude-Adapter verliert nach Neustart das Modell)
