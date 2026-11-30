---
id: BUG-0310
slug: resize-nach-start-verloren-ci-flake
status: done
severity: S3
area: server
instance: dev
commit: "7cd9ea3c"
forge: "https://github.com/securesight-ai/AncientVoid/issues/558"
epic: ""
created: 2026-11-30
reporter: "omp (Selbstbeobachtung in der CI)"
---

# BUG-0310 — Terminal-Resize direkt nach dem Start kann verloren gehen (in der CI als Flake sichtbar)

## Gesehen

Im Gate `verify` schlug zweimal genau ein Test fehl:
`apps/hub/test/modules/terminal/terminal.test.ts > terminal routes (ADR-0087) > r-Frame resized die laufende Sitzung (stty via /proc)`
mit `Error: timeout: Resize auf 20x120` nach rund 10 s — in Lauf 46326438349 (PR #527,
30.11.2026 00:05 UTC) und in Lauf 46323942069 (PR #526, 29.11.2026 23:38 UTC). Beide Male war
derselbe Lauf nach `gh run rerun --failed` grün. Keiner der beiden PRs ändert etwas am Terminal.

## Erwartet

Ein `r`-Frame direkt nach dem `s`-Frame (Sitzungs-id) stellt die Fenstergröße der laufenden
Sitzung zuverlässig ein. Der Test entscheidet reproduzierbar, ohne von der Last des Runners
abhängig zu sein.

## Repro

**Nicht bestätigt** — lokal nicht reproduziert, nur in der CI gesehen.

1. `npx vitest run apps/hub/test/modules/terminal/terminal.test.ts` lokal:
   **dreimal grün** (8/8 je Lauf).
2. In der CI (GitHub-Runner) derselbe Test in zwei von 80 `ci`-Läufen vom 29.–30.11.2026 rot,
   je im ersten Versuch (Läufe unter „Logs“).
3. `gh run rerun <id> --failed` auf beide Läufe: `verify` grün.

Der Fehler ist lastabhängig: Er tritt nur auf, wenn das Resize ganz früh in der Sitzung ankommt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-Runner (Job `verify`), Ubuntu 26.04, Image 20261122.9.1 |
| Commit | `7cd9ea3c` (PR #527) und `94f0cfc1` (PR #526) |
| Node-Version | v24.22.3 |
| Adapter | Terminal-Routen (ADR-0087), Ziel `hub` lokal |
| Repro-Weg | nur Testlauf (`vitest`); weder PWA noch `hubctl` |

## Logs

`gh run view 46326438349 --attempt 1 --log-failed` (30.11.2026 00:05:56 UTC):

```text
FAIL apps/hub/test/modules/terminal/terminal.test.ts > terminal routes (ADR-0087) > r-Frame resized die laufende Sitzung (stty via /proc)
Error: timeout: Resize auf 20x120
 ❯ until apps/hub/test/modules/terminal/terminal.test.ts:240:38
 ❯ apps/hub/test/modules/terminal/terminal.test.ts:248:5
 Test Files 1 failed | 493 passed | 1 skipped (495)
```

`gh run view 46323942069 --attempt 1 --log-failed` (29.11.2026 23:38:07 UTC): derselbe Fehler,
`Test Files 1 failed | 491 passed | 1 skipped (493)`. Versuch 2 beider Läufe: `verify` grün.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/terminal/terminal.test.ts` | lokal grün, in der CI manchmal rot |
| Contract (`adapter-testkit`) | — | nicht betroffen |

Der Fall ist der rote Test schon — er wird aber nur rot, wenn das Zeitfenster weit genug
offen ist. Für den Fix braucht es einen Fall, der das Fenster sicher öffnet (Resize, bevor
der Shell-Prozess existiert), statt auf Last zu hoffen.

## Eingrenzung

Am Code abgelesen, nicht gefahren — vom `bugfix` zu bestätigen:

- Der Test sendet das `r`-Frame sofort nach dem `s`-Frame (`terminal.test.ts:244-251`) und
  wiederholt danach nur `stty size`, nicht das Resize. Kommt das Resize nicht an, läuft der
  Fall in sein 10-s-Limit.
- `resize()` in `terminal.routes.ts:150-156` sucht den PTY-Slave nur bei
  `session.ptyPath === null` und nur, wenn ein `r`-Frame eintrifft. Liefert `ptySlavePath`
  (`pty-resize.ts:31-41`) noch kein `/dev/pts/*`, weil `script` sein Kind noch nicht
  gestartet hat, bleibt `null` — und ohne weiteres `r`-Frame gibt es keinen zweiten Versuch.
- Betroffen wäre nicht nur der Test: Ein Client, der direkt nach dem Verbinden einmal
  resized, bekäme die Größe erst beim nächsten Resize.

## Fix und Nachweis

Nightly [46504630718](https://github.com/securesight-ai/AncientVoid/actions/runs/46504630718)
und `verify` [46509837253](https://github.com/securesight-ai/AncientVoid/actions/runs/46509837253)
trafen denselben Fehler erneut. Der lokale Route-Test hält das anfängliche
`stty` an und verarbeitet zwei Resize-Frames vor Freigabe. Vor dem Fix sucht
der Hub dabei bereits zweimal nach dem PTY. Der Fix wartet über einen
privaten Deskriptor auf das initiale `stty` und wendet die jüngste Größe
seriell an. Der Test misst danach `20 120` im echten Terminal.

Die vier betroffenen Terminal-Testdateien liefen mit 29 grünen Tests.
Shell-Start und Wiederverbinden in `e2e/specs/terminal.spec.ts` liefen
je dreimal grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
