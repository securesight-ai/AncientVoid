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

- V3 2026-12-30
  - **Context:** wie V1, Brücke mit `laufend` und Schonfrist (`sim/P0071` V4)
  - **Change:** `fallback_providers`: statt nur muse nun `av-evo/laufend`, Halogen, Qwen4, Inkling, NemoChonk, Gemma, muse, je mit `context_length`
  - **Why:** Wunsch des Menschen: das geladene Modell antwortet, ohne Wechsel
  - **Hypothesis:** Hermes nimmt mehrere Modelle desselben Anbieters und den Namen `laufend`
  - **Expected (before the test):** Kette wird in dieser Reihenfolge gelesen; `hermes -z` über `laufend` antwortet
  - **Result:** beides bestätigt. Ein echter Fallback unter Z.ai-Limit ist noch nicht belegt; ein Gespräch von ~228.000 Token passt nur in Inkling (262.144).
  - **Decision:** adopted
  - **Evidence:** `get_fallback_chain(load_config())`, Journal der Brücke 30.12. 00:58

- V4 2026-12-30
  - **Context:** Telegram-Sitzung mit ~310.000 Token auf `zai/glm-5.4` (Aufrufe 00:25–00:37, damit ist das Hauptmodell nach dem Reset belegt)
  - **Change:** `compression.enabled: true`; `laufend` mit `context_length: 65536` (Sicherung `config.yaml.bak-20261230-compaction`)
  - **Why:** Wunsch des Menschen: der Modellwechsel soll sauber laufen; hinter `laufend` kann muse mit 65k stecken
  - **Hypothesis:** mit Komprimierung passt ein langes Gespräch auch auf die lokalen Fenster
  - **Expected (before the test):** beim nächsten Fallback verdichtet Hermes (bei `laufend` ab ~55.700 Token) statt „conversation is too long“; auf glm-5.4 erst ab 500.000
  - **Result:** noch offen; belegt ist nur, dass Hermes die Werte liest
  - **Decision:** adopted, Wirkung am nächsten echten Fallback zu prüfen
  - **Evidence:** `ContextCompressor.threshold_tokens`: glm-5.4 500.000, `laufend` 55.705 (mit 65.536)

## Zweiter Nebenbefund

Hermes las die Freigabezeit des Providers (UTC+8) als Ortszeit und sperrte Z.ai bis 07:04 statt 00:04. Am 30.12. um 00:05 mit `hermes auth reset zai` aufgehoben. Ein Zug auf dem Hauptmodell ist danach noch nicht belegt.

## Nebenbefund

Eine Hub-Variante (Fallback je Adapter für Hub-Sessions) liegt unfertig und ungepusht auf `feat/sessions-limit-fallback`. Zeratul hilft sie nicht; `check:max-lines` ist dort rot, ADR und Konfig-Doku fehlen.
