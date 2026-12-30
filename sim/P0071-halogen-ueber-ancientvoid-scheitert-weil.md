---
id: P0071
title: Halogen ueber AncientVoid scheitert, weil die Bruecke die Antworten ueber den Zugang evo-qwen holt, dessen Ziel nicht antwortet
status: solved
area: scripts
opened: 2026-12-30
updated: 2026-12-30
models: [av-evo/halogen-qwen3.8-flash-next-uncensored-iq4xs]
adr: []
skills: []
superseded_by:
---

# P0071: Halogen ueber AncientVoid scheitert, weil die Bruecke die Antworten ueber den Zugang evo-qwen holt, dessen Ziel nicht antwortet

**Suspected cause:** Die Brücke (`scripts/evo/bridge.mjs`, `serveHalogen`) holt nur Halogens
Antworten per HTTP über den Vermittlerzugang `evo-qwen`; alles andere (Start, Probe, Pool-Modelle)
läuft über SSH. `evo-qwen` wurde am 28.12. auch für den Modell-Pool vorgesehen (`~/AGENTS.md`) und
nimmt keine Verbindung mehr an (`ECONNREFUSED`). Die Regel selbst kann nur root lesen.

## Attempts

- V1 2026-12-30
  - **Context:** Halogen 0.23.9 läuft (`/health` ok seit 00:11), Brücke = Repo-Stand, pi, Session `52414647`.
  - **Change:** Nur lesen: Session-Ereignisse, Journal der Brücke, `av-zugang check evo-qwen`, eine
    Kurzanfrage an `127.0.0.1:18099` über `av-zugang ssh evo`.
  - **Why:** Meldung „über den Vermittler nicht erreichbar“, obwohl SSH und Modell stehen.
  - **Hypothesis:** Nur der Zugang `evo-qwen` trägt nicht.
  - **Expected (before the test):** unbekannt, erste Messung.
  - **Result:** `evo-qwen` FAIL `ECONNREFUSED`; Journal dreimal `evo-bridge halogen ready`, direkt
    danach `evo-bridge fehler` ohne Text. Über SSH antwortet Halogen ohne Schlüssel mit 200 „bereit“.
    Ein erster Start lief ab 00:09:20 und war erst 00:11:02 bereit; die Anfrage kam danach (00:11:09),
    das Laden war also nicht der Fehler.
  - **Decision:** übernommen.
  - **Evidence:** `data/sessions/52414647…/events.jsonl` seq 8.

- V2 2026-12-30
  - **Context:** wie V1; `scripts/evo/bridge.test.mjs`, danach die laufende Brücke mit pi.
  - **Change:** Halogens Antworten gehen denselben SSH-Weg wie die Pool-Modelle
    (`curl http://127.0.0.1:18099/v1/chat/completions` auf dem Evo), `evo-qwen` wird nicht mehr gebraucht.
  - **Why:** V1. Der Weg hängt dann an einem Zugang weniger und braucht kein root.
  - **Hypothesis:** Liegt es nur am Zugang, antwortet Halogen über die Brücke, ohne eine Regel zu ändern.
  - **Expected (before the test):** Test mit totem `evo-qwen`: ohne Fix rot, mit Fix alle grün.
    Live: eine pi-Session über den Hub mit Halogen bekommt eine Antwort ohne `provider.error`.
  - **Result:** Bestätigt. Ohne Fix 7 von 20 Brückentests rot, mit Fix `scripts/evo` 70/70. Laufende
    Brücke: pi las mit Halogen eine Datei (`4711`, 50 s). Wegwerf-Hub (Port 17481, Adapter pi):
    Session mit Halogen endete mit `4711` und `turn_end`, ohne `provider.error` — aber erst nach
    rund 9 Minuten (Start 198 s, danach 333 s Stau, V3).
  - **Decision:** übernommen. `evo-qwen` braucht die Brücke nicht mehr.
  - **Evidence:** `scripts/evo/bridge.mjs` (`halogenChat`, `relay`), `scripts/evo/bridge.test.mjs`.

- V3 2026-12-30
  - **Context:** Evo, 39 Tage Laufzeit, Halogen-Starts 00:09 und 00:19.
  - **Change:** Nur messen: `halogen.log`, Kernel-Journal, danach zwei kurze Läufe im warmen Zustand.
  - **Why:** In V2 brauchten 880 neue Tokens 332 s Prefill.
  - **Hypothesis:** Der Stau trifft nur die erste Zeit nach einem Start.
  - **Expected (before the test):** warm unter 60 s je Lauf und keine neuen `SVM mapping failed`.
  - **Result:** 6 s und 3 s, 0 Kernel-Meldungen. Beim Stau: `GPU queues evicted 331697 ms` (im Lauf
    00:09: 77600 ms, sonst seit 25.12. höchstens 1312 ms) und `amdgpu: SVM mapping failed, exceeds
    resident system memory limit`, im Kernel-Journal der letzten 7 Tage erst seit 30.12. 00:10.
    `/health` meldete dabei 503 `engine_unresponsive`, die Anfrage kam trotzdem durch.
  - **Decision:** offen als Beobachtung, Ursache im Halogen-Dienst bzw. Speicher des Evo nicht
    bestimmt (securesights Dienst, hier nicht geändert).
  - **Evidence:** `halogen.log` ab „Start 2026-12-30 00:19:15“.

- V4 2026-12-30
  - **Context:** wie V2; Zeratul (Hermes) als zweiter Nutzer der Brücke.
  - **Change:** 15 Minuten Schonfrist für Halogen (Vorwärmen wechselt sofort) und der Modellname
    `laufend` (antwortet, was geladen ist; ohne Geladenes Qwen4). Zeratuls Kette: `glm-5.3`,
    `laufend`, dann alle sechs lokalen Modelle (Sicherung `config.yaml.bak-20261230-lokale-fallbacks`).
  - **Why:** Zeratuls Fallback verdrängte ein freies Halogen (00:18:13). Wunsch des Menschen.
  - **Hypothesis:** Mit Schonfrist und `laufend` antwortet das geladene Modell, ohne Wechsel.
  - **Expected (before the test):** Tests ohne Fix rot; live `laufend` mit Halogen 200, eine
    Pool-Anfrage direkt danach 507, Halogen bleibt aktiv.
  - **Result:** Bestätigt. 4 neue Tests ohne Fix rot, `scripts/evo` 76/76. Live: `laufend` → Halogen
    in 2 s, `qwen4-35b` → 507 „bleibt noch 15 min geladen“, Unit blieb aktiv, `hermes -z` über
    `laufend` antwortete „bereit“ (43 s).
  - **Decision:** übernommen.
  - **Evidence:** `scripts/evo/bridge.mjs` (`stopHalogen`, `geladen`), `bridge.test.mjs`.

## Offen: Ursache der Langsamkeit (V3)

Vermutung des Menschen (30.12.): Bild- und Videomodelle einer anderen Session liefen parallel auf
dem Evo. Nicht belegt. Gegen Ende des Staus (00:28) war nur `flash_serve` an der GPU angemeldet;
für die Zeit davor wurde das nicht geprüft. Beim nächsten Mal zuerst
`ls /sys/class/kfd/kfd/proc` auf dem Evo ansehen.
