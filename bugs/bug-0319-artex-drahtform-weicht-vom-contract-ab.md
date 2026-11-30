---
id: BUG-0319
slug: artex-drahtform-weicht-vom-contract-ab
status: in-progress
severity: S2
area: contracts
instance: dev
commit: "7795cd66"
forge: "https://github.com/securesight-ai/AncientVoid/issues/603"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0319 — ARTEX-Contract liest zwei Antworten in der falschen Drahtform

## Gesehen

Zwei Antworten der laufenden ARTEX-Instanz werden von den Schemas in
`packages/contracts/src/scan/artex.ts` nicht akzeptiert:

1. **Profil-id.** `GET /api/llm/profiles` antwortet mit `{"id":"1",…}` — die
   HTTP-DTO-Schicht von ARTEX serialisiert die int64-IDs als String
   (`server/dto.go`, `i64s()`). Das Schema verlangt `z.number().int().positive()`
   und wirft „formfremd“, sobald ein LLM-Profil aufgelöst werden soll (AC-P93-7).
2. **Fundeliste.** Der Adapter fragt `GET /api/exploration/findings?task=<id>`
   und erwartet die paginierte Form `{items,total,page,page_size}`. Der
   Task-Zweig antwortet aber mit einem **nackten Array** — paginiert wird nur,
   wenn `task` nicht gesetzt ist (`server.go`, `findings()`). Der Adapter lief
   also in `Fund-Antwort formfremd` und verwarf den gesamten Auftrag.

Beides wurde an der laufenden Instanz gemessen, nicht am Quelltext erraten.

## Erwartet

Der Contract bildet die Drahtform ab, die die Instanz tatsächlich sendet —
sonst ist die harte Validierung (AC-P93-3, PRD §8.5) ein Volltreffer ins eigene
Bein: ein realer Auftrag mit echten Funden scheitert am Parsen, obwohl
ARTEX sauber geantwortet hat. Die Validierung soll formfremdes *Falsche*
abweisen, nicht das richtige Antwortformat.

## Repro

Voraussetzung: laufende ARTEX-Instanz (0.7.1, `~/projects/ARTEX`, Port 8087),
Login wie in `docs/pentest-seite.md` beschrieben.

1. `TOKEN=$(curl -s -X POST http://127.0.0.1:8087/api/auth/login
   -d '{"username":"ARTEX","password":"<aus der Dateireferenz>"}' | jq -r .token)`
2. `curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8087/api/llm/profiles`
3. `curl -s -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:8087/api/exploration/findings?task=1"`

**Ergebnis nach Schritt 2:** `{"profiles":[{"id":"1","name":"halogen",…}]}` —
`ArtexLlmProfilesResponse` wirft bei `profiles[0].id`.
**Ergebnis nach Schritt 3:** nacktes Array (hier `[]`, da Auftrag 1 keine Funde
hat); mit Funden ein Array von `FindingDTO`, nie `{items,…}`.

**Häufigkeit:** immer. Profil-Auflösung bei jedem Auftrag mit `llmProfile`;
Fundeliste bei jedem abgeschlossenen Auftrag.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:8087`, Docker Compose, Per-Task-Sandbox) |
| Commit | `7795cd66` (AncientVoid), ARTEX `5bd3dd2` (0.7.1) |
| Node-Version | 22.x |
| Adapter | artex |
| Repro-Weg | API direkt (Hub-Adapter im Unit-Test nachgebaut) |

## Logs

```text
→ Live-Antwort GET /api/llm/profiles (2026-12-01):
  {"profiles":[{"id":"1","name":"halogen","format":"openai",
   "base_url":"https://evox2-securesight.tail6d2826.ts.net/v1",…}]}
→ Live-Antwort GET /api/exploration/findings?task=1 (2026-12-01):
  []
→ ARTEX-Quellestelle server.go, findings(): Paginierung nur `if taskParam == ""`
→ ARTEX-Quellestelle server/dto.go: FindingDTO.ID und LLMProfileDTO.ID via i64s()
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Contract | `packages/contracts/test/scan/artex.test.ts` | rot (beide neuen Fälle) |
| Unit | `packages/core/test/modules/scan/artex-backend.test.ts` | rot (Fundeliste) |
| Integration | `apps/hub/test/modules/scan/routes-artex.test.ts` | grün erst nach Fix |
| E2E | `e2e/specs/pentest-zwei-backends.spec.ts` | grün (Stub-Form folgt dem Contract) |

Die Fixture-Formen in `artex-backend.test.ts` und `routes-artex.test.ts` sind
auf die gemessene Drahtform umgestellt; die K5-Kappe bleibt gemessen (der
Task-Zweig liefert bei ARTEX höchstens 200 Funde, Grenze 200 — ist die Liste
voll, sagt der Adapter das, statt still zu kürzen).

## Eingrenzung

`packages/contracts/src/scan/artex.ts` (`ArtexLlmProfile.id`, Fundliste) und
`packages/core/src/modules/scan/backend-artex.ts` (Fund-Pfad und
Kürzungs-Hinweis). Die Schemas waren auf Quelltext-*Strukturen* gepinnt statt
auf die Antwort der DTO-Schicht — dieselbe Lernstelle wie BUG-0314 (Statusraum).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
