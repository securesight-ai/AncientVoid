---
id: P0073
title: Denkstufe im Chat fehlt, weil FreeHand ueber ACP keine Stufen meldet
status: solved
area: chat
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0158]
skills: []
superseded_by:
---

# P0073: Denkstufe im Chat fehlt, weil FreeHand ueber ACP keine Stufen meldet

**Suspected cause:** Der Chat läuft über FreeHand; dessen ACP-Schnittstelle nennt keine Stufen, also blendet die Oberfläche die Auswahl aus (seit #2046 vorhanden, nur für Claude und pi gefüllt).

## Attempts

- V1 2026-12-30
  - **Context:** Strata mit Qwen3.8-Flash-Next IQ3_S auf Port 8080, FreeHand 0.1.4, gleiche kurze Frage.
  - **Change:** keine; `freehand --effort low|xhigh|max -p …` und `freehand acp` roh befragt.
  - **Why:** klären, ob eine Stufe überhaupt wirkt und was ACP anbietet.
  - **Hypothesis:** Die Engine kennt Stufen, nur ACP meldet sie nicht.
  - **Expected (before the test):** unterschiedliche Prompt-Token je Stufe; `session/new` ohne `configOptions`.
  - **Result:** Prompt-Token low 12.958, xhigh 12.970, max 12.970 (max = xhigh); `session/new` nennt nur `sessionId`. `none` lehnt FreeHand für dieses Modell ab.
  - **Decision:** adopted: Stufen aus `~/.pi/agent/models.json` je geladenem Modell, gemeldet als ACP-Option `thought_level`.
  - **Evidence:** Messung in dieser Sitzung; `llm-meter.mjs` Zeile 246–261 (hebt DeepSeek/Mistral/Qwen4 auf die höchste Stufe).
- V2 2026-12-30
  - **Context:** wie V1, neuer Adapter-Code gegen das echte FreeHand (nicht über den laufenden Hub).
  - **Change:** `acp_zusatz.py` §5 (Option, `freehand acp katalog`), adapter-acp `effortChoice`.
  - **Why:** Nachweis am echten Agenten statt nur am Ersatz.
  - **Hypothesis:** Start mit `low` denkt, Wechsel auf `none` nicht; FreeHands Vorgabe bleibt.
  - **Expected (before the test):** Denk-Ereignis nur im ersten Zug; `max` wird abgelehnt; `~/.freehand/config.json` unverändert `max`.
  - **Result:** wie erwartet; null stellt die Sitzung auf `xhigh`.
  - **Decision:** adopted.
  - **Evidence:** `packages/adapters/acp/test/effort.test.ts`, `e2e/specs/chat-denkstufe.spec.ts`, FreeHand `test_zusatz.py` 9/9.
