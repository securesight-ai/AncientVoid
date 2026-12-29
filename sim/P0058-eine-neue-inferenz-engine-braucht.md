---
id: P0058
title: Eine neue Inferenz-Engine braucht heute Aenderungen an Vertrag, Konfiguration, Tracker und Adapter, obwohl die Seite bereits aus features rendert
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: [GLM-5.4]
adr: [0184]
skills: []
superseded_by:
---

# P0058: Eine neue Inferenz-Engine braucht heute Aenderungen an Vertrag, Konfiguration, Tracker und Adapter, obwohl die Seite bereits aus features rendert

**Suspected cause:** `InferenceEngineKind` ist ein geschlossenes Enum im Vertrag (`packages/contracts/src/inference/tempo.ts:14`), die Hub-Konfiguration dupliziert es (`infrastructure/config.ts:31`), und der Tracker verzweigt inline auf die Art (`application/tracker.ts:99` Accept-Kopf, `:114` Strata-Pfad, `:128–130` `/health` und `/cache` nur für Halogen); `promReading(kind)` verzweigt erneut (`domain/prom-engines.ts:58, 76, 192`). Die PWA hingegen verzweigt nirgends auf `kind` (`apps/pwa/src/features/statistics/`: die einzigen `kind ===` sind `aimetrics`-Quellen in `StatisticsTab.tsx:67–68`). Jede vierte Engine (`pool` für den Evo, künftig vLLM, Ollama) zwingt heute vier Stellen inklusive Vertrag und ADR.

## Attempts

- V1 2026-12-29 (geplant als EPIC-P131 T131.2)
  - **Context:** GLM-5.4 in OpenCode, `main 94ece09fa`; `apps/hub/test/features/inference/inference-tracker.test.ts` (6 Fälle), `routes.test.ts`; `e2e/specs/inference-tempo.spec.ts`.
  - **Change:** `EngineAdapter`-Schnittstelle und Registry in `application/`; `strata`, `halogen`, `llamacpp` als Adapter dahinter; Accept-Kopf und Nebenpfade beim Adapter; `kind` offen (`z.string().regex(/^[a-z0-9][a-z0-9_-]{0,31}$/)`) in Vertrag und Config; unbekannte Art → Fehler beim Start mit den bekannten Arten; `check:arch`-Regel gegen `kind ===` außerhalb der Registry.
  - **Why:** Nutzerauftrag 29.12.2026 („für alle zukünftigen Engines sauber abgekapselt“); ADR-0184.
  - **Hypothesis:** Die Kopplung liegt vollständig in diesen vier Hub-Stellen; die Seite ist schon entkoppelt.
  - **Expected (before the test):** (1) Die sechs bestehenden Fälle in `inference-tracker.test.ts` bleiben **ohne geänderte Erwartung** grün — das Refactoring ändert kein Verhalten. (2) Ein Test-Adapter unter der neuen Art `test` wird allein über die Registry eingetragen und liefert Quellen und Snapshot mit **0** geänderten Zeilen in `tracker.ts`, `InferencePage.tsx` und `use-inference.ts`. (3) `routes.test.ts` liefert einen Snapshot mit `kind: "xyz"` mit 200 statt Schema-Fehler. (4) Eine Konfiguration mit `kind: "halgon"` (Tippfehler) lässt den Tracker-Aufbau mit einem Satz scheitern, der `strata, halogen, llamacpp` nennt. (5) Die Zahl der Stellen, die eine neue Art berühren, sinkt von 4 (tempo.ts, config.ts, tracker.ts, prom-engines.ts) auf 1 (Registry-Eintrag) — gezählt am Test-Adapter.
  - **Result:** Eingetroffen, alle fünf Punkte. (1) `inference-tracker.test.ts` unberührt (`git status` leer), 6 Fälle grün; inference-Suite 49/49. (2) Test-Adapter `testart` allein über `opts.adapter` eingetragen: Quellen und Snapshot mit `kind: "testart"`; `InferencePage.tsx` und `use-inference.ts` 0 geänderte Zeilen (`git diff --stat` über `features/statistics`: keine Datei). (3) `routes.test.ts`: Snapshot `kind: "xyz"` → HTTP 200, `InferenceSnapshot.parse` akzeptiert. (4) `kind: "halgon"` → `Error: inference: unbekannte Engine-Art „halgon“ (Quelle „x“); bekannt: halogen, llamacpp, strata`, geworfen in `createInferenceTracker` vor dem ersten Abruf; `integrations.ts:63` fängt nicht → Hub-Start bricht ab. (5) Stellen je neuer Art: 4 → 1 (Registry-Eintrag); gemessen am Test-Adapter, der ohne jede Dateiänderung auskommt. Tracker: 4 Vergleiche auf die Art → 0 (`grep -c 'q.kind ==='` vorher 4, nachher 0; Diff −49/+14). Dazu `check:arch`, `check:di`, `check:architektur`, Typecheck, Lint grün; Spec `inference-tempo.spec.ts` 5/5 (13,4 s).
  - **Decision:** adopted. Abweichung vom Epic-Text: Der Wächter gegen `kind ===` ist ein Test im Feature (`grenze.test.ts`, rot-dann-grün), nicht Metrik N27 in `scripts/check-architektur.mjs` (1 878 Zeilen, Kreuzfreigabe-Skript) — gleiche Wirkung, weniger Risiko, liegt beim Code. N27 kann folgen, wenn die Grenze sich bewährt.
  - **Evidence:** PR #2022 (`ff031f833`), `apps/hub/test/features/inference/grenze.test.ts`. Nachtrag: Der erste CI-Lauf war rot wegen `check:knip` — drei ungenutzte Exporte in `adapters.ts`; lokal hatte ich nur die letzten zwei Zeilen von knip gelesen (Konfigurationshinweise) und den Wächter für Altlast gehalten. Behoben (Konstanten nicht exportiert), Lehre als Zeile im Skill `gates` („volle Ausgabe lesen").
