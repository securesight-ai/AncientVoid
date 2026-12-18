---
id: BUG-0302
slug: schneller-kern-flaked-nach-recovery-ohne-warten
status: done
severity: S3
area: server
instance: dev
commit: "a67c9675"
forge: "https://github.com/securesight-ai/AncientVoid/issues/568"
epic: ""
created: 2026-11-30
reporter: "pi (Selbstbeobachtung im CI)"
---

# BUG-0302 — Der schnelle Kern flaked: nach der Recovery wird ohne Warten gelesen

## Gesehen

Im Gate `verify` des **schnellen Kerns** schlug genau ein Test fehl:
`packages/core/test/modules/sessions/session-manager.test.ts > SessionManager — reporting
sink dispatch (T4.1 …)` mit `AssertionError: expected false to be true` in Zeile 1427
(`expect(text.endsWith("again")).toBe(true)`).

Betroffen war Lauf 46410253377 auf PR #532 — ein **reiner Doku-PR** (nur `PROGRESS.md` und
`bugs/…md`). Beim erneuten Anstoßen desselben Laufs war `verify` grün (SUCCESS).

## Erwartet

Der schnelle Kern entscheidet reproduzierbar. Ein Doku-PR darf nicht an einem Test
scheitern, der von der Ankunftszeit eines Prompte beim Fake-Adapter abhängt — sonst ist
das Gate eine Lotterie, und jeder grüne Lauf sagt weniger, als er soll.

## Repro

Voraussetzung: keine Hub-Sitzung nötig, nur der Kern-Test.

1. `npx vitest run packages/core/test/modules/sessions/session-manager.test.ts -t "reporting sink dispatch"`
   auf cachyos-ai: **dreimal hintereinander grün** (5 passed / 42 skipped je Lauf).
2. Im CI (GitHub-Runner, Ubuntu-Image 20261122.9) derselbe Stand: **ein Fehlschlag** in
   Zeile 1427, Protokoll in Lauf 46410253377; nach `gh run rerun --failed` grün.

Der Fehler ist also belastungsabhängig, nicht inhaltlich.

## Ursache (belegt, nicht gemutmaßt)

Im Testblock ab Zeile 1400 wird nach dem ersten Lauf **mit** `waitFor` auf ein Ereignis
gewartet (Zeilen 1401–1404). Nach der Recovery fehlt dieses Warten:

```ts
const ack = await second.manager.steer(record.id, { kind: "prompt", text: "again" });   // 1418
expect(ack.ok).toBe(true);                                                              // 1419
const text = seen.at(-1) ?? "";                                                         // 1422
expect(text).toContain("FORM");                                                        // 1423
expect(text.endsWith("again")).toBe(true);                                              // 1427
```

`steer` auf einer beendeten Session geht als **Neustart** raus (K7 / ADR-0050, so im
Kommentar ab Zeile 1420 beschrieben). `ack.ok` bestätigt nur die Annahme, nicht die
Ankunft beim Fake-Adapter: `seen` wird erst gefüllt, während der neu gestartete Adapter
seinen Start-Wrapper (`FORM` … `DELTA` … Prompt) zusammensetzt. Der Test liest `seen`
sofort — unter CI-Last ist der letzte Teil („again") noch nicht geschrieben.

## Fix-Richtung

Vor dem Auslesen von `seen` dasselbe `waitFor`-Muster wie weiter oben (Zeilen 1401–1404)
benutzen: warten, bis `seen.at(-1)` den Text „again“ enthält, mit knapper Frist, damit ein
echter Regelfehler weiterhin rot wird. Kein Sleep, kein Nachgeben der Frist.

## Nachweis dieses Befunds

- CI-Log Auszug (Lauf 46410253377): `FAIL packages/core/test/modules/sessions/session-manager.test.ts
  > SessionManager — reporting sink dispatch (T4.1 …)` · `Test Files 1 failed | 492 passed | 1 skipped`,
  `Tests 1 failed | 3724 passed | 29 skipped`.
- Rerun desselben Laufs: `verify=SUCCESS` (PR #532 gemerged als `a67c9675`).
- Lokal dreimal grün, oben dokumentiert.

## Behoben

Der Test wartet vor dem Lesen von `seen` per `waitFor`, bis der Neustart den Prompt „again“ beim Adapter abgeliefert hat (Fix-Richtung der Akte). Derselbe Test flakte am 18.12.2026 erneut an PR #1422.
