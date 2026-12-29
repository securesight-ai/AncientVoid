---
id: P0068
title: Zeratul bleibt beim Z.ai-Limit stehen weil der Fallback im selben Konto liegt
status: open
area: agents
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0068: Zeratul bleibt beim Z.ai-Limit stehen weil der Fallback im selben Konto liegt

**Suspected cause:** Zeratul (Hermes-Gateway) hatte als einzigen Fallback ein zweites Modell desselben Z.ai-Kontos. Ist das Kontingent erschöpft, ist auch dieses gesperrt („Fallback skip: credential pool is exhausted“).

## Attempts

- V1 2026-12-29
  - **Context:** Hermes 1.1.1, Gateway auf omarchy, Hauptmodell zai/glm-5.4
  - **Change:** `~/.hermes/config.yaml`: in `fallback_providers` hinter `zai/glm-5.3` den Eintrag `av-evo/muse-glimmer-1.5-30b-uncensored` ergänzt (Sicherung `config.yaml.bak-20261229-evo-fallback`)
  - **Why:** Zeratul soll nur noch ausfallen, wenn auch Evo nicht antwortet
  - **Hypothesis:** ein Fallback außerhalb des Z.ai-Kontos übernimmt beim Limit
  - **Expected (before the test):** beim nächsten Zug unter Limit steht in `~/.hermes/logs/agent.log` ein Wechsel auf `av-evo`, und Zeratul antwortet
  - **Result:** noch kein Zug seit der Änderung. Belegt ist nur: Hermes liest die Kette mit beiden Einträgen; der Gateway liest sie je Zug neu (`_refresh_fallback_model`), kein Neustart nötig. Modellaufruf nicht getestet.
  - **Decision:** open
  - **Evidence:** `get_fallback_chain(load_config())`, `agent.log` 29.12. 23:00:58

## Nebenbefund

Eine Hub-Variante (Fallback je Adapter für Hub-Sessions) liegt unfertig und ungepusht auf `feat/sessions-limit-fallback`. Zeratul hilft sie nicht; `check:max-lines` ist dort rot, ADR und Konfig-Doku fehlen.
