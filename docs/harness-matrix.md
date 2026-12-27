# Harness-Matrix (ADR-0018)

**Art:** referenz

Was jede Session eines Harness wirklich kann. Das ersetzt „Steer vorhanden“.
Die Spalten entsprechen `capabilities().features` bei **Standard-Konfiguration**
des Adapters. `npm run check:adapter-matrix` vergleicht diese Tabelle mit dem
Code und bricht bei Abweichung ab.

Zeichen: ✓ kann es, — kann es nicht. Tool-Gate: `native` fragt pro Tool,
`sandbox` Tools in OS-Sandbox ohne Nachfrage, `allowlist` feste Liste ohne
Nachfrage, `bypass` alles ungefragt, `none` keine Tools unter Kontrolle
dieser Session. Command-Geltung: `start` beim Start, `steer` im
Folgezug und `both` in beiden Fällen. Einmalzug ([ADR-0155](adr/0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md)):
„nein“ meldet die Fähigkeit nicht, „Konfiguration“ meldet sie erst mit dem
Schalter `turnModel: true`, „✓“ meldet sie schon in der Standard-Konfiguration.
Isoliertes Review ([ADR-0155](adr/0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md)
§3, `isolatedReview`): „✓“ liest eine Zweitmeinung ohne ausführbare Werkzeuge und ohne
Arbeitsbaum — nur mit Live-Beleg; „—“ bleibt gesperrt.
Die Tabelle beschreibt die
Deklarationen. Live-Belege stehen bei den jeweiligen Adapterpfaden.

<!-- harness-matrix:start -->
| Adapter | geprüfte CLI | Folgeprompt | Anhalten | Tool-Gate | Rückfragen | Modellwahl | Agenten | Bilder | Dateien | Abzweig | Modell wechseln | Einmalzug | Modi | Skills | Isoliertes Review | Commands (scope) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| claude | 2.1.280 | ✓ | ✓ | native | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | auto, manual, plan, acceptEdits, dontAsk, bypassPermissions | ✓ | ✓ | `/clear:both`, `/compact:both` |
| codex | 0.156.1 `app-server` | ✓ | ✓ | native | ✓ | ✓ | — | ✓ | ✓ | — | — | nein | — | — | — | `/compact:steer` |
| opencode | 1.18.32 | ✓ | ✓ | allowlist | — | ✓ | ✓ | ✓ | ✓ | — | ✓ | nein | — | ✓ | — | — |
| copilot | 1.0.88 | ✓ | ✓ | bypass | — | ✓ | ✓ | — | — | — | — | nein | — | — | — | — |
| pi | pi coding agent 1.4.0 (`pi -p`), 2026-10-26 | ✓ | ✓ | bypass | — | ✓ | — | — | — | — | ✓ | nein | — | — | — | `/compact:steer` |
| aider | 0.86.2 | — | ✓ | bypass | — | ✓ | — | — | — | — | — | nein | — | — | — | `/clear:start`, `/reset:start`, `/add:start`, `/tokens:start` |
| hermes | hermes-agent venv, 03.10.2026 | ✓ | ✓ | bypass | — | ✓ | — | — | — | — | — | nein | — | — | — | — |
| cursor-clip | Cursor state.vscdb | — | — | none | — | — | — | — | — | — | — | nein | — | — | — | — |
| claude-clip | Transcript JSONL | — | — | none | — | — | — | — | — | — | — | nein | — | — | — | — |
| dummy | — | ✓ | ✓ | none | — | — | — | — | — | — | — | Konfiguration | — | — | ✓ | `/compact:both` |
| acp · copilot | 1.0.88 `--acp` | ✓ | ✓ | native | — | — | — | ✓ | ✓ | — | — | nein | — | — | — | `/compact:both`, `/usage:both` |
| acp · opencode | 1.18.32 `acp` | ✓ | ✓ | native | — | ✓ | — | ✓ | ✓ | — | ✓ | nein | — | — | — | `/init:both`, `/review:both`, `/compact:both` |
| acp · dsh | 0.2.1-rc.2 `--profile acp` | ✓ | ✓ | native | — | ✓ | — | — | ✓ | — | ✓ | nein | — | — | — | — |
| acp · maki | 0.6.5 `maki acp` | ✓ | ✓ | native | — | ✓ | — | ✓ | ✓ | — | ✓ | nein | — | — | — | — |
| codex · exec | `codex exec` | ✓ | ✓ | sandbox | — | ✓ | — | — | — | — | — | nein | — | — | — | — |
| cursor | `cursor-agent -p` | ✓ | ✓ | allowlist | — | ✓ | — | — | — | — | — | nein | — | — | — | — |
| acp · omp | 19.1.1 `omp acp` | ✓ | ✓ | native | — | ✓ | — | ✓ | ✓ | — | ✓ | nein | — | — | — | `/fresh:both`, `/compact:both` |
| acp · maki mit Brücke | `bridgeCommands: true` | ✓ | ✓ | native | — | ✓ | — | ✓ | ✓ | — | ✓ | nein | — | — | — | `/new:both` |
| acp · eigener Befehl | generischer ACP-Adapter | ✓ | ✓ | native | — | ✓ | — | ✓ | ✓ | — | ✓ | nein | — | — | — | — |
| OpenAI-kompatibler Direktadapter | Chat Completions SSE | ✓ | — | none | — | — | — | — | — | — | — | nein | — | — | — | `/compact:steer` |
<!-- harness-matrix:end -->

## Belege je Zeile

- **claude:** Modus und Modell (ADR-0033): `--permission-mode` und `--model` bei jedem Spawn, auch
  bei `--resume` (gegen claude 2.1.288 geprüft: Haiku→Sonnet, Modus `auto`, gleiche Session-ID),
  `adapter.test.ts` „ADR-0033“. Folgeprompt/Anhalten über `--resume` bzw. Prozessende:
  `packages/adapters/claude/test/adapter.test.ts` gegen echte Captures
  (`test/fixtures/*.jsonl`), E2E `session.spec.ts`. Modellwahl: Kürzel aus
  `claude --help` (2.1.280). Agent: `--agent` (ADR-0005). Tool-Gate
  `native` (T7.2): `--permission-prompt-tool` über die MCP-Brücke des Hubs,
  Rückfragen (`AskUserQuestion`) auf demselben Weg — Hub-Integration
  `apps/hub/test/modules/approvals/tool-permissions.test.ts`, Brücke
  `apps/gateway-mcp/test/permission.test.ts`, E2E `harness.spec.ts` (Erlauben,
  Ablehnen, Rückfrage). `permissionPrompts: "off"` → `allowlist`,
  `--dangerously-skip-permissions` → `bypass`. Steuerbare Prozesse starten mit
  `--allow-dangerously-skip-permissions` (BUG-0488, live gegen **Claude Code
  2.1.353** am 27.12.2026): „Alles erlauben“ ist damit im laufenden Prozess
  wählbar; der Schalter setzt keinen Modus und umgeht keine Prüfung. Einmalzug
  (ADR-0155, T117.5):
  live gegen **Claude Code 2.1.351** am 17.12.2026, sechs Aufrufe —
  `--resume <id> --model opus` läuft auf `claude-opus-5-5` (Init-Zeile, dieselbe
  Session-ID); ein Fortsetzen **ohne** `--model` bleibt auf `claude-opus-5-5`
  (die CLI merkt sich das Modell der letzten Zug — der Adapter übergibt die
  dauerhafte Wahl deshalb bei jedem normalen Start und lehnt den Einmalzug ohne
  sie ab); ein vollständiger Modellname wird auf Resume angenommen; ein
  unbekanntes Modell endet mit `result.is_error` und Exit 1. Am Prozess-Stub:
  `packages/adapters/claude/test/one-turn.test.ts` (A/B/A, Fehler, Abbruch,
  Wiederanlauf); durch den Hub mit steuerbarem Runner:
  `apps/hub/test/features/sessions/turn-choice-claude.integration.test.ts`.
- **codex:** Standard ist seit T7.2 `mode: "app-server"` — ein dauerhafter
  `codex app-server` je Session: Befehle und Dateiänderungen fragen vorher
  (`approvalPolicy: "untrusted"`, nie „für die Session erlauben“), Rückfragen
  (`request_user_input`), Modellkatalog (`model/list`), Kontingent
  (`account/rateLimits`, 5 h und 7 Tage). Belege: `test/app-server.test.ts`
  (nachgebauter app-server, echtes v2-Protokoll), Live-Messlauf
  `scripts/messlauf-p7.mjs codex-gate` mit codex-cli 0.156.1 — Erlauben schreibt
  die Datei, Ablehnen verhindert sie (2026-09-24). `mode: "exec"` bleibt:
  ein Prozess pro Zug, fragt nie, Tools in `workspace-write` (`sandbox`).
- **opencode:** `--session` für Folgeprompts (`test/fixtures/*.jsonl`), `--agent`,
  Modellkatalog `opencode models` (15 Modelle am 2026-09-23). `opencode run`
  lehnt `ask` automatisch ab, niemand wird gefragt (Live-Versuch 2026-09-23).
  `--auto` macht daraus `bypass`.
- **copilot:** läuft im Skriptbetrieb nur mit `--allow-all-tools`
  (`test/fixtures/tool-*.jsonl`).
- **pi:** One-shot `pi -p --mode json` und optional RPC. Planfortschritt liest
  Batch-`todowrite` und das op-basierte `todo` (T119.8). Die Extension
  `todowrite` installiert `packages/adapters/pi/install-todowrite.sh` nach
  `~/.pi/agent/extensions/` (T119.9). Die begrenzte Verdichtung für kleine
  Antwort-Budgets (BUG-0475) installiert `packages/adapters/pi/install-compaction.sh`
  dorthin.
- **aider:** Folgeprompt nicht verdrahtet (`steer(prompt)` lehnt ab), `--yes-always`.
- **dummy:** Einmalzug (ADR-0155): nur `turnModel: true` meldet `restart`; Beleg
  `packages/adapters/dummy/test/turn-model.test.ts` (A/B/A, Fehler im Zug, Hub-Weg
  über Stopp und Wieder-Öffnen) — Testdouble, kein CLI. Isoliertes Review: von Natur aus
  (kein Worker, keine Datei, keine Shell); Beleg `packages/adapters/dummy/test/isolated-review.test.ts`.
- **cursor-clip / claude-clip:** nur lesend, siehe jeweilige Adapter-Tests.
- **acp (T7.2):** ein Adapter für jeden Agent-Client-Protocol-Harness,
  dauerhafter Agent-Prozess (tmux-Pipe-Modus), `session/request_permission` →
  Handy, nie „immer erlauben“. Belege: `packages/adapters/acp/test/*`
  (echter Agent-Prozess, Vertrags-Suite), E2E `harness.spec.ts` (Freigabe,
  Übernahme nach SIGKILL), Live-Messlauf `scripts/messlauf-p7.mjs acp-gate`:
  **copilot 1.0.88** und **opencode 1.18.32** — Erlauben schreibt die Datei,
  Ablehnen verhindert sie (2026-09-24). Das opencode-Preset setzt
  `permission: ask` für edit/bash/webfetch, sonst würde opencode ungefragt
  ausführen. **dsh 0.1.5-rc.3 (T7.5):** Preset setzt
  `DSH_PERMISSION_MODE=read-only` — Lesen läuft in dsh' OS-Sandbox, jeder
  Befehl, der mehr braucht, fragt per `request_permission` (nur mit
  `toolCallId`; der Adapter ergänzt Befehl und Titel aus dem vorigen
  `tool_call`). Live mit lokalem Modell (gpubox, llama.cpp): Erlauben schreibt
  die Datei, Fehlschlag kommt als Fehler an
  ([Messlauf](messlauf/2026-09-24-p7-harness-gates.md)).
  **Modellwahl:** `session/set_config_option` (Kategorie `model`) bzw. das
  ältere `session/set_model`; ein Modell, das der Agent nicht anbietet,
  bricht den Start ab. Live belegt mit dsh (`["gpubox","qwen3-coder"]`) und
  opencode 1.18.32 (15 Modelle, Wechsel per `set_config_option`). copilot
  1.0.88 bietet über ACP keine Modellwahl an (live geprüft) — Zelle „—“.

## Anhänge (T7.10, ADR-0022)

„Bilder“/„Dateien“ ✓ heißt: der Harness bekommt die Datei selbst — claude
liest Bilder und PDFs über den Pfad (`--add-dir`), codex bekommt Bilder als
`localImage`, opencode Bilder und PDFs über `-f`, ACP-Agenten Bilder als
Bildblock, wenn sie es beim `initialize` anbieten. Alles andere (und jeder
Harness ohne ✓) bekommt den ausgelesenen Text im Prompt — lokal über
pdftotext, tesseract (deu+eng) und die Office-XML, sonst über Gemini, wenn
ein Schlüssel hinterlegt ist. Belege: `packages/core/test/modules/attachments/extract.test.ts`
(echte PNG/PDF/DOCX/XLSX/CSV), Adapter-Tests je Weg.

**Bildvorschau im Chat (EPIC-P85):** Unabhängig von der Anhangs-Spalte oben
zeigt die PWA eine Vorschau, wenn ein Adapter feingranulare `tool_use`-Ereignisse
mit Bildpfad liefert (pi/claude/cursor/codex/opencode/ACP — Registry
`visualizers/`). aider/hermes/jsonrpc haben diese Ereignisse nicht → keine
Vorschau, dokumentierte Grenze. Klick-Verhalten: [`datei-links-fuer-agenten.md`](datei-links-fuer-agenten.md).

## Live-Konfiguration auf workstation (Stand 2026-09-23)

Der Heim-Hub weicht von der Standard-Konfiguration ab: claude mit
`--dangerously-skip-permissions` und opencode mit `--auto` laufen dort als
`bypass`. Die PWA warnt beim Start und auf der Status-Seite. Claude kann
`native` laufen, sobald das Skip-Flag aus `hub.config.json` entfernt ist
(Umstellung nach dem Live-Messlauf, T7.2).

## Direktadapter und geplante Adapter

- `deepseek`/`local-llm` über `examples/adapters/openai-compat`: Modell-Endpunkt
  ohne Tools (`toolGate: none`), kein Coding-Harness. Mit Tools läuft das
  lokale Modell über opencode oder dsh (Zeilen `acp · …`,
  [local-llm.md](local-llm.md)).
- `swarm`: kommt mit T7.5.

**maki (2026-10-27):** `preset: "maki"` startet `maki acp` (Rechte-Abfragen im Client, `question` als ACP-Formular). Installation `~/.local/bin/maki`. Provider-Plan und Thinking stehen in `~/.config/maki/providers.toml` (`[zai] plan = "coding"`) und `init.lua` (`always_thinking = "high"`, GLM-5.3 verlangt low/high/max). Der Key kommt per `envFiles: { ZHIPU_API_KEY: "~/.config/ancientvoid/glm-coding.key" }`. Live: Hub-Session antwortet „OK“ (glm-5.3).
