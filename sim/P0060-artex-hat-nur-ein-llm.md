---
id: P0060
title: Artex hat nur ein LLM-Profil (halogen); Glimmer und DeepSeek fehlen, Hub-Config-Beispiel nennt falsche Artex-URL 8080 statt 8087
status: solved
area: pentest
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0060: Artex hat nur ein LLM-Profil (halogen); Glimmer und DeepSeek fehlen, Hub-Config-Beispiel nennt falsche Artex-URL 8080 statt 8087

**Suspected cause:** Artex-Profile werden nur in Artex selbst (POST /api/llm/profiles) angelegt; bisher wurde nur das halogen-Profil (Flash Next) eingerichtet. Glimmer läuft über denselben Evo-Gateway wie halogen, DeepSeek über api.deepseek.com. Die Hub-Config-Beispiele nennen Port 8080, Artex läuft auf 8087.

## Attempts

- V1 2026-12-29
  - **Context:** Artex-Container auf 127.0.0.1:8087 (health ok), Login via ~/.config/ancientvoid/artex.key (user:pass, 200). Evo-Gateway über Vermittler gerade ECONNREFUSED; DeepSeek über Vermittler erreichbar (deepseek-flash, deepseek-v4-pro).
  - **Change:** Profile `glimmer` (Evo-Gateway, muse-glimmer-1.5-30b-uncensored, Schlüssel EVO_QWEN_TOKEN) und `deepseek` (https://api.deepseek.com/v1, deepseek-flash, Schlüssel DEEPSEEK_API_KEY) per POST /api/llm/profiles anlegen, Schlüssel nur über `hubctl secrets run` an das Kind geben, nie ausgeben.
  - **Why:** Nutzer will nur abliterated/uncensored Modelle wählbar: Glimmer, Flash Next (halogen), DeepSeek.
  - **Hypothesis:** Nach Anlage listet GET /api/llm/profiles genau 3 Profile; Hub-Adapter löst Namen per resolveProfileId auf.
  - **Expected (before the test):** 3 Profile in der Liste; beide POSTs HTTP 200/201.
  - **Result:** Profile `glimmer` (id 3) und `deepseek` (id 4) per POST angelegt, Probe (id 2) gelöscht; GET /api/llm/profiles listet jetzt 3 Profile (halogen, glimmer, deepseek). Schlüssel konnten nicht mitgegeben werden: `hubctl secrets run` liest nur ~/.config/ancientvoid/secrets.env (enthält weder DEEPSEEK_API_KEY noch EVO_QWEN_TOKEN — die liegen im Broker), `av-zugang` hat kein Inject-Kommando, Broker-Ports binden nur 127.0.0.1 und sind aus dem ARTEX-Container nicht erreichbar. Doku docs/pentest-seite.md korrigiert (8087, artex.key, llmProfile halogen).
  - **Decision:** adopted — Schalen mit korrekter Route/Modell angelegt; Schlüssel trägt der Mensch in der ARTEX-Konsole nach (Konfiguration im Tool selbst) → P000 T000.90. Kein Vermittler-Zugang für ARTEX angelegt: Login ist Passwort→JWT, Broker-Regeln injizieren nur Header; der Hub-Adapter loggt sich per credentialsFile ein (ADR-0011) — das ist der saubere Weg. Live-Sichtbarkeit laufender Läufe (Zwischenstatus/Fortschritt) bleibt offene Frage, nicht Teil dieser Akte.
  - **Evidence:** GET /api/llm/profiles (200, 3 Profile) am 29.12.2026; docs/pentest-seite.md Zeilen 60–64, 80–88.
