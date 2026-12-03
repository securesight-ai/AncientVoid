---
id: BUG-0337
slug: loop-betriebsart-springt-zurueck
status: done
severity: S2
area: pwa
instance: live
commit: "a67a5a7d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/668"
epic: EPIC-P88
created: 2026-12-02
reporter: Agent (E2E unter Last)
---

# BUG-0337 — Loop-Start: Betriebsart springt nach Dark-Wahl auf goal-gate zurück

## Gesehen

Im Startformular: Loop `ralph-hub` wählen, sofort Betriebsart `dark` setzen.
Unter Last (mehrere parallele Playwright-Läufe) steht die Betriebsart danach
wieder auf `goal-gate`; das Dark-Bestätigungsfeld erscheint nicht.

## Erwartet

Die gewählte Betriebsart bleibt `dark`. Spätere asynchrone Updates (Modell-
Vorberelegung aus dem Katalog) ändern nur Optionen, nicht die Betriebsart.

## Repro

1. Neue Session, Loop `ralph-hub`, Betriebsart `dark` (schnell nach der Loop-Wahl).
2. Wiederholen unter paralleler Last (`playwright … --repeat-each=12`, 4 Worker).

**Ergebnis:** In ~3 von 12 Läufen springt `mode` zurück auf `goal-gate`.

**Häufigkeit:** manchmal unter Last; lokal einmalig oft grün.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | E2E gegen Test-Hub |
| Commit | `f20e258d` |
| Node-Version | 26.x |
| Adapter | `loop:ralph-hub` |
| Repro-Weg | Playwright `e2e/specs/ralph-hub.spec.ts` ADR-0142 |

## Logs

Instrumentierung: Modell-Vorberelegung (`opencode → fake-model`) schrieb nach der
Dark-Wahl einen veralteten Loop-Stand (`mode=goal-gate`) zurück.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/loops/loop-form.test.ts` „BUG-0337“ | neu; rot ohne `applyLoopSpec`-Semantik |
| E2E | `ralph-hub.spec.ts` ADR-0142 `--repeat-each=12` | 3/12 rot ohne Fix |

## Eingrenzung

`apps/pwa/src/features/loops/LoopPicker.tsx`: `set`/`setOption` und die Modell-
Vorberelegung schrieben `{ ...value, … }` aus einem veralteten Render; Preact
rendert das Kind bei Eltern-Update nicht neu, wenn es schon in der Queue steht.

## Abschluss

Fix gemergt über PR #669 (Commit `a67a5a7d`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).

## Handoff

- [x] Datei im Index `README.md`
- [ ] GitHub-Issue angelegt
- [x] `bugfix`
