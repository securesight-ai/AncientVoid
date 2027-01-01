---
id: BUG-0523
slug: grenzregel-der-inferenz-adapter-steht-nur-als-test
status: open
severity: S4
area: scripts
instance: dev
commit: "6b2ae5c44"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2124"
epic: "EPIC-P131"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode)"
---

# BUG-0523 — Die Grenzregel der Inferenz-Adapter steht nur als Vitest-Test, nicht im Architektur-Check

## Gesehen

`npm run check:arch` (depcruise) und `npm run check:architektur` kennen die Regel aus EPIC-P131 §3.2
Regel 5 nicht: „kein `kind ===` in `features/inference` außerhalb der Registry und kein `kind` in
`features/statistics` außer den `aimetrics`-Quellen“. Die Regel prüft nur `grenze.test.ts` als Vitest-Test
im Feature. Die DoD von EPIC-P131 verlangt den Wächter als Teil von `check:arch`.

## Erwartet

Die Regel läuft mit den Architektur-Checks des Repos, die DoD-Formel von EPIC-P131 und der Check passen
zusammen — oder die DoD sagt ausdrücklich, dass der Test der Wächter ist.

## Repro

```text
npm run check:arch         # depcruise: Abhängigkeitsregeln, keine Textregel — exit 0 ohne Aussage zu `kind ===`
npm run check:architektur  # Metrik N1–N26; N27 (Inferenz-Grenze) fehlt
npx vitest run apps/hub/test/features/inference/grenze.test.ts   # grün — hier lebt die Regel
```

**Häufigkeit:** immer. Kein Produktfehler: Würde jemand im Feature doch auf die Art verzweigen, schlägt der
Test in jedem Lauf an (Tier A, `verify`). Offen ist nur der Ort der Regel.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `6b2ae5c44` |
| Node-Version | 26.15.1 |
| Adapter | — |
| Repro-Weg | Checker-Lauf |

## Logs

n/a — kein Lauf protokolliert die fehlende Regel; ihr Fehlen zeigt sich daran, dass keine Ausgabe sie nennt.

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Unit | `apps/hub/test/features/inference/grenze.test.ts` | grün; Wächter gegen `kind ===` im Feature |
| Architektur | `scripts/check-architektur.mjs` | ohne Metrik für die Inferenz-Grenze |

## Eingrenzung

`scripts/check-architektur.mjs` (Metrik N27). Die Abweichung ist seit T131.2 festgehalten (EPIC-P131
T131.2, `sim/P0058`): Die Datei braucht Kreuzfreigabe (1 878 Zeilen, `scripts/check-*.mjs`), deshalb der
Test im Feature zuerst. `check:arch` selbst ist depcruise und kann keine Textregel ausdrücken.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] Metrik N27 in `scripts/check-architektur.mjs` nachziehen (Kreuzfreigabe) — oder die DoD-Formel in
      EPIC-P131 auf den Test als Wächter umformulieren (Entscheidung der Entwicklerin).
