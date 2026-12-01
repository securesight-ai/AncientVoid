---
id: BUG-0327
slug: loop-start-schickt-verstecktes-modell
status: done
severity: S2
area: pwa
instance: dev
commit: "8754a5d0"
forge: "https://github.com/securesight-ai/AncientVoid/issues/643"
epic: EPIC-P19
created: 2026-12-01
reporter: "Nutzer (PWA, Meldung 01.12.2026); Repro Agent"
---

# BUG-0327 — Loop-Start schickt das Modell des verdeckten Adapters mit und scheitert mit 422

## Gesehen

Im Start-Formular wird ein Loop gewählt (`ralph-hub`, Betriebsart `dark`). Das Formular
zeigt „Adapter, Modell und Modus bestimmt der Loop selbst.“ und blendet die Felder
Adapter/Modell/Modus aus. „Starten“ scheitert trotzdem mit

> loop:ralph-hub kann beim Start kein Modell wählen.

Es entsteht keine Session. Betroffen ist jeder Loop, der über das Formular startet
(`fake-loop` im E2E-Hub zeigt dieselbe Meldung).

## Erwartet

Mit gewähltem Loop startet die Session. Der Loop bestimmt Adapter, Modell und Modus
selbst (bei `ralph-hub` über den Agenten-Befehl) — das Formular schickt dazu nichts.

## Repro

Voraussetzung: als Harness ist einer mit Modellwahl und konfiguriertem Default-Modell
gewählt oder gemerkt (ADR-0018 `modelChoice: "start"`, `config.model` der Registrierung).
Das Formular füllt dessen Default-Modell vorbefüllt.

1. „Neue Session“ öffnen, als Adapter z. B. `opencode` wählen — das Modell-Feld zeigt
   das Default-Modell.
2. „Loop“ wählen — Adapter, Modell und Modus verschwinden, die Meldung „Adapter, Modell
   und Modus bestimmt der Loop selbst.“ erscheint.
3. „Starten“.

**Ergebnis nach Schritt 3:** Fehler am Knopf „loop:<id> kann beim Start kein Modell
wählen.“, keine Session.

**Häufigkeit:** immer, sobald der verdeckte Adapter ein Modell mitbringt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`), PWA im Browser |
| Commit | `13d7bb2f` |
| Node-Version | 26.x |
| Adapter | `loop:ralph-hub` (Betriebsart `dark`), verdeckt: ein Harness mit `modelChoice: "start"` |
| Repro-Weg | PWA (Nutzermeldung, Journal) · Playwright gegen den E2E-Hub (Agent) |

## Logs

Hub-Journal, Start aus dem Formular mit gewähltem Loop:

```text
Dec 01 19:16:47  POST /api/sessions          → statusCode 422, responseTime 12.8 ms
```

Playwright gegen den E2E-Hub (`npx playwright test e2e/specs/loops.spec.ts -g BUG-0327`,
Barrierefreiheits-Snapshot nach dem Klick auf „Starten“):

```text
- alert: loop:fake-loop kann beim Start kein Modell wählen.
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run apps/pwa/test/features/new-session/harness-extras.test.ts` | nicht vorhanden; gegen das alte Verhalten rot (Loop-Fall liefert `model` und `args`) |
| E2E | `npx playwright test e2e/specs/loops.spec.ts -g BUG-0327` | nicht vorhanden; rot — Formular bleibt mit der 422-Meldung stehen |
| Contract (`adapter-testkit`) | — | nicht betroffen (PWA) |

Die bestehende Spec „ein Loop: Felder kommen vom Loop …“ traf den Fall nicht: Sie wählt
den Loop, ohne vorher einen Harness mit Modellwahl zu wählen, und ohne Loop steht das
Modell-Feld leer.

## Eingrenzung

`apps/pwa/src/features/new-session/CreateSession.tsx` — `submit()` hängt `model` (und
`args` mit Skill/Modus) an den Körper von `POST /api/sessions`, sobald
`modelChoice && model` gilt. Beide kommen vom weiter bestehenden `adapter`-Zustand: Der
Modell-Effekt füllt das Default-Modell dieses Adapters vorbefüllt, unabhängig vom
gewählten Loop. Der Hub lehnt zu Recht ab (ADR-0018): `refuseSpec` in
`packages/core/src/modules/harness/features.ts` gegen den Loop-Shim
(`packages/core/src/modules/loops/loop-adapter.ts`, `modelChoice: "none"`). Denselben Weg
gehen Reste in `args`: `permissionMode` („kennt den Modus … nicht“) und `agent`
(„kennt keine Agenten“).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — PR #644 gemergt (`0f7deb37`), PWA ausgeliefert
- [x] Live-Verify 01.12.2026: Start aus dem Formular mit Loop `ralph-hub` (dark) geht durch — die Session entstand, Agent `cursor` und Modell `auto` wurden vom Hub in den Befehl umgesetzt (PR #648)
