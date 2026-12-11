# Messlauf — EPIC-P106 T106.68 Schlussmessung (K1/K2/K7/K8)

**Datum:** 2026-12-11 · **Commit:** `e8364f4f` (main nach #1070/#1071: `packages/core`,
`composition/legacy.ts` und `route-context.ts` gelöscht) · **Messlatten:** K1, K2, K7, K8 gegen
die Toleranz aus P101 T101.2 (Ausgangsmessung: [2026-12-03-p101-ausgang.md](2026-12-03-p101-ausgang.md)).

## Umgebung

| Feld | Wert |
|---|---|
| Maschine | omarchy, Arch/Omarchy, AMD Ryzen 7 5800X (16 Threads), 31 GiB RAM |
| Node | v26.12.0 |
| Browser | System-Chromium über Playwright |
| Fremdlast | **vorhanden:** Load Average beim ersten Durchlauf 13–19 (parallele Agenten- und CI-Prozesse), bei der Wiederholung von K7/K2-600 laut Protokoll 1,5–5,4 (42 Messpunkte im 15-s-Takt) |
| Werkzeug | `npm run messlauf:approve-latency`, `scripts/k2-frame-lag.mjs`, `scripts/messlauf-p5.mjs recovery`, `scripts/loadtest.mjs` |

Vorarbeit: K1 und K2 liefen vor diesem Lauf nicht mehr (`SessionsService` ohne `queue`/`redactEvent`,
im K1-Skript falsche Reihenfolge) und wurden in PR #1071 repariert.

## Ergebnisse

| Messlatte | Kommando | Ausgang 03.12. | Schluss 11.12. | Toleranz (T101.2) | Ergebnis |
|---|---|---|---|---|---|
| K1 | `messlauf:approve-latency -- --runs 20` | p95 15 ms | p95 **38 ms** (min 12, median 16, max 38) | p95 ≤ 100 ms | PASS |
| K2 (30 s) | `k2-frame-lag.mjs 30` | p95 21 ms, 0 über 200 ms | p95 **27 ms**, 0 über 200 ms (906 Events) | p95 ≤ 50 ms; Load < 2: 0 über 200 ms | PASS |
| K2 (600 s) | `k2-frame-lag.mjs 600` | p95 21 ms, 50/18 136 (0,276 %) über 200 ms | **Lauf 1** (Load 13–19): p95 28 ms, 176/18 118 (0,97 %), max 1018 ms · **Lauf 2** (Load 1,5–5,4): p95 22 ms, 84/18 138 (**0,463 %**), max 537 ms | p95 ≤ 50 ms; bei Load ≥ 2 Anteil ≤ 0,5 % | Lauf 1 FAIL (Fremdlast), Lauf 2 PASS (knapp) |
| K7 | `messlauf-p5.mjs recovery` | recovery max 52 ms, ready p95 1,2 s | **Lauf 1** (Load 13–19): recovery max 112 ms, ready p95 2099 ms · **Lauf 2**: recovery max **51 ms**, ready p95 **1146 ms**, 0 Abweichungen | recovery max ≤ 500 ms, ready p95 ≤ 2000 ms | Lauf 1 ready knapp darüber (Fremdlast), Lauf 2 PASS |
| K8 | `loadtest.mjs` | ≥ 500 ev/s, 0 Verluste | **592 ev/s**, keine Verluste, rss 160 MB | 0 Verluste, ≥ 500 ev/s | PASS |

Rohzeilen K1: 12, 13, 14, 14, 15, 15, 15, 15, 15, 15, 16, 16, 17, 17, 18, 19, 19, 20, 26, 38 ms.

## Was das nicht sagt

- **Fremdlast verfälscht.** Zwei Läufe (K2-600, K7) lagen im ersten Durchlauf unter Load 13–19 außerhalb der
  Toleranz und im zweiten bei Load 1,5–5,4 darin. Ein Lauf bei Load < 2 (die strenge Regel „0 über 200 ms“)
  liegt nicht vor; der 600-s-Wert mit 0,463 % hat wenig Abstand zur 0,5-%-Grenze.
- **Gleiche Skripte, nicht der gleiche Aufbau.** K1/K2/K8 bauen den Hub im Skript selbst (Dummy-Adapter,
  Sessions-Dienst von Hand zusammengesetzt, nicht über `wireHub()`); K7 startet den echten Hub-Prozess. Ein
  Lauf gegen den vollständig verdrahteten Hub mit echten Adaptern ist das nicht.
- **Kein Vergleich mit einem Vorgänger-Commit unter gleicher Last.** Der Ausgang vom 03.12. lief bei Load 5–8;
  ein A/B auf demselben Stand der Maschine fehlt.
- Die Stichprobe K2 (n ≈ 18 000) und K1 (n = 20) trägt für K1 nur eine grobe Aussage über die Streuung.
