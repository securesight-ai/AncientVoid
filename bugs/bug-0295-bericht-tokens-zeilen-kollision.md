---
id: BUG-0295
slug: bericht-tokens-zeilen-kollision
status: done
severity: S3
area: e2e
instance: dev
commit: "63e7a69e"
forge: "https://github.com/securesight-ai/AncientVoid/issues/485"
epic: ""
created: 2026-11-29
reporter: "Agent-Session e23620d7 (Nutzerwunsch Kopf kürzen / Eingabe leeren)"
---

# BUG-0295 — Bericht-Test: „Tokens“-Filter trifft zwei Zeilen (strict mode)

## Gesehen

Der E2E-Test „der Bericht zeigt Kosten, Tokens und geänderte Dateien“
(`e2e/specs/session.spec.ts`) scheitert mit einer Strict-Mode-Verletzung:
`locator('.kv-row').filter({ hasText: 'Tokens' })` löst zu **zwei** Elementen
auf, obwohl der Bericht nur eine Tokens-Zeile hat.

## Erwartet

Der Test filtert die Zeile über ihr Label („Tokens verarbeitet“), nicht über
den Zeileninhalt — und wird wieder grün.

## Repro

Voraussetzung: E2E-Hub mit `opencode`-Stand-in (Test-Lauf `npx playwright
test e2e/specs/session.spec.ts --project=mobile -g "Bericht zeigt"`).

1. Session anlegen mit Prompt „Lege eine DATEI an“ (Adapter `opencode`).
2. Auf Assistant-Antwort warten, Bericht-Reiter öffnen.
3. Der Bericht zeigt u. a. „Tokens verarbeitet“ **und** im Kontextfenster
   „{fill} Tokens — Fenstergröße unbekannt (ADR-0032)“.

**Ergebnis nach Schritt 3:** `row("Tokens")` matcht beide `.kv-row`-Zeilen →
`strict mode violation: … resolved to 2 elements`, Assertion auf „321“ scheitert.

**Häufigkeit:** immer (vier Läufe: 2× mit Arbeitsstand, 2× mit gestashtem
Stand — identisch, also unabhängig von der laufenden Änderung).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Test-Hub, eigener Port) |
| Commit | `63e7a69e` (main-HEAD) |
| Node-Version | 22 |
| Adapter | opencode (Stand-in `e2e/support/bin/opencode`) |
| Repro-Weg | Playwright-E2E (PWA) |

## Logs

Playwright-Fehler (gekürzt):

```text
Error: strict mode violation: locator('.kv-row').filter({ hasText: 'Tokens' })
  .locator('.v') resolved to 2 elements
  1) <span class="k">Tokens verarbeitet</span> …
  2) Kontextfenster-Zeile: „{fill} Tokens — Fenstergröße unbekannt (ADR-0032)“
    at expect(row("Tokens")).toContainText("321")
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/session.spec.ts` Test „der Bericht zeigt Kosten, Tokens und geänderte Dateien“ | **rot** (dieser Defekt) |

Vermutung: `session.context_pct`/`session.tokens_unknown_window` hat den
Wortlaut „Tokens“ in die Kontextfenster-Zeile gebracht (ADR-0032/ADR-0084),
nachdem der Test den groben `hasText: "Tokens"`-Filter bekam. Der rote Test
**ist** der Nachweis; der Fix gehört zu `bugfix` (Filter auf `.k`-Label
„Tokens verarbeitet“ statt Zeileninhalt).

## Eingrenzung

`e2e/specs/session.spec.ts:291` — Helper `row("Tokens")` filtert die ganze
`.kv-row` statt des Labels `.k`.

## Fix und Verifikation

Fix: Beide `row`-Helper im Test filtern jetzt über das Label
(`filter({ has: app.locator(".k", { hasText: label }) })`) statt über den
Zeileninhalt — die Kontextfenster-Zeile trifft nicht mehr mit.

Repro nach dem Fix: `npx playwright test e2e/specs/session.spec.ts
--project=mobile -g "Bericht zeigt"` — vorher rot (strict-mode violation,
gegen `63e7a69e` reproduziert), nach dem Fix grün (1 passed).
Produktcode unverändert — nur der Testfilter war zu grob.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen — gefixt (Filter auf `.k`-Label, Test rot→grün)
