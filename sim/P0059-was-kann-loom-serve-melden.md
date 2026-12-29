---
id: P0059
title: Was kann loom-serve melden: Die Echtzeitwerte der Pool-Modelle haben keine belegte Quelle, Messung per Sonde am Evo
status: solved
area: evo
opened: 2026-12-29
updated: 2026-12-29
models: [GLM-5.4]
adr: [0184]
skills: []
superseded_by:
---

# P0059: Was kann loom-serve melden: Die Echtzeitwerte der Pool-Modelle haben keine belegte Quelle, Messung per Sonde am Evo

**Suspected cause:** `loom-serve` bietet keine Metrik-, Health- oder Cache-Endpunkte und keine `usage` im Strom. Belege im Repo: Der Pool fragt nur `/v1/status` (Registrierung, `scripts/evo/server.mjs:146–152`), `/v1/models` und `/v1/chat/completions`; `loom-serve` wird ohne Metrik-Flag gestartet (`:228–237`); der Messlauf vom 23.12. sagt „`loom-serve` schreibt keine Vorlaufzeiten ins Log“ und maß die Loom-Raten mit einer äußeren Sonde (`docs/messlauf/2026-12-23-evo-modellvergleich-spezial-engines.md:73`). Ist das richtig, bleiben Stufe 1 (Engine-Metrik) und `prefillTokS` für Pool-Modelle leer, und die Echtzeitwerte können nur im Stromweg (Stufe 2) entstehen — der Einheit „tok/s“ oder „Stücke/s“ entscheidet dann allein die Frage `usage_strom`.

## Attempts

- V1 2026-12-29 (geplant als EPIC-P131 T131.3, Evo-Sonde; **nur lesende Abrufe** — kein Modell laden, nichts anhalten)
  - **Context:** GLM-5.4 in OpenCode; Weg zum Evo über den Vermittler (`av-zugang ssh evo …`); Katalog `scripts/evo/catalog.mjs` (Gemma 18341, Qwen4 18343, Muse 18344, Inkling 18345, NemoChonk 18346); ob ein Modell geladen ist, zeigt `ps -C loom-serve` auf dem Evo.
  - **Change:** Nur lesen. Je Frage des Katalogs (EPIC-P131 §3.3) ein `curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:<Port><Pfad>` am Anschluss eines **geladenen** Modells: `/metrics`, `/health`, `/cache`, `/props`, `/v1/models`, `/v1/status`. Ist nichts geladen, wird das als Befund festgehalten und kein Modell geladen.
  - **Why:** Nutzerauftrag 29.12.2026 („um die Werte korrekt ermitteln zu können“); das Epic entscheidet mit dieser Sonde, ob die Seite für Pool-Modelle „tok/s“ oder „Stücke/s“ sagt und ob Stufe 1 ganz wegfällt.
  - **Hypothesis:** `loom-serve` antwortet auf `/metrics`, `/health`, `/cache` und `/props` mit 404 und kennt nur die `/v1/*`-Wege.
  - **Expected (before the test):** (1) `/metrics`, `/health`, `/cache`, `/props` → HTTP 404 (nicht 401, nicht 200). (2) `/v1/models` → 200 mit genau einem `data[].id` = `servedId` des geladenen Modells. (3) `/v1/status` → 200 mit `data[].loom.registration: "ready"`. (4) Die Frage `usage_strom` bleibt mit GETs **unbeantwortet** — sie braucht eine Ein-Token-Anfrage, die hier bewusst nicht gesendet wird; sie fällt in T131.5 an `prove()`. Ist kein Modell geladen: alle Abrufe „connection refused“ (curl-Exit 7), Befund statt Messung.
  - **Result:** **Hypothese widerlegt** (Lauf 29.12.2026, 12:29–12:30 UTC, `av-zugang ssh evo`, nur GETs; geladen waren Muse auf 18344 seit 8 min und Qwen4 auf 18343 seit 7 min, Halogen aus). Beide Anschlüsse gleich: (1) `/metrics` → **HTTP 200**, Prometheus-Exposition `loom_serve_*`, 35 777 Bytes, 341 Zeilen, 36 Familien — u. a. `model_active_requests`, `model_phase`, `model_oldest_active_age_seconds`, `model_queued_requests`, `model_admission_open` (Live-Zustand); `model_requests_total`, `model_completed_total`, `model_rejected_total`, `model_cancelled_total`, `model_failed_total` (Anfragen); `model_input_tokens_total`, `model_output_tokens_total`, `model_batches_total` (**Token-Zähler**); `model_request_duration_seconds` und `model_first_output_seconds` (Histogramme, 20 Buckets 1 ms … 1000 s, mit `_count`/`_sum`); `model_observation{field="pool_resident|pool_capacity|session_capacity|…"}`; `server_counters_available 1`, `server_latency_available 1`. Erwartung war 404 — **nicht eingetroffen**. (2) `/health` → **200**, aber nur `{"status":"ok"}` (kein Modell, keine Warteschlange). Erwartung 404 — nicht eingetroffen. (3) `/cache` → 404 (`{"error":{"message":"unknown service endpoint","type":"loom_route_error"}}`), ebenso `/props` — wie erwartet. (4) `/v1/models` und `/v1/status` → 200 mit `data[0].id` = `servedId` des Katalogs, `architecture.input_modalities` (Qwen4: text+image) — wie erwartet. (5) `usage_strom` nicht gefragt (bewusst); damit **weiter offen** und an T131.5 verwiesen. Die Aufzeichnung während einer laufenden Antwort (`active_requests 1`, `phase execute`, `oldest_active_age 11,2 s`) zeigt: Die Live-Werte sind da. Aufzeichnung 35 777 Bytes im Session-Temp, Secret-Scan 0 Treffer (kein Schlüssel, kein Pfad, keine Benutzerdaten); nicht committet — T131.5 nimmt eine frappe, gekürzte Probe als Fixture.
  - **Decision:** adopted — Design-Folge, nicht nur Befund: **Stufe 1 gilt für Loom.** Für Pool-Modelle gelten Stufe 1 und 2 zusammen: Tempo als **echte „tok/s“** aus `output_tokens_total`-Deltas (Fenster im Hub, Echtzeit über 1-s-Deltas im Pool), Live-Kachel aus den Gauges, TTFT und Dauer je Antwort exakt aus dem Stromweg und zusätzlich als Histogramm, `poolBelegung` aus `pool_resident/pool_capacity`. „Stücke/s“ bleibt nur, wo `server_counters_available 0` ist oder vor dem ersten Delta. `prefillTokS` bleibt `null` (kein Vorlauf-Sekundenzähler). Nachgetragen in EPIC-P131 (§3.1, §3.5, §3.6, T131.5, T131.7, AC-P131-21, PM131-1) und ADR-0184.
  - **Evidence:** Befehl: `av-zugang ssh evo 'for port in 18344 18343; do for p in /metrics /health /cache /props /v1/models /v1/status; do … curl -s -o /dev/null -w "%{http_code}" …; done; done'`; Familie­nliste aus `curl -s http://127.0.0.1:18344/metrics`; PR #2024 (Commit „Evo-Sonde“); Startvermerk T131.3 im Epic.
