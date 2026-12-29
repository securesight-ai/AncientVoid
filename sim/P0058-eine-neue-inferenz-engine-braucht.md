---
id: P0058
title: Eine neue Inferenz-Engine braucht heute Aenderungen an Vertrag, Konfiguration, Tracker und Adapter, obwohl die Seite bereits aus features rendert
status: open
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
  - **Result:** offen — wird nach T131.2 eingetragen.
  - **Decision:** offen.
  - **Evidence:** folgt (PR zu T131.2).
