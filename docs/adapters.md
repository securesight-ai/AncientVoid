# Adapter-Contract — eigene Provider, Coding-Tools & lokale Coding-Systeme

**Art:** referenz

Der Adapter-Contract ist die einzige Nahtstelle zwischen Hub und Fremdwelt.
Alles, was der Hub von einem Provider weiß, steht in
`packages/contracts/src/harness/adapter.ts`.

## Die fünf Fragen eines Adapters

| Frage | Antwort im Contract |
|---|---|
| Was kannst du? | `capabilities()` → `{reasoning, tools, cost, steer, usage}` |
| Wie startest du? | `start(spec, ctx) → handle` |
| Was passiert? | `ctx.emit(EmittedEvent)` — jederzeit, push-Modell |
| Wie steuert man? | `steer(handle, input, ctx) → Ack` (prompt/stop/park/resume) |
| Wie gesund bist du? | `status(handle) → HealthReport` |

Optional: `recover(sessionId, lastSeq, ctx)` — Reattach/Neustart nach
Hub-Crash (K7). Ohne `recover` gilt eine Session nach Crash als `error`
(sicher, aber nicht resilient).

## AdapterContext — das ganze SDK

[ADR-0076](adr/0076-session-aktivitaet-und-wiederaufnahme.md) ergänzt optional
`activity()` (strukturierte offene Arbeit), `interrupt()` (unbeabsichtigter
Laufverlust) und `turnActive` (Wiederanlauf eines offenen Hauptzugs).
`promptDelivery: "next-turn"` delegiert Folgeeingaben an die persistente
Hub-Queue. Adapter mit echtem Eingabekanal im laufenden Zug erklären zusätzlich
`midTurnInput: true` (Pi; claude via Streaming-Input-Prozess, ADR-0098; `acp`, wenn die
Config mit `steerMethod` die Erweiterungsmethode des Agenten nennt, `_…` mit Parametern wie
`session/prompt` — ACP selbst kennt kein Lenken) —
dann ist „jetzt lenken“ wählbar und `sendQueuedNow` liefert mitten im Zug.
Details: [Wiederaufnahme und Hintergrundarbeit](interrupted-sessions.md).

| Mittel | Zweck | Regel |
|---|---|---|
| `ctx.sessionId` | Identität | für `handle.sessionId` nutzen |
| `ctx.emit(event)` | Events senden | Hub setzt `seq`/`ts`; `summary` ≤ 200 Zeichen |
| `ctx.blob(data)` | Großes auslagern | alles > ~2 KB gehört in den Blob (K5) |
| `ctx.spawnWorker(cmd)` | Prozess starten | **nie** selbst `child_process` — nur über den Runner (attachbar, reapbar) |
| `ctx.log(level, msg)` | Diagnose | geht in Hub-Log, nie in den Event-Stream |
| `ctx.signal` | Stop/Park | muss jeden laufenden Fetch/Stream sofort abbrechen |
| `ctx.workdir` | Arbeitsverzeichnis | Projekt bzw. (ab P2) Worktree |
| `ctx.spawnWorker(cmd, { stdin: "pipe", persistent: true })` | dauerhafter Agent (JSON-RPC über stdio; claude Streaming-Input, ADR-0098) | Züge dann selbst mit `ctx.turn("working"/"idle")` melden (ADR-0013 Nachtrag) |
| `ctx.requestToolPermission(req)` | vor einem Tool fragen (T7.2) | Antwort `deny` heißt: nicht ausführen; nie selbst „immer erlauben“ |
| `ctx.permissionBridge()` | MCP-Brücke für CLIs, die per MCP fragen (claude `--permission-prompt-tool`) | Token darin nie loggen |

### ACP-Harnesses ohne eigenen Code

Jeder Agent, der das Agent Client Protocol spricht, läuft über
`@ancientvoid/adapter-acp` — nur Konfiguration:

```json
{ "id": "copilot-acp", "module": "@ancientvoid/adapter-acp", "config": { "preset": "copilot" } }
{ "id": "opencode-acp", "module": "@ancientvoid/adapter-acp", "config": { "preset": "opencode" } }
{ "id": "dsh", "module": "@ancientvoid/adapter-acp", "config": { "preset": "dsh" } }
{ "id": "mein-agent", "module": "@ancientvoid/adapter-acp", "config": { "command": ["mein-agent", "--acp"], "label": "Mein Agent" } }
```

P129 ergänzt die Presets `qwen`, `kimi`, `vibe`, `goose`, `cline`, `openhands`,
`crush` und `openclaw`. Je gewünschtem Dienst eine Registrierung wie oben mit eigener ID
und dem Preset eintragen. Das passende CLI muss lokal eingerichtet sein. Die Einträge sind
experimentell, der ACP-Testagent deckt den Protokollweg ab. Bis zur Einzelprüfung bleiben
Modellwechsel und Bildübergabe aus. Nur bei explizitem Bedarf lädt der Adapter die Laufzeit
und liest die referenzierten Umgebungsdateien. Ein Katalogaufruf kann eine solche Nutzung sein.

ACP-Handshake am 28.12.2026 auf omarchy (`initialize`, P0038): `qwen-code --acp` 0.33.1,
`vibe-acp`, `goose acp` 1.64.0, `cline --acp` 3.0.77, `openhands acp`, `crush acp` 1.2.1 und
`freehand acp` 0.2.1 antworten. Auf omarchy ist `qwen` ein eigenes Skript; Qwen Code heißt dort
`qwen-code`, also `"command": ["qwen-code", "--acp"]` statt des Presets. `kimi acp` (kimi-cli 1.52)
beendet sich mit dem Hinweis, dass kimi-cli eingestellt ist (Nachfolger: Kimi Code CLI).
`openclaw acp` braucht ein laufendes OpenClaw-Gateway.

**OPPi** baut auf pi auf und nimmt dessen Optionen (`-p --mode json`, `--mode rpc`, `--model`, `-e`). Es läuft
deshalb über `@ancientvoid/adapter-pi`, nicht über ACP (OPPi 1.2.0 hat kein ACP):

```jsonc
{ "id": "oppi", "module": "@ancientvoid/adapter-pi", "config": {
    "command": "oppi",
    "extraArgs": ["-e", "/home/<user>/.local/lib/ancientvoid-evo/pi.mjs"],  // EVO-Modelle; OPPi lädt pi-Erweiterungen nicht selbst
    "sessionsDir": "/home/<user>/.oppi/agent/sessions",                   // absolut, kein ~
    "model": "…", "envFiles": { … }                                       // wie beim pi-Eintrag
} }
```

OPPi hat eigene Sitzungen unter `~/.oppi/agent`. Modelle und Logins teilt es mit pi über Symlinks
`~/.oppi/agent/models.json` und `auth.json` → `~/.pi/agent/…`. Live geprüft am 28.12.2026: `oppi -p --mode json`
mit `av-evo/muse-glimmer-1.5-30b-uncensored` antwortet (P0038 V3).

**dsh (DeepSeek Harness, `dst` ist nur dessen Terminal-Oberfläche):** Der Hub startet
`dsh --profile acp`, der PC `dst` mit dem Profil `dsh-tui`. Beide Profile haben eigene Einstellungen
(`~/.dsh/profiles/<profil>/cordis.patch.yml`) und erben nichts voneinander. Damit Handy und PC
dieselben Provider und Modelle sehen, steht derselbe Provider-Block in beiden:

```yaml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      zai:     { apiKeyEnv: ZAI_API_KEY }          # GLM-4.7 … GLM-5.4
      google:  { apiKeyEnv: GEMINI_API_KEY }       # Gemini (23 Modelle)
      evo-local:                                    # llama.cpp auf gpubox, OpenAI-kompatibel
        displayName: Evo Local (gpubox)
        api: openai-completions
        baseURL: https://gpubox.tailnet-example.ts.net/v1
        apiKeyEnv: GPUBOX_API_KEY
        models: [{ id: halogen-qwen3.8-flash-next-uncensored-iq4xs, name: Halogen Qwen3.8 Flash, contextWindow: 216064, maxTokens: 65536, input: [text] }]
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config: { provider: zai, model: glm-5.4 }
```

Die Schlüssel stehen **nicht** im Patch, sondern in `~/.dsh/.env` (Modus 0600; `dsh` liest sie selbst, auch
ohne Variablen in der Shell oder im Hub-Dienst): `ZAI_API_KEY`, `GEMINI_API_KEY`, `GPUBOX_API_KEY`. Das
Rechte-Preset steht nur im PC-Profil (`danger-full-access`); der Hub setzt `DSH_PERMISSION_MODE=read-only`
und fragt am Handy. Die Modellliste (alle Provider und Modelle von dsh) holt der Adapter über ACP
`session/new`; den Default fürs Startformular setzt `"model": "zai/glm-5.4"` in der Adapter-Config
(das jeweils neueste Modell — am 30.11.2026 von 5.3 auf 5.4 gehoben; der Hub liest die Config nur beim Start).
Weitere Provider: dort ergänzen, den Schlüssel in `~/.dsh/.env` ablegen; sie erscheinen ohne Codeänderung.

**DeepSeek-API (Token-Abrechnung):** DeepSeek rechnet pro Token ab, nicht über ein Kontingent. Der Provider
`deepseek-api` steht im selben Block (`baseURL: http://127.0.0.1:17394/v1`, Modelle `deepseek-flash`,
`deepseek-v4-pro`). Der Schlüssel liegt beim [Zugangs-Vermittler](zugaenge-vermittler.md) unter
`DEEPSEEK_API_KEY`; die Regel `deepseek-api` (Port 17394, `upstream` `https://api.deepseek.com`, `header`
`authorization`, `value` `Bearer {secret}`) hängt ihn an. `apiKeyEnv` zeigt nur auf einen Platzhalter in
`~/.dsh/.env`. Die Adapter-Config bekommt eine Preisliste, dann schätzt der Hub die Kosten je Zug:

```json
{ "id": "deepseek", "module": "@ancientvoid/adapter-acp", "config": { "preset": "dsh", "model": "deepseek-api/deepseek-flash",
  "pricing": { "deepseek-flash": { "input": 0.15, "output": 0.6, "cacheRead": 0.003, "peak": { "factor": 2, "hoursUtc": [[1, 4], [6, 10]] } } } } }
```

Preise sind USD je 1 Mio. Token; der Schlüssel ist ein Teilstring der Modell-ID (der längste gewinnt, `"*"` gilt
für jedes Modell). `peak` verdoppelt den Preis Mo–Fr in den UTC-Stunden (Stand 22.12.2026 laut
api-docs.deepseek.com/quick_start/pricing — bei Preisänderung hier nachziehen). Mit `pricing` meldet der
Adapter `cost: true`, jeder `acp.turn_end` trägt `costUsd` mit `costSource: "estimated"`. Die PWA zeigt die
Sitzungskosten (`≈ 0,04 $`) in der Statuszeile an der Stelle der Kontingent-Prozente; ein echtes Kontingent
(`usage: true`) hat Vorrang. Annahme: dsh meldet `inputTokens` ohne Cache-Anteil (wie opencode/omp) — am
echten Lauf prüfen, sonst werden die Kosten zu hoch geschätzt.

**Nicht über dsh nutzbar:** Claude, Codex, Cursor und Copilot laufen über Abonnements ohne API-Schlüssel.
Sie sind im Hub eigene Adapter (`claude`, `codex`, `cursor`, `copilot`) und am Handy wie am PC verfügbar,
aber nicht als Provider in `dst`.

Ein Befehls-Framework ohne eigenes Binary (z. B. der SecureSight-Factory,
der als Slash-Commands in Claude-Code/opencode-Sessions lebt) wird als
eigene opencode-Instanz registriert — mit Default-Modell und damit
Modell-Dropdown im Startformular:

```json
{ "id": "securesight-factory", "module": "@ancientvoid/adapter-acp",
  "config": { "preset": "opencode", "label": "SecureSight Factory", "model": "zai-coding-plan/glm-5.4" } }
```

`model` ist der Default (im Dropdown vorausgewählt und markiert, läuft bei
Sessions ohne eigene Wahl); der Katalog kommt bei `… acp`-Agenten
automatisch über die `models`-Variante des Kommandos (opencode:
`opencode models` — die GLM-Modelle von zai und die Zen-Claude-Modelle), explizit
über `modelsCommand`.

Tool-Freigaben kommen als `session/request_permission` aufs Handy. Ob ein
Agent überhaupt fragt, ist seine Einstellung — das opencode-Preset setzt dafür
`permission: ask`; andere Agenten in `docs/harness-matrix.md` prüfen.

Ein laufender Zug, in dem der Agent für `stuckTurnMs` (Default 30 min,
`0` schaltet ab) keine Meldung mehr schickt, wird vom Hub abgebrochen
(`session/cancel`, danach notfalls erzwungen beendet) und als
`provider.error` sichtbar — wartende Tool-Freigaben zählen nicht als
stumm (BUG-0032).

[ADR-0032](adr/0032-kontextfenster-transparenz.md) beschreibt Kontextfüllung
und Fenstergröße. ACP, Claude, Codex App Server und Pi RPC können native
Messungen liefern. Die Anzeige liest ältere Modellansagen über das Journal
und aktualisiert sich mit dem laufenden Event-Stream. Ohne belastbare
Fenstergröße bleibt die Prozentzahl offen.

**Je Modell statt je Instanz**: `@ancientvoid/models` pflegt eine kuratierte
Tabelle (`contextWindowFor`, Quelle models.dev — dieselbe Datenbank, die
opencode nutzt; Stand im Quellverlauf). Der Adapter legt das Fenster des
gewählten Modells auf sein `acp.model`-/`opencode.model`-Event
(`payload.contextWindowTokens`) — das gewählte Modell gewinnt gegen die
statische Capability. Einzelne Werte überschreiben oder ergänzen:
`"contextWindows": { "glm": 1000000 }` (Substring-Match auf Modell und
Rohwert). Wichtig z. B. bei GLM: glm-4.7 hat 204.800 Tokens, glm-5.2/5.3/5.4
1.000.000 — eine Zahl je Instanz wäre falsch. Unbekannte Modelle bleiben
ohne Fenster, die PWA zeigt dann keine Prozentzahl.

**pi nennt sein Fenster selbst** (BUG-0297): die Tabelle hinkt jedem neuen
Modell hinterher (glm-5.4 fiel auf die Regel `glm-5` → 204.800, während pi
mit 1 M lief und die Anzeige „Kontext 195 %" zeigte). Der pi-Adapter liest
deshalb einmal `pi --list-models` (Spalte `context`) und lässt diese Angabe
gegen die Tabelle gelten: weicht sie spürbar ab, gewinnt pi — nach seinem
Fenster verdichtet es; stimmen beide überein, bleibt der genaue Tabellenwert
(`131.1K` ist 131072 gerundet). Reihenfolge: `contextWindows` →
`contextWindowTokens` → pi → Tabelle. Schlägt das Listing fehl, gilt die
Tabelle, und das steht im Adapter-Log.

## Hermes Agent (CLI) — `@ancientvoid/adapter-hermes` (P13)

Hermes Agent (Nous Research) als vollwertiger CLI-Adapter — **ein Prozess
pro Zug** (Print-Modus, wie claude vor ADR-0098), native Resume über die
Session-ID.

```json
{ "id": "hermes", "module": "@ancientvoid/adapter-hermes",
  "config": { "command": "/pfad/zu/hermes", "extraArgs": [] } }
```

- **Spawn:** `hermes chat -q <prompt> --yolo -Q --pass-session-id`
  (Antwort auf stdout, `session_id: <sid>` auf stderr — im Hub-tmux-PTY
  aber interleaved im stdout-Pane-Capture; der Adapter parst deshalb
  stdout zeilenweise mit ANSI-Strip und nutzt stderr als Zweitquelle).
- **Resume:** erste `session_id:` wird `hermes.native_session`-Event;
  jeder Folgeprompt spawnt `hermes chat -q … --resume <sid>`. Adoption
  externer Sessions via `spec.adoptNativeSessionId`.
- **Antwort-Hygiene:** Warning-Zeilen (`Warning: …`, live per `od -c`
  verifiziert) und Resume-Chrome (`↻ Resumed session …`,
  `Model restored …`) werden herausgefiltert (in den Hub-Log geloggt),
  ANSI-Terminal-Queries und CRLF vom PTY werden gestrippt.
- **Modell:** optional `spec.model` als `model[:provider]` →
  `-m`/`--provider`; ohne Angabe gilt die hermes-eigene config.yaml
  (Provider-Unabhängigkeit).
- **Capabilities, ehrlich:** `tools` (läuft mit `--yolo`/bypass), native
  `nativeResume` (live verifiziert 03.10.2026), kein reasoning/cost/
  usage-Stream in `-Q`. Ein-Turn-Prozess: clean exit 0 = Zug beendet,
  Session idle — nicht down (BUG-0008-Lektion).
- **Live-Smoke (03.10.2026):** Session im Hub gestartet, saubere Antwort,
  native_session-Event, Resume-Steer mit Codewort-Rückruf erfolgreich,
  exit 0. Siehe `epics/EPIC-P13-hermes-adapter.md`.

## NormalizedEvent — die gemeinsame Sprache

Typen: `user | assistant | thinking | tool_use | tool_result | gate | error | system`.

- Provider-spezifische Events **müssen** gemappt werden; Unbekanntes →
  `system`-Event mit Hinweis (`adapter.degraded`-Muster), **niemals droppen**.
- Reasoning → `thinking` (komplett in Blob, Anker im Stream).
- Der Hub erzwingt K5 (Payload ≤ 4 KB) mechanisch — trotzdem bewusst emit-ten.
- Beigaben aus einem Provider-Ergebnis (`details` am `tool_result`) reisen nur,
  wenn das Ereignis mit ihnen unter der Grenze bleibt — sonst läge ein sonst
  passendes Ergebnis nur noch als Anker vor (EPIC-P119, `adapter-pi/src/k5.ts`).

## Kontingent-Fähigkeit (`usage`, ADR-0004)

`capabilities().usage: boolean` sagt, ob ein Adapter jemals einen echten
`usageQuota` auf einem `NormalizedEvent` setzt (Account-Level-Fenster wie
claudes "five_hour"/"seven_day" — nicht pro Session, siehe
[ADR-0004](adr/0004-account-level-usage-quota.md)). `false` bedeutet
**verifiziert abwesend**, nie geraten — wenn eine CLI kein Quota-Signal im
Stream trägt (heute: `codex`), bleibt `usage: false` und die PWA zeigt
„unbekannt" statt eines erfundenen Prozentwerts. Ein Adapter darf `usage:
true` nur setzen, wenn er das Feld tatsächlich befüllt — sonst zeigt der Hub
eine Zahl, für die es keine Quelle gibt.

## Resume-Befehl deklarieren (`resume`, ADR-0036)

`capabilities().resume?: { argv, ref }` benennt den CLI-Aufruf, mit dem ein
Mensch die Session **außerhalb des Hubs** fortsetzt — Template mit
`{sessionId}`/`{token}`-Platzhalter, Anzeige-only (der Hub führt ihn nie
aus). Gilt nur mit Beleg gegen die installierte CLI-Version (Handlauf oder
Adapter-Nutzung + `--help`, in der MR beschrieben); ohne Beleg wird **nichts**
deklariert — das ist der ehrliche Zustand, kein Fehler. Das Adapter-Testkit
prüft die Form (nicht-leer, Platzhalter vorhanden, gültiges `ref`); `hubctl
show` und der „PC offen"-Hinweis rendern den Befehl. Beziehung zu
`nativeResume`: unabhängig — jenes beschreibt In-Hub-Steuerung, dieses die
Fortsetzung außerhalb.

**`hub: true` (ADR-0044, EPIC-P35 T35.3):** Der Adapter opt-in't zusätzlich in
das hub-seitige „Weitermachen" nach einer Unterbrechung. Voraussetzung: der
Adapter nimmt `start({ args: { resumeSessionId } })` **ohne Prompt** an und
bleibt dabei idle (kein Prozess, keinFake-Zug) — der nächste Prompt setzt die
native Session fort. Aktuell deklariert: claude, opencode, pi, copilot, hermes
sowie maki/omp über ACP (BUG-0101). codex nicht — `codex exec resume` braucht
einen Prompt; ACP-Presets ohne Beleg bleiben draußen. Die promptlose
Übernahme meldet jeder Adapter als sichtbares System-Event (fail loud); ein
gescheitertes Fortsetzen trägt eine erkennbare Provider-Ursache als
`provider.error` (T35.4). Live-Läufe je CLI nach Hub-Neustart: ausstehend
(Aufgabe AC-P35-3).

**Verlorene native ID (BUG-0126, ADR-0070):** Kennt der Agent die übergebene
`resumeSessionId` nicht mehr („Resource not found"), wirft der Adapter sie nicht
fatal — er meldet `acp.context_lost` (`lostSessionId`, `cause`) und startet eine
frische native Session; der Prompt läuft dort, die neue Bindung folgt dem
`acp.native_session`-Fold. Die PWA bietet dazu „Hier weitermachen (Kontext neu
aufbauen)" (`POST /api/sessions/:id/repair`: tote Bindung raus, Übergabe-Entwurf
als nächster Prompt) und die Übergabe an eine andere Session.

## Zug ohne Menschen deklarieren (`headless`, ADR-0140)

`capabilities().headless?: { argv, model? }` benennt den CLI-Aufruf für **einen
Zug ohne Menschen** — der Standard, nach dem ein Loop (ralph-hub) seinen Agenten
startet. Template wie `resume`: `argv[0]` ist die aufgerufene CLI, `{prompt}`
steht genau einmal darin, kein Teil enthält Leerraum (Loops übergeben Befehle als
eine Zeile); `model` ist der Teil mit `{model}` und gehört genau dann dazu, wenn
`features.modelChoice === "start"` ist (Testkit-Invariant). Der Hub fügt den
Modellteil vor dem Prompt-Teil ein — vor einem `--`, das den Prompt abtrennt.

Gilt nur mit Beleg: ein Live-Lauf gegen die installierte CLI, der im Wegwerf-Repo
eine Datei anlegt **und committet**, ohne zu fragen (Version und Form im Commit
bzw. ADR nennen). Die Form enthält den Unattended-Schalter des Harness — ein Loop
hat niemanden zum Fragen —, aber nicht die `extraArgs` der Registrierung (deren
`--model` ist der Katalog-Default, doppelte Flags blieben). Aktuell deklariert:
cursor-agent, claude, opencode, codex
([ADR-0140](adr/0140-loop-agenten-aus-dem-katalog.md) nennt die vier belegten
Formen und Versionen). Ohne `headless` ist der Harness kein Loop-Agent; der Weg
über den eigenen Befehl bleibt.

## Automatische Kontextverdichtung

[ADR-0131](adr/0131-kontextmessung-und-fruehe-verdichtung.md) beschreibt die
Ampel und die frühe Verdichtung. Die Ampel wechselt bei 50 % auf Gelb und
bei 70 % auf Rot. Die folgenden Schwellen betreffen den jeweiligen Harness.
Ein Anbieterwechsel kann Modellfenster, Summarizer und Overflow-Verhalten
ändern.

Meldet der Harness das Ende einer Verdichtung, sendet der Adapter ein
`system`-Ereignis, dessen `payload.kind` auf `compaction_end` endet; ein
Fehlschlag trägt `success: false`, `aborted: true` oder `errorMessage`. Daran
erkennt der Hub, dass er die Sitzungsregeln erneut mitgeben muss
([ADR-0153](adr/0153-sitzungsregeln-und-fortschrittsdatei.md)).

| Pfad | Automatik und frühere Schwelle |
|---|---|
| Pi RPC | AncientVoid prüft nach dem Zug standardmäßig bei 70 %, sofern Pi Auto-Compaction meldet und `get_session_stats` das Fenster liefert. `config.autoCompactAtPercent` akzeptiert 1–99 oder `false` für nur Pis native Automatik. |
| Pi One-shot und ältere Pi-Versionen | Pi verwendet seine native Reserve. Für ein Modell mit 1.000.000 Tokens entspricht `compaction.modelOverrides["zai/glm-5.4"].reserveTokens: 300000` in Pis Einstellungen ungefähr 70 % Belegung. Per-Modell-Overrides erfordern eine Pi-Version, die sie unterstützt. [Pi-Dokumentation](https://docs.pi.dev/latest/compaction) |
| Claude Code | Native Automatik. `config.autoCompactAtPercent: 70` setzt `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` beim Start und beim Respawn. Claude wendet den Wert auf sein Auto-Compaction-Fenster an. [Claude-Referenz](https://code.claude.com/docs/en/env-vars) |
| Codex App Server und Exec | Native Automatik. `config.autoCompactAtPercent: 70` setzt für aktuelle Versionen `model_post_turn_compact_threshold_percent`. Ältere Versionen können eine absolute Schwelle über `model_auto_compact_token_limit` in Codex' Konfiguration verwenden. [Codex-Referenz](https://developers.openai.com/codex/config-reference) |
| OpenCode CLI und ACP | Native Automatik. OpenCode V2 erlaubt `compaction.buffer: "30%"` in der OpenCode-Konfiguration. V1 verwendet `compaction.reserved` als Tokenzahl. [OpenCode-Leitfaden](https://opencode.ai/docs/compaction/) · [V1-Migration](https://opencode.ai/docs/migrate-v1/) |
| Copilot CLI und ACP | GitHub dokumentiert die native Hintergrund-Verdichtung für die CLI. Für den vom Hub verwendeten ACP-Transport sind der manuelle Befehl und seine Deklaration belegt. Eine einheitliche frühere Schwelle hat der Hub hier nicht. [Copilot-Dokumentation](https://docs.github.com/en/enterprise-cloud@latest/copilot/concepts/prompting-and-context/context-management) |
| ACP OMP und Maki | Native Einstellungen im Harness. OMP bietet je nach Version `compaction.thresholdPercent` oder eine Tokenreserve. Maki bietet `agent.compaction_buffer`, standardmäßig 20 %. Die Hub-Anbindung garantiert keinen für alle Versionen identischen Schwellenwert. [OMP-Compaction](https://upd.dev/can1357/oh-my-pi/src/commit/15b16e082b8bcb9c96c5f4b784491b52cc85f1b9/packages/coding-agent/docs/compaction.md) · [Maki-Kontext](https://maki.sh/docs/context/) |
| Hermes | Hermes dokumentiert native Kompression via `compression.threshold` und optional `compression.threshold_tokens`. Die Hub-CLI übernimmt Hermes' Konfiguration. [Hermes-Konfiguration](https://hermes-agent.nousresearch.com/docs/user-guide/configuration) |
| Cursor Print, ACP dsh und benutzerdefinierte ACP-Harnesses | Auto-Compaction und früher Trigger sind für den vom Hub getriebenen Pfad nicht nachgewiesen. Eine ACP-Context-Meldung belegt die Füllung, keine Verdichtung. |
| OpenAI-kompatibler Direktadapter | Der Hub-Schalter „AncientVoid-Compaction“ aktiviert die lokale Deduplizierung älterer identischer Antworten. Eine Zusammenfassung bei einer Prozentgrenze ist für Chat Completions nicht implementiert. |
| Aider, Cursor-/Claude-Clips, Dummy | Aider läuft im Hub als Einzelzug, die Clips beobachten. Dummy ist ein Testadapter. |

**Kleines Antwort-Budget bei Pi:** Pis Zusammenfassung ist kumulativ — jede
Verdichtung soll die vorige vollständig erhalten. Bei einem Modell mit 4096
Tokens Antwort je Anfrage überwuchs sie das Budget, und jede weitere
Verdichtung scheiterte, ohne dass der Kontext je schrumpfte
([BUG-0475](../bugs/bug-0475-pi-verdichtung-laeuft-ins-antwort-budget.md)).
`bash packages/adapters/pi/install-compaction.sh` legt die Extension nach
`~/.pi/agent/extensions/ancientvoid-compaction.ts` (wie `ancientvoid-todowrite`).
Für Modelle mit höchstens 16.384 Tokens Antwort übernimmt sie die Verdichtung
in RPC und One-shot: eine ersetzende Zusammenfassung mit hartem Limit; läuft
ein Entwurf trotzdem ins Budget, zieht ein zweiter Aufruf ihn zusammen.
Scheitert der Modellaufruf, verdichtet pi selbst und meldet den Grund.

Beispiel für eine Pi-RPC-Registrierung mit früherer Verdichtung bei 60 %.
Das gehört in `adapters[].config` des Pi-Adapters.

```json
{ "mode": "rpc", "autoCompactAtPercent": 60 }
```

## Rückfragen (Pi)

Pi hat kein Fragewerkzeug und weiß ohne Hinweis nicht, dass ein Mensch
mitliest. Der Adapter hängt deshalb einen kurzen Hinweis an Pis Systemprompt:
Bei Unklarheit oder einer Entscheidung des Menschen stellt Pi eine Frage als
letzte Nachricht; was es selbst herausfinden kann, klärt es selbst. Für Hubs,
auf denen Pi unbeaufsichtigt läuft, schaltet `"askUser": false` in
`adapters[].config` den Hinweis ab (BUG-0462).

## Kontextfüllung je Harness

[ADR-0135](adr/0135-kontext-nach-nativer-verdichtung.md) legt fest, welche
Zahl als Füllstand gilt. Eine Prozentzahl erscheint, wenn der Harness die
Füllung und die Fenstergröße meldet.

| Pfad | Messung der Füllung | Fenstergröße | Ende der Verdichtung |
|---|---|---|---|
| Claude Code | `claude.context` je Modellaufruf der Hauptausführung | `modelUsage` am Zugende. Davor gilt `config.contextWindowTokens`, sonst bleibt es bei der Tokenzahl. | `compact_boundary` |
| Codex App Server | letzter Aufruf aus `thread/tokenUsage/updated` | `modelContextWindow` | `contextCompaction` |
| Codex Exec | keine, `turn.completed` summiert den Thread | – | – |
| ACP (OMP, OpenCode, Maki, dsh, eigene) | `usage_update` | `usage_update.size` oder Modellansage | OMP und OpenCode melden es |
| Pi | `get_session_stats` (RPC), sonst Usage je Antwort | RPC, Modellkatalog oder Konfiguration | `compaction_end` ohne Abbruch und Fehler |
| OpenCode CLI | `step_finish` je Schritt | Modellkatalog | wird nicht gemeldet |
| Cursor CLI | keine, das Zugergebnis summiert alle Aufrufe | – | wird nicht gemeldet |
| Copilot CLI, Hermes, Aider, Clips | keine | – | wird nicht gemeldet |

Ein Adapter meldet eine Füllung als `payload.contextInputTokens`. Zugsummen
in `usage` brauchen einen Eintrag in `USAGE_SUMS`
(`packages/contracts/src/sessions/context-usage.ts`).

## Slash-Commands deklarieren (`commands`, ADR-0042)

Die [Harness-Matrix](harness-matrix.md) zeigt die deklarierten Commands und
ihren Geltungsbereich. `npm run check:adapter-matrix` prüft beides gegen die
Adapter-Factorys, einschließlich Codex Exec, ACP-Presets und Direktadapter.

| Adapter/Harness | Evidenz für den getriebenen Modus |
|---|---|
| Claude | `/clear` und `/compact` sind für Headless dokumentiert. Claude Code 2.1.330 hat beide Befehle im Stream-JSON-Modus in einer leeren Session ohne Modellzug akzeptiert. Der Browser-Test prüft den Dispatch mit der Claude-Attrappe. |
| Codex App Server | `thread/compact/start` und `contextCompaction` sind im App-Server-Protokoll deklariert. Der Browser-Test prüft Aufruf, Abschluss und den folgenden Prompt. |
| Pi | Pi 1.6.0 hat über RPC mit synthetischer Historie und lokalem Testendpunkt eine Compaction in der verifizierten Session-Datei persistiert. |
| Aider | Aider 0.86.2 hat `/clear`, `/reset`, `/tokens` und `/add` mit `--message` ausgeführt. Der Versuch nutzte eine synthetische Datei und einen lokalen Dummy-Endpunkt. |
| ACP Copilot | 1.0.114 meldet `/compact` und `/usage` beim Start einer leeren ACP-Session. |
| ACP OMP | 19.1.1 meldet und verarbeitet `/fresh` und `/compact`. `/fresh` startet einen neuen Provider-Kontext. `/compact` wurde ohne Modell aufgerufen und meldete den fehlenden Modellzugang. |
| ACP OpenCode | OpenCode 2.1.4 hat `/compact` live ausgeführt und dabei Start und Abschluss gemeldet ([BUG-0192](../bugs/bug-0192-slash-commands-nicht-bei-allen-anbietern.md)). |
| ACP Maki | `bridgeCommands: true` aktiviert ausschließlich `/new` über einen neuen ACP-Session-Start. Die frühere init.lua-Brücke setzt ACP-Kommandos nicht zuverlässig um. |
| Direktadapter | `/compact` kürzt die nächste Anfrage. [ADR-0115](adr/0115-nativer-compact-und-direktadapter.md) beschreibt den Settings-Schalter und die Messung. |

Der Composer filtert Vorschläge nach dem Geltungsbereich. Der Hub lehnt
`/compact` bei fehlender Unterstützung ab. Andere unbekannte Slash-Eingaben
können mit einem Hinweis als Prompt gesendet werden. Für zusätzliche native
Befehle ist ein Nachweis im tatsächlich getriebenen Modus erforderlich.

## Skill-/Agent-Übergabe (`SessionSpec.args`, ADR-0005)

Es gibt **keinen** eigenen Contract-Kanal für „starte mit Skill X" — jeder
Adapter, der Skills/Agents unterstützt, liest sie aus dem bereits
bestehenden `SessionSpec.args` (adapterspezifischer Freiraum) selbst aus und
entscheidet, was das für seine CLI bedeutet (siehe
[ADR-0005](adr/0005-skill-agent-invocation-mechanism.md) für die beiden
echten, unterschiedlichen `claude`-Mechanismen). Ein Adapter ohne
verifizierten Mechanismus **ignoriert** `args.skill`/`args.agent` nicht
still — er emittiert ein sichtbares `system`-Event, das die Wahl als
wirkungslos meldet (Fail loud, `AGENTS.md` Regel 6), siehe
`packages/adapters/codex/src/index.ts`.

## Config-Validierung

Adapter-Config kommt aus `hub.config.json`. Validiere sie beim
Factory-Aufruf (zod o. ä.) und fail laut — der Hub surface-t den Fehler beim
Start und markiert den Adapter als nicht geladen.

## Testen (Pflicht vor Integration)

```bash
npm i @ancientvoid/adapter-testkit
```

```ts
import { runContractTests, assertContractGreen } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "./adapter.ts";

const results = await runContractTests(createAdapter);
assertContractGreen(results);
```

Die Suite prüft: Identität, Capabilities, Handle-Lebenszyklus,
Event-Schema-Validität, Health, Stop, Recovery-Signatur. Grün = der Hub kann
deinen Adapter laden — ohne dass der Hub dich kennt.

> **Bekannte Lücke (BUG-0004):** `runContractTests()` kann aktuell keinen
> Adapter prüfen, der `ctx.spawnWorker` aufruft — sein interner Kontext
> wirft dort immer. Betrifft jeden echten (nicht-synthetischen) Adapter.
> Workaround, bis das behoben ist: eigene Lifecycle-Tests direkt auf
> `makeRecordingContext({ spawnWorker: ... })` — siehe
> `packages/adapters/claude/test/adapter.test.ts` oder
> `packages/adapters/codex/test/adapter.test.ts` als Vorlage.

## Fixtures aufzeichnen (T1.4)

Ein Adapter-Mapping wird gegen echte, aufgezeichnete CLI-Streams getestet,
nicht gegen geratene Feldnamen — beide bisherigen Adapter (`claude`,
`codex`) wurden so gebaut, und beide zeigten dabei Abweichungen von der
ursprünglich angenommenen Event-Struktur.

```bash
node scripts/capture-adapter-fixture.mjs \
  --out packages/adapter-<name>/test/fixtures/<fall>.jsonl \
  -- <cli-kommando mit JSON-Streaming-Flag>
```

Das Skript (siehe Kopfkommentar für Details):

1. führt das Kommando aus und fängt stdout ab,
2. anonymisiert Home-Verzeichnis und Socket-Pfade,
3. scannt das Ergebnis auf secret-ähnliche Strings und **verweigert das
   Schreiben**, falls etwas auffällt (Fund muss von Hand geprüft werden),
4. schreibt erst dann die Datei.

Ein sauberer Scan heißt „nichts hat auf ein bekanntes Secret-Muster
gepasst" — nicht „nichts Sensibles enthalten". Datei vor dem Commit lesen.

In Tests: `checkFixture(path, normalizeFn)` aus `@ancientvoid/adapter-testkit`
lädt die Fixture, wendet den Normalizer auf jede Zeile an und prüft jedes
Ergebnis-Event gegen den `NormalizedEvent`-Contract (Schema, Summary-Länge)
— das ist der geteilte Teil dieses Musters. Die Mapping-Logik selbst bleibt
pro Adapter in dessen eigener `normalize.ts` (T1.1: mit nur zwei echten
Adaptern ist die tatsächliche Schnittmenge ~15 Zeilen generisches
String-Handling, keine eigene Bibliothek wert).

## Laden: drei Wege

1. **Lokale Datei/Ordner**: `"module": "./adapters/my-provider/adapter.ts"`
   (relativ zur Config-Datei).
2. **npm-Paket**: `"module": "ancientvoid-adapter-foo"` — exportiere
   `createAdapter`.
3. **Fork/PR**: Adapter nach `packages/adapter-<id>/`, Registrierung als
   Built-in + Eintrag in der README-Status-Matrix (ehrlich: `unproven`, bis
   Fixtures + Contract-Tests grün sind).

## Custom-Provider ohne Code (EPIC-P35 T35.8, ADR-0054)

Ein neuer Provider/ein neues Modell braucht **keinen Adapter-Code**, wenn ein
vorhandener Adapter das CLI erreicht. Zwei Pfade:

**1. ACP-fähige CLI** — zweite Registration desselben Adapters mit eigenem
Kommando und Label (live belegt 07.11.2026: „Mein Zweit-OpenCode“ auf
`opencode acp`, Session antwortete regulär):

```json
{
  "id": "mein-agent",
  "module": "@ancientvoid/adapter-acp",
  "config": {
    "command": ["<cli>", "acp"],
    "label": "Mein Zweit-OpenCode",
    "envFiles": { "ZHIPU_API_KEY": "~/.config/ancientvoid/glm-coding.key" },
    "stuckTurnMs": 600000
  }
}
```

`command` ersetzt das Preset (copilot/opencode/dsh/maki/omp); `label` Name im
Startformular; `envFiles` hält Schlüssel aus der Config draußen. Der Eintrag
erscheint wie jeder Adapter, mit den ehrlichen Fähigkeiten des Protokolls
(ohne Beleg deklariert ACP kein hub-Resume — oben nachlesen).

**Modelle mit Version und Effort-Stufe (claude, EPIC-P122, ADR-0158)** — der
eingebaute Katalog steht in `packages/adapters/claude/src/catalog.ts`: die Aliase
(`opus`, `sonnet` … folgen der neuesten Version) und feste IDs (`claude-opus-5-6` …),
je Modell mit den Effort-Stufen (`low` bis `max`). Ein neues Modell ist **ein
Eintrag dort** plus eine Zeile im Test `adapter.test.ts`; Hub und PWA lesen den
Katalog. Die Stufe gilt je Session (`args.effort` beim Start, `configure` danach,
`null` = Standard der CLI) und geht als `--effort` an den Prozess — sie wirkt ab dem
nächsten Prozess-Start, ein laufender Prozess behält seine. Eine Stufe, die das Modell
nicht kennt, lehnt der Hub vor dem Start ab. Mit `modelsCommand` gibt es keine
Stufen (die Liste kennt nur Ids).

**2. Modell-Katalog ohne Code** — `modelsCommand` (ADR-0054) für claude,
codex, pi, copilot, hermes und opencode: ein Kommando, das ein Modell pro
Zeile druckt (`provider/modell` oder nackte Id, optionales Label nach Tab):

```json
{ "id": "pi", "module": "@ancientvoid/adapter-pi",
  "config": { "model": "gpubox/…", "modelsCommand": ["pi", "models"],
              "contextWindows": { "flash-next": 65536 } } }
```

pi braucht dafür keine Config mehr: ohne `modelsCommand` listet es `pi --list-models`
(ADR-0060). **Eigene Modelle und Endpunkte** legt die App an („＋ Eigenes Modell /
Endpunkt“ am Modell-Dropdown): ein Eintrag im Hub-Register (alle oder gewählte
Harnesses) bzw. für pi ein Provider in `~/.pi/agent/models.json` — siehe ADR-0060.

**Anmeldung über Env (Nutzerwunsch 27.11.2026):** `pi --list-models` und `/model`
zeigen nur Provider mit nutzbarer Anmeldung — z.ai/GLM ist in pi eingebaut, taucht
aber ohne Schlüssel nie im Katalog auf. Der pi-Adapter nimmt deshalb `env` und
`envFiles` (wie ACP; Wert aus der Datei, `~/` aufgelöst — Schlüssel nie in der
Config) und reicht sie an jedes pi-Kommando durch, Listing wie Züge:

```json
{ "id": "pi", "module": "@ancientvoid/adapter-pi",
  "config": { "envFiles": { "ZAI_API_KEY": "~/.secrets/zai.key" } } }
```

Damit listet `pi --list-models` die zai-Modelle von selbst (GLM-4.7 … GLM-5.4),
wählbar im Startformular und lauffähig in den Sessions — ohne `pi /login` auf
dem Host. Alternativ bleibt `pi auth login zai` (OAuth/Key in
`~/.pi/agent/auth.json`) oder ein Provider-Eintrag in `models.json`.

**Plan-Werkzeug `todowrite`:** pi bringt keins mit. Der Adapter gibt jedem Prozess `extensions/todowrite.ts` mit `-e`
mit; `config.planTool: false` schaltet das ab. Bringt schon eine andere Extension `todowrite` mit, gilt deren Werkzeug.
Für pi außerhalb des Hubs legt `bash packages/adapters/pi/install-todowrite.sh` dieselbe Datei nach
`~/.pi/agent/extensions/`.

## Arbeitsplan je Harness (ADR-0174)

Die Session zeigt den Plan, den der Agent über sein Werkzeug meldet. Gelesen wird er an einer Stelle,
`packages/contracts/src/sessions/plan-reading.ts`; der Hub schreibt jede Änderung als `session.plan_updated`.

| Harness | Quelle | Beleg |
|---|---|---|
| Claude Code | `TaskCreate`/`TaskUpdate`, ältere Fassungen `TodoWrite`. Der Adapter setzt `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` (`config.planTools: false` schaltet ab) | Mitschnitt und Lauf durch den Hub mit 2.1.330 (28.12.2026) |
| pi | `todowrite` des Adapters; `todo` anderer Extensions | Lauf durch den Hub mit 1.6.0 (28.12.2026) |
| Codex | `turn/plan/updated` (app-server), `todo_list` (exec) | Tests am Protokoll |
| OpenCode | `todowrite` | Tests am Protokoll |
| ACP (OpenCode, Copilot, omp, …) | `plan`-Meldung des Protokolls; `todo` von omp | Tests am Protokoll |
| FreeHand (ACP) | kein Werkzeug in 0.1.4: `config.planTool: false`, dann nennt der Hub dem Agenten `hubctl plan` | Lauf durch den Hub (28.12.2026) |
| Cursor | `updateTodos` | Form nicht live geprüft |
| Copilot CLI, Hermes, Aider, eigene Adapter | kein Plan im Strom: `hubctl plan`, sofern der Agent Befehle ausführen kann | `session-plan.routes.integration.test.ts` |

Ein eigener Adapter meldet seinen Plan als `tool_use` mit `payload: { name: "todowrite", input: { todos: [{ content, status }] } }`.

## Modellanbindung je Harness (Nutzerentscheid 27.11.2026)

claude, cursor und codex laufen bewusst auf ihren Standard-Modellen (Abonnement-
CLIs, keine Config-Fläche). Alle modellflexiblen Harnesses folgen **einem** Muster:
Credentials per `env`/`envFiles` (Variable → Datei, `~/` aufgelöst — Schlüssel nie
in der Config), Katalog und Züge laufen mit derselben Env:

| Harness | Modelle erscheinen über | Beispiele lokal + Cloud |
|---|---|---|
| pi | `pi --list-models` (Provider mit Anmeldung) | Cloud: `ZAI_API_KEY` (GLM-4.7 … 5.4); lokal: Provider in `~/.pi/agent/models.json` (z. B. gpubox, llama.cpp, Ollama — `openai-completions`, baseUrl) |
| ACP: dsh, maki, omp | Agent-Antwort der ACP-Session (`probeModelCatalog`) bzw. `modelsCommand` | Keys je Agent, z. B. `ZHIPU_API_KEY`/`ZAI_API_KEY` via `envFiles`; dsh-Provider in dessen eigener Config (`apiKeyEnv`) |
| opencode | `opencode models` (konfigurierte Provider) | Cloud: Keys der Provider aus `~/.config/opencode/opencode.json` via `envFiles`; lokal: Ollama/Llama-Provider in der opencode-Config |
| aider | kein List-Kommando verifiziert — Auswahl über das Hub-Register (ADR-0060), freie Eingabe | GLM Coding Plan: nicht. Lokal: `apiBase`/`apiKeyFile` auf Ollama/gpubox, Modell `openai/<id>`; andere Cloud nur mit eigenem API-Zugang |

**GLM Coding Plan — Werkzeugliste (P87):** z.ai erlaubt den Plan nur in den
[unterstützten Werkzeugen](https://docs.z.ai/devpack/tool/others) (Claude Code,
Codex, OpenCode, Pi, Cursor). maki, omp und aider stehen nicht darauf — GLM dort
nur lokal. Die Benchmark-Konfiguration lehnt Cloud-Zellen mit GLM in diesen drei
Harnesses ab.

Fehlt die Anmeldung, scheitert der Zug sichtbar beim Provider (ADR-0054/0060 —
nie ein Ersatzmodell). Session-eigene Env (`spec.env`) gewinnt überall über die
Config-Env.

Ohne `modelsCommand` bleibt die Modellwahl sonst freie Eingabe (Durchreichen an die
CLI — ein unbekanntes Modell scheitert sichtbar beim Provider, nie still als
Ersatzmodell). `contextWindows` (opencode, pi) schlägt die kuratierte
Tabelle aus ADR-0032; bei pi liegt vor der Tabelle noch pis eigene Angabe
aus `pi --list-models` (BUG-0297, oben). Die Abgrenzung zu P30 (Plugin-Distribution) und P31
(kurativer ACP-Katalog mit Probe) steht in ADR-0054.

## Anti-Patterns (Review-Blocker)

- Imports aus `@ancientvoid/core` / `@ancientvoid/server` oder direkter Dateisystem-Zugriff
  auf Hub-Daten.
- Eigenes `child_process.spawn` statt `ctx.spawnWorker`.
- Polling-Schleifen ohne `ctx.signal`-Abbruch.
- `capabilities()`, die mehr verspricht als der Code hält.
- Secrets in Events, Logs oder Config-Defaults.

## Harnesses vergleichen

Unter **Statistik → Evaluation → Harnesses** kannst du die Datei `trials.csv.gz`
aus den [Leaderboard-Ergebnissen](https://huggingface.co/buckets/harness-hub/harness-leaderboard/tree/results)
oder eine CSV gleichen Formats importieren. Die Obergrenze beträgt 128 MiB entpackt.
Die App speichert die Zusammenfassung im Browser. Das angezeigte Datum ist der Importzeitpunkt.
Die erwarteten Spalten stehen in dieser Beispielzeile mit Kopfzeile.

```csv
harness,model,effort,benchmark,task,verdict,cost_usd,agent_s,harness_version,attempt
beispiel,modell-a,default,bugfix,fall-1,pass,0.12,32,v1,1
```

Wähle die Aufgabe und danach bei Bedarf ein bestimmtes Modell und den Effort.
Vergleiche nur Läufe mit gleichen Testbedingungen. Die App prüft die Aufgaben- und
Versuchskennungen. Qualität ist der Mittelwert der Erfolgsquoten je Aufgabe.
Die günstigste und schnellste Variante erhält in der jeweiligen Kategorie die volle
Punktzahl. Gleiche Werte tragen gleich viel bei. Fehlende Kosten oder Zeiten sperren
das Ranking, solange die betreffende Kategorie Gewicht hat. Lokale Serien bleiben
getrennt und verwenden die Fehlerquote des Prüfstands.

**Übernehmen** prüft Modell und Effort im Katalog des registrierten Adapters.
Du kannst die Auswahl im Formular ändern. Erst der Startknopf startet die Session.

## Persönliche Berichtsseiten

Eine Hub-Administration kann in `hub.config.json` für jedes authentifizierte
Gerät passende Ziele eintragen. Das folgende Beispiel verwendet Platzhalter.

```json
{
  "reportServices": [
    {
      "owner": "pixel",
      "kind": "artex",
      "id": "local",
      "statusUrl": "https://service.example/health",
      "reportsUrl": "https://service.example/reports"
    }
  ]
}
```

`owner` entspricht dem Gerätelabel. Verwende je Person getrennte Labels und
vergib jede ID pro Label nur einmal. Als Typ sind `artex` und `strix` möglich.
Verwende HTTPS ohne Zugangsdaten, Parameter oder Fragment. HTTP ist nur am
Loopback erlaubt. Der Hub fragt die Statusadresse ab, der Browser öffnet die
Berichtsseite. Beide müssen vom jeweiligen Gerät erreichbar sein. Eine Anmeldung
und die Zugriffskontrolle für Berichte bleiben Aufgabe des Dienstes.

Unter **Einstellungen → Verbindungen** wählst du einen freigegebenen Dienst,
prüfst die Erreichbarkeit oder trennst die Verknüpfung. Das Trennen beendet
keine Anmeldung am externen Dienst.
