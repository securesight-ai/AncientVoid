---
id: BUG-0455
slug: css-tokens-ratchet-auf-main-rot
status: done
severity: S3
area: pwa
instance: dev
commit: "a92c8e00c"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1715"
epic: ""
created: 2026-12-23
reporter: "Agenten-Prüflauf beim Übernehmen der Performance-Runde, 23.12.2026"
---

# BUG-0455 — Der css-tokens-Ratchet ist auf `main` rot: `(pointer: coarse)` fehlt auf der Leiter

## Gesehen

`apps/pwa/test/css-tokens.test.ts` ist auf `main` (`a92c8e00c`) rot:
„mediaOffLadder bleibt unterhalb des Ratchet-Werts“ meldet `mediaOffLadder: 1 > Ratchet 0`.
Einziger Treffer ist `@media (pointer: coarse)` in `13-status-and-inventory.css`.

## Erwartet

Der Test ist auf `main` grün. Entweder steht `(pointer: coarse)` als dokumentierter Ausdruck auf
der Leiter (`docs/design-system.md` nennt ihn bereits), oder die Regel nutzt einen Ausdruck von der Leiter.

## Repro

Kein Hub, keine PWA nötig — der Defekt ist der Test selbst.

1. `main` auf `a92c8e00c` auschecken (oder nur `apps/pwa/src`, `apps/pwa/test` und `package.json` daraus entpacken).
2. `npx vitest run apps/pwa/test/css-tokens.test.ts`

**Ergebnis nach Schritt 2:** 1 Test rot, 13 grün.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Kopie von `main`, kein Hub) |
| Commit | `a92c8e00c` |
| Node-Version | 26.13.1 |
| Adapter | keiner |
| Repro-Weg | Vitest |

## Logs

```text
23.12.2026 23:28 · npx vitest run apps/pwa/test/css-tokens.test.ts · main a92c8e00c
 × css-tokens.test.ts > EPIC-P63 css-tokens-Ratchet (AC-P63-1) > mediaOffLadder bleibt unterhalb des Ratchet-Werts
AssertionError: mediaOffLadder: 1 > Ratchet 0 — Ratchet senken heißt: erst Zahl herabsetzen (rot), dann aufräumen (grün).
 Test Files  1 failed (1)
      Tests  1 failed | 13 passed (14)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/css-tokens.test.ts` | rot auf `main` |
| Contract (`adapter-testkit`) | nicht betroffen | — |

Der rote Test existiert. Die Lücke liegt im PR-Gate: `verify` in `.github/workflows/ci.yml`
fährt `npm run test:fast -- --changed origin/main`. Die Datei liest das CSS mit `readFileSync`,
statt es zu importieren — für `vitest --changed` ist sie an der CSS-Änderung unbeteiligt.
PR #1708 war deshalb grün (`gh pr checks 1708`: `verify` pass), obwohl der Commit `fc9d59341`
den Ausdruck einführte. Der nächste `nightly.yml`-Lauf auf `ci/full-suite` trifft darauf
(letzter grüner Lauf: 21:32 UTC auf `d4aabf6d2`, vor dem Merge um 21:43 UTC).

## Eingrenzung

- `apps/pwa/src/app/styles/13-status-and-inventory.css` — `@media (pointer: coarse)` für
  `.dock-toggle` und `.chat-stream-toggle`, eingeführt mit `fc9d59341` (PR #1708, BUG-0444).
- `apps/pwa/test/css-tokens.test.ts` — die Leiter `ATOMS` führt `(pointer: fine)`, nicht `(pointer: coarse)`.
- `docs/design-system.md:236` beschreibt die Regel bereits mit `(pointer: coarse)`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `(pointer: coarse)` steht auf der Leiter in `css-tokens.test.ts`
