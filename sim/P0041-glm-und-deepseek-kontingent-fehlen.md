---
id: P0041
title: GLM- und DeepSeek-Kontingent fehlen auf der Statusseite, weil der Vermittler die Abfragepfade sperrt und keine Captures vorliegen
status: solved
area: status
opened: 2026-12-28
updated: 2026-12-29
models: []
adr: [0178]
skills: []
superseded_by:
---

# P0041: GLM- und DeepSeek-Kontingent fehlen auf der Statusseite, weil der Vermittler die Abfragepfade sperrt und keine Captures vorliegen

**Suspected cause:** Für GLM (Z.ai Coding-Plan) gibt es einen undokumentierten Endpunkt `GET https://api.z.ai/api/monitor/usage/quota/limit` (Community-Werkzeuge glm-quota, opencode-glm-quota). Für DeepSeek gibt es den dokumentierten `GET https://api.deepseek.com/user/balance`. Der Vermittler lässt bei `zai-api` nur `/api/coding/paas/v4` durch, bei `deepseek-api` weder `/user/balance` noch `/models`. Ohne Durchlass gibt es keine Captures, und ohne Captures nach EPIC-P95 §3.3 keine Regel (AC-P95-1/-2/-7). `hubctl zugang vorschlagen` scheiterte mit „403 reporter token not allowed here“.

**Nächster Schritt (Mensch):** `sudo av-zugang-edit rules`: Regel `zai-kontingent` (Ziel `https://api.z.ai`, Pfad `/api/monitor/usage`) und `deepseek-guthaben` (Ziel `https://api.deepseek.com`, Pfad `/user/balance`). Danach: Captures anonymisieren, ADR-0178 um Abfrage-Intervall und Kosten ergänzen, T95.2/T95.4 umsetzen.

## Attempts

- V1 2026-12-29
  - **Context:** Vermittler-Regeln `zai-kontingent` und `deepseek-guthaben`, je ein Capture, Hub-Harness-Feature, Provider-Seite
  - **Change:** `accountQuota` in der Config, Route `/api/quota-accounts`, eigene Karte je Konto
  - **Why:** AC-P95-2, AC-P95-4
  - **Hypothesis:** Es fehlte nur der Durchlass; mit ihm liefern beide Endpunkte lesbare Werte
  - **Expected (before the test):** beide Regeln antworten mit HTTP 200; aus den Captures entstehen 2 GLM-Fenster und 1 Guthaben
  - **Result:** 2× HTTP 200; 2 Fenster (6 % von 5 h, 0 % Werkzeugaufrufe) und 1 Guthaben; gezielte Tests und Browser-Spec grün
  - **Decision:** adopted; die vermuteten falschen Z.ai-Zeiten sind nicht belegt, nur ein Plausibilitätsfilter
  - **Evidence:** `apps/hub/src/features/harness/application/account-quota.ts`, `apps/hub/test/features/harness/account-quota.test.ts`

<!-- Next attempt; replace this comment with it:
- V1 YYYY-MM-DD
  - **Context:** <model, tool, data>
  - **Change:** <what exactly>
  - **Why:** <the reason for trying>
  - **Hypothesis:** <the cause this test checks>
  - **Expected (before the test):** <a checkable outcome, ideally a number>
  - **Result:** <only after the test>
  - **Decision:** <adopted / rejected / open>
  - **Evidence:** <file, commit or measurement>
-->
