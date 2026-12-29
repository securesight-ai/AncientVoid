---
id: P0059
title: Was kann loom-serve melden: Die Echtzeitwerte der Pool-Modelle haben keine belegte Quelle, Messung per Sonde am Evo
status: open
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
  - **Result:** offen — wird nach dem Lauf eingetragen (Befehl, Antwort, Uhrzeit).
  - **Decision:** offen.
  - **Evidence:** folgt (Startvermerk T131.3 im Epic).
