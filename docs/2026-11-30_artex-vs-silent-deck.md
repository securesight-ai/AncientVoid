# ARTEX vs. SiLenT-Deck — Pentest-Backend-Analyse (eingefrorene Analyse, 30.11.2026)

**Entschiden (Nutzer, 30.11.2026): C** — beide Backends, je Anwendungsfall; Umsetzung
via [EPIC-P93](../epics/EPIC-P93-artex-zweites-pentest-backend.md), ADR-0118-Nachtrag.

**Auslöser:** Nutzerauftrag 30.11.2026 — die Pentest-Seite (EPIC-P80) ist gebaut, aber die
Backend-Anbindung ist offen. Vergleichskandidat: [ARTEX](https://github.com/BaaRai/ARTEX)
(geprüft: Stand `main`, geklont 30.11.2026) gegen das SiLenT-Deck (SiLenT_Tz-Stack,
`stacks/hacker-ui/`). Pflichtvorgabe des Nutzers: als Modell muss das lokale
**halogen** (Qwen3.8-Flash-Next-Finetune, uncensored) laufen.

## 1. Was ARTEX ist

Selbst gehostete, LLM-getriebene Multi-Agenten-Pentest-Plattform: Go-Binary (eingebettete
Next.js-UI) + **PostgreSQL**, Docker-Compose-Deployment, Toolchain (nmap, nuclei, httpx,
katana, ffuf, dalfox, sqlmap) im Runtime-Image mitgebracht. Kern ist kein Chat-wrapper,
sondern ein geschlossener Planungsloop: `goals → planner → intents → worker → write-back`
in zwei verknüpfte Graphen (Asset-Graph „was existiert", Explorations-Graph „was wurde
warum probiert"), Findings an echte HTTP-Evidence (MITM-Recording-Proxy) gebunden.

Relevante Architekturpunkte im Detail (`docs/ARCHITECTURE.md` des ARTEX-Repos):

- **Autonomie mit Bremsen:** Interception-Gate (Approval-Regeln,argv-Präfix-Grammatik,
  Entscheidungs-Audit), Scope-/Target-Gate, Token-/Turn-Budgets, Noise-Governor pro Host,
  Prompt-Injection-Framing für Tool-Output (nonce-tagged — dieselbe Idee wie unsere
  PRD §8.5, unabhängig implementiert).
- **Model-agnostic:** Anthropic, OpenAI, OpenAI-kompatible Endpoints, Ollama; Multi-LLM
  Rotation/Failover je Task. → **halogen anbindbar** als OpenAI-kompatibles Profil; nach
  unserem eigenen Modell-Audit (27.11.) ist halogen der stärkste lokal lauffähige
  Agentic-Kandidat (Toolathlon 73.5) — passt zum planner/worker-Loop.
- **MCP nur als Client:** ARTEX *verbraucht* MCP-Server (`mcphttp`), es ist **kein
  MCP-Server**. Es kann also nicht ohne Weiteres an unsere Connections-Registry
  (ADR-0096-Muster) andocken — Umkehrweg dagegen schon: unser Deck könnte ARTEX
  über seine MCP-Fassade (SiLenT_Tz Story 4.9) als Tool-Source füttern.
- **API:** ~270 HTTP-Routen (Tasks, Findings, Assets, Traffic, Approvals, SSE).
  Task-Erzeugung/Steuerung ist vollständig API-gesteuert.
- **Lizenz: AGPL-3.0** — wie unser eigenes Repo. Als *Separatdienst über Netzwerk*
  genutzt: keine Lizenz-Wechselwirkung. Code-Übernahme wäre ebenfalls AGPL→AGPL
  unkritisch, aber ARTEX ist ein Platform-Monolith, keine Bibliothek.

## 2. Was das SiLenT-Deck ist (Bestand 22.11.2026, real gemessen)

Dünner, aber genau zugeschnittener Execution-Backend: Whitelist-Exec (29 Tools),
Audit-Log, NET_RAW-Container, SQLite-Historie, eigene Agent-Chat-Loop mit
Evidence-Gating, HTTP-API (`health`, `scan quick|services|full`, `scans`, `audit`,
`agent/chat`), Basic-Auth, MCP-Fassade geplant (SiLenT_Tz EPIC-04 Story 4.9).

## 3. Vergleich

| Dimension | SiLenT-Deck | ARTEX |
| --- | --- | --- |
| Architektur | Whitelist-Exec + einfacher Agent-Loop | Planner/Worker-Loop, Dual-Graph, Coverage-Ledger |
| Evidence | Gating-Regeln, Befund-Texte | Findings fest an HTTP-Request/Response + Retest |
| Autonomie-Bremsen | Whitelist, Ask-back | Approval-Gate, argv-Grammatik, Scope-Gate, Budgets, Noise-Governor |
| Scope-Modell | Ziel-Allowliste | Companies/Assets/Wildcard-Scope, Coverage-Nenner |
| Betrieb | läuft schon, SQLite, kein DB-Service | Docker + PostgreSQL + eigenes Web-UI |
| Modell | konfigurierbar (→ halogen) | OpenAI-kompatibel (→ halogen) |
| Anbindung an uns | **Vertrag schon gebaut** (P80: `contracts/scan`, Übergangs-HTTP-Adapter, Tests) | kein MCP-Server; eigener HTTP-API-Adapter nötig |
| Latenz/Betrieb | quick-Scan in Minuten, leichtgewichtig | Langläufer-Missionen, der Planungs-Loop kostet Modell-Tokens |
| Aufwand „wie der andere" | bräuchte Graphen/Evidence/Approvals: Monate | bräuchte für unsere Scan-Contract nur einen Adapter |

**Erkenntnis:** Die beiden sind nicht austauschbar — sie spielen verschiedene
Ligen. „Mindestens genauso gute Ergebnisse" mit dem Deck zu heißen hieße, ARTEXs
Dual-Graph/Evidence/Budget-Architektur im Deck nachzubauen. ARTEX kann umgekehrt
unsere drei Scan-Profile problemlos abbilden (Task mit Goal + scope).

## 4. Optionen

**A — Nur eigenes Deck (Status quo plus Story 4.9).** Günstig, entschieden
(ADR-0118, D1–D6), Vertrag steht. Aber: wer volle Missionen (Scope über viele
Assets, Evidence-begründete Findings, Retest, Report) vom Handy aus will, bekommt
sie hier nicht — das Deck bleibt Schnellscan + Agent-Chat.

**B — ARTEX „komplett integrieren" als einzige Plattform.** Realistisch heißt das
nicht Code-ins-Tool-nehmen (Platform-Monolith, Go+Postgres), sondern: ARTEX läuft
als Separatdienst auf dem Deck-Host, unser Hub bekommt einen **zweiten
Backend-Adapter** (scan-Contract → ARTEX-Tasks: `POST /api/tasks`, Status →
`jobs`, Findings → `results`). Unser Scan-Contract bleibt der Einstieg
(„Backend = Konfiguration", ADR-0096-Muster unverletzt); ARTEXs eigene UI behält
die Tiefe (Graphen, Traffic, Approvals), die unsere PWA nie abbilden wird. Kosten:
PostgreSQL + Docker-Service, AGPL als Separatdienst unproblematisch, Adapter ist
Neuland außerhalb des bestehenden Vertrags-Tests.

**C — Beide, nach Anwendungsfall (Empfehlung).** Deck = Backend #1 für schnelle,
eng vermessene Fälle (bestehender Vertrag, vorhandene Tests aus EPIC-P80). ARTEX = Backend #2 für offene, zielgetriebene Missionen.
Die Aufteilung braucht eine Entscheidung pro Backend, wo sie fällt — sinnvoll im
Hub beim Adapter („welches Backend kann welche Profile"), nicht im Nutzerkopf.
Die Sicherheitsgrenze bleibt bestehen: Ziel-Allowliste + Approval-Gate (D4/D5),
unabhängig davon, welches Backend ausführt; die Injection-Grenze (D3/PRD §8.5)
gilt für ARTEX-Antworten genauso — der Hub rendert nur, was er deterministisch
parst. ARTEXs eigene Approvals (die es deutlich feiner kann als unser Gate) bleiben
im ARTEX und sind dort sichtbar.

**Welches wann (Faustregel für C):**

- **Deck:** ein bekanntes Ziel, definierte Profile (quick/services/full), Ergebnis
  in Minuten, keine LLM-Kosten bei non-invasiven Profilen, Handy-Einstieg — der
  P80-Originalfall.
- **ARTEX:** Scope mit mehreren Assets/Domains, „finde was, ich weiß nicht was",
  Evidence-/Retest-Pflicht, Report-Bedarf, lange Läufe mit Budgets, Multi-LLM.

## 5. Konsequenzen

1. **Entschiden (30.11.2026): C.** Umsetzung in [EPIC-P93](../epics/EPIC-P93-artex-zweites-pentest-backend.md).
2. Für C erledigt: ADR-0118-Nachtrag (zweiter Backend-Typ berührt den öffentlichen
   Contract → ADR-Pflicht); Epic-Scope (Adapter + Konfig + Tests gegen einen
   ARTEX-Testcontainer; die drei Profile 1:1, alles andere bleibt ARTEX-UI).
3. halogen-Pflicht gilt in beiden Pfaden: im Deck als LLM-Profil, bei ARTEX als
   OpenAI-kompatibles Profil; „uncensored" ändert daran nichts, ändert aber die
   Injection-Exposition → ARTEXs Nonce-Framing und unser D3 bleiben gesetzt.
4. Story 4.9 (MCP-Fassade auf SiLenT-Seite) bleibt sinnvoll — sie bedient dann
   sowohl den Hub-Übergangsadapter-Ablösungspfad als auch ARTEX als MCP-Client.
