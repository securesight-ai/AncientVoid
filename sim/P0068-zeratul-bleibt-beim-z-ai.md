---
id: P0068
title: Zeratul bleibt beim Z.ai-Limit stehen weil der Fallback im selben Konto liegt
status: open
area: agents
opened: 2026-12-29
updated: 2026-12-30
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

- V2 2026-12-29
  - **Context:** Zeratuls Gespräch mit 291 Nachrichten (~228.000 Token), muse auf loom `chat-64k`
  - **Change:** `providers.av-evo.models.muse-glimmer-1.5-30b-uncensored.context_length: 65536`
  - **Why:** V1 griff, aber jeder Aufruf endete mit `APIConnectionError`
  - **Hypothesis:** die Anfrage ist größer als das Fenster; Hermes nahm 256.000 an
  - **Expected (before the test):** kleine Anfrage an den Pool 200, übergroße abgelehnt
  - **Result:** klein: 200 mit „OK“. Übergroß: 400 „input exceeds the available context size“. Die Brücke macht daraus einen Verbindungsabbruch (Ursache dort ungeklärt). Hermes-Komprimierung ist aus (`compression.enabled: false`), ein langes Gespräch passt also weiterhin nicht auf muse.
  - **Decision:** adopted (Kontextlänge); Komprimierung entscheidet der Mensch
  - **Evidence:** `agent.log` 29.12. 23:48–23:55, direkte Anfragen am Pool über `av-zugang ssh evo`

## Zweiter Nebenbefund

Hermes las die Freigabezeit des Providers (UTC+8) als Ortszeit und sperrte Z.ai bis 07:04 statt 00:04. Am 30.12. um 00:05 mit `hermes auth reset zai` aufgehoben. Ein Zug auf dem Hauptmodell ist danach noch nicht belegt.

## Nebenbefund

Eine Hub-Variante (Fallback je Adapter für Hub-Sessions) liegt unfertig und ungepusht auf `feat/sessions-limit-fallback`. Zeratul hilft sie nicht; `check:max-lines` ist dort rot, ADR und Konfig-Doku fehlen.
