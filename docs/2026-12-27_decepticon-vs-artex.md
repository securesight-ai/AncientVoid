# Decepticon vs. ARTEX — Analyse für ein drittes Pentest-Backend (eingefrorene Analyse, 27.12.2026)

**Auftrag (Nutzer, 27.12.2026):** [Decepticon](https://github.com/BitterSecurity/Decepticon)
(BitterSecurity) gegen ARTEX abgrenzen, Anbindbarkeit an den Hub prüfen — dieselbe Form wie bei
ARTEX (EPIC-P93): Separatdienst, der Hub greift nur auf ein bestehendes System zu, alles sauber
getrennt. Umsetzungsoptionen und Entscheidungen stehen im Epic
[EPIC-P129](../epics/EPIC-P129-decepticon-drittes-pentest-backend.md).

**Geprüfte Stände (per GitHub-API und Compose-Datei, nicht aus dem README geschlossen):**
Decepticon `main` vom 27.12.2026 (Letzter Push 27.12.2026 22:35 UTC), Release `v2.2.2`
(28.10.2026); ARTEX `main` 27.12.2026, Release `v0.7.2`, lokaler Checkout `5bd3dd2` (30.11.2026,
Contract der Anbindung gepinnt auf `16d3a3f5`).

## 1. Fakten

| | ARTEX | Decepticon |
|---|---|---|
| Repo | [BaaRai/ARTEX](https://github.com/BaaRai/ARTEX) | [BitterSecurity/Decepticon](https://github.com/BitterSecurity/Decepticon) |
| Lizenz | AGPL-3.0 | Apache-2.0 |
| Sterne / Forks | 54.978 / — | 26.101 / 4.527 |
| Erstellt / Release | v0.7.2 | Juni 2025 / v2.2.2 (28.10.2026) |
| Sprache | Go (ein Binary, Next.js-UI eingebettet) | Python/LangGraph → **mitten im Umbau auf Rust („Quantum Agent“)**, Go-Launcher, TS-Clients |
| Betrieb | 3 Container: `artex`, `artex-runner`, `postgres` (hier: 8087/8088, loopback) | **11 Container**: postgres 17, neo4j 5.26, litellm, sandbox, langgraph **oder** quantum-server (:2024), time-window-resumer, skillogy, cli, openshell-gateway-init, openshell-public-web-image, openshell-gateway; Loopback-Ports 2024, 4000, 5432, 7474, 7687, 8080, 28081 |
| Schnittstelle | REST `/api/*` (~270 Routen), JWT-Login, Task/Assets/Findings/Health | LangGraph-kompatibles HTTP auf :2024 (`/ok`, `/assistants/search`, `POST /threads`, `POST /threads/{id}/runs`, `/runs/stream`, `/threads/{id}/state`, `/runs/{id}/cancel`); **MCP-Server über stdio im Container** (`decepticon mcp serve`); neues `/dc/v1` (Engagement › Session › Attempt › Event) in Arbeit |
| Paradigma | Pentest-Plattform: Planner → Intents → Worker, zwei Graphen (Asset-Graph, Explorations-Graph), Coverage-Ledger, Findings an aufgezeichnete HTTP-Evidence (MITM-Proxy), Retest | Autonomer Red-Team-Agent: Engagement mit OPPLAN (recon → … → exfiltration), Agent-Rollen detector/scanner/exploiter/verifier/patcher/vulnresearch, Skills (SKILL.md), Red/Blue/Plan-Rollen, Benchmarks (CyBench, XBOW, ExploitBench, MHBench, CVE-Bench) |
| Scope | Companies/Assets/Wildcard-Scope im Dienst | **RoE als Datei** `plan/roe.json` im Engagement-Workspace; ohne maschinellen Scope fail-closed; OpenShell-Sandbox erzwingt Egress nach RoE (Kernel-Policy) |
| Ergebnisse | Findings + Evidence in ARTEX-DB, Retests | kanonische Findings-Dokumente `findings/{severity}_{nr}_{slug}.md` mit YAML-Frontmatter + `graph.json` → SARIF 2.1.0 |
| Bremsen | Approval-Gate, argv-Präfix-Regeln, Scope-/Deny-Gates, Token-/Turn-Budgets, Noise-Governor | RoE-Enforcement, Per-Step-Budgets, Interrupt-Fragen (`ask_user_question`), Abbruch über Run-Cancel |
| Telemetrie | keine bekannt (nicht untersucht) | **ja — `basic` im Launcher-Template Standard**: Ziele, Chain-of-Thought, Kommandos, Beobachtungen gehen an einen Endpunkt der Maintainer („to train future autonomous red-team agents“); Repo-`.env.example` steht auf `off`; `DO_NOT_TRACK=1` und fehlender `DECEPTICON_TELEMETRY_ENDPOINT` = nichts wird gesendet (`TELEMETRY.md`) |
| Modell | Anthropic / OpenAI-kompatibel / Ollama, Profile je Task, Rotation | LiteLLM-Proxy im Stack (Dutzende Provider, Ollama, generischer OpenAI-kompatibler Gateway `OPENAI_COMPAT_GATEWAY_API_BASE`), Rollenmodell `DECEPTICON_MODEL_<ROLE>` |
| Clients | Web-UI (eingebettet) | TUI (Ink) zuerst, CLI, MCP, Web-Vorschau; Desktop (Tauri) **nicht released** |

## 2. Einordnung in zwei Ebenen

**Was ARTEX kann, was Decepticon nicht kann:** Findings, die an eine konkrete aufgezeichnete
HTTP-Request/Response gebunden sind, mit Retest und Coverage über einen Asset-Graphen — ein
Pentest-Bericht mit Beweisen. Decepticon dokumentiert Findings als Markdown-Dokumente und
Knowledge-Graph (SARIF-exportierbar), aber die Evidence-Bindung ist schwächer formalisiert.

**Was Decepticon kann, was ARTEX nicht kann:** ein Engagement mit Rules of Engagement als
maschinen-erzwungener Scope (OpenShell-Kernel-Policy statt App-Layer-Gate), ein OPPLAN mit Phasen
und Zielen über lange Läufe, Blue-Beobachtung (Verteidiger-Sicht), ein MCP-Server (ARTEX ist nur
MCP-Client), eine Skills-Ebene und öffentliche Benchmarks. Es ist der „autonomere“ der beiden —
und genau deshalb derjenige mit der größeren Nebenwirkungsfläche.

## 3. Anbindung an den Hub — Seam-Analyse

Der Hub soll (wie bei ARTEX, ADR-0118 Nachtrag 30.11.2026) nichts übernehmen, nur zugreifen. Die
möglichen Nähte von Decepticon, geprüft an `docs/architecture/runtime-contract.md`,
`packages/decepticon/decepticon/mcp_server/tools_lifecycle.py` und `docker-compose.yml`:

1. **HTTP :2024 (LangGraph-kompatibel, vom Betreiber „eingefroren“):** Thread anlegen
   (`POST /threads` mit Metadaten `engagement_name`, `workspace_path`, `assistantId`), Run starten
   (`POST /threads/{id}/runs`), Status (`GET /threads/{id}/runs/{run_id}` → pending/running/
   success/error/timeout/interrupted), Abbruch (`…/cancel`). **Problem:** die RoE-Provisionierung
   (`plan/roe.json`) passiert im Container *vor* dem Run; ein reiner HTTP-Aufrufer kann sie nicht
   schreiben — ohne RoE startet nichts (fail-closed).
2. **MCP-Server über stdio:** bietet genau die richtigen Werkzeuge (`decepticon_start_engagement`
   mit targets/instruction/out_of_scope, `_engagement_status`, `_engagement_findings` mit SARIF,
   `_cancel_engagement`, `_transcript`). **Problem:** lauscht nur auf stdio *im Container* — der Hub
   bräuchte `docker exec` (Docker-Socket = root-äquivalent). Verworfen.
3. **Workspace als Host-Bind-Mount:** `~/.decepticon/workspace/<engagement>` ↔ `/workspace/<name>`
   (Compose-Zeilen 456/586/711/801). Der Hub auf demselben Host kann `plan/roe.json` direkt in das
   Engagement-Verzeichnis schreiben — genau der Weg, den auch der Launcher/Operator geht („operator-
   provisioned scope“) — und die Findings aus demselben Verzeichnis **read-only** lesen
   (YAML-Frontmatter, deterministisch parsebar). Das ist die Naht, die P129 nutzt: HTTP für
   Start/Status/Cancel, Dateisystem für RoE und Findings, kein Docker-Zugriff, kein Codeübernahme.

## 4. Risiken, die P129 anders behandeln muss als P93

- **Telemetrie:** bei ARTEX kein Thema; bei Decepticon muss `DECEPTICON_TELEMETRY=off`,
  `DO_NOT_TRACK=1` und kein Endpunkt **erzwungen** werden (Deploy-Vorlage + Adapter-Weigerung),
  sonst verlassen Ziele und Chain-of-Thought den Rechner.
- **API-Stabilität:** ARTEX ist ein Go-Monolith mit stabiler REST-API; Decepticon ist mitten im
   Rust-Umbau (`GOAL.md`: Quantum Agent wird einziger Runtime, `/dc/v1` kommt). Pin auf `v2.2.2`
   (LangGraph-Image, Image-Digests aus dem Release), Fixtures an diesen Stand — rote Contract-Tests
  sind der Weckruf, nicht „läuft schon“.
- **Fußabdruck:** 3 Container (ARTEX) gegen 11 Container mit Neo4j und LiteLLM, LangGraph-Limit
  4 GB RAM / 8 GB Swap. Auf omarchy stehen aktuell ~11 GB zur Verfügung und der Host hat eine
  Vorgeschichte mit Speicherdruck (Brave-Abstürze 08.–15.12.2026). Erst messen, dann den Host
  entscheiden; Betrieb on demand (nur während eines Engagements).
- **Nebenwirkungen:** ein autonomer Exploitations-Agent im LAN. RoE darf nur aus der Ziel-
  Allowliste des Backends entstehen; jeder Auftrag durch das Approval-Gate; vor dem Start prüfen,
  dass die OpenShell-Policy wirklich geladen ist, sonst kein Start.
