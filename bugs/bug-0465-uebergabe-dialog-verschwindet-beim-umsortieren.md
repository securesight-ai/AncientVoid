---
id: BUG-0465
slug: uebergabe-dialog-verschwindet-beim-umsortieren
status: done
severity: S2
area: pwa
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1729"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0465 — Der Übergabe-Dialog verschwindet samt Eingabe, wenn die Sitzungskarte die Gruppe wechselt

## Gesehen

Ein offener Dialog „Hier weiterarbeiten“ verschwindet nach dem Wiederverbinden, der bearbeitete Text ist weg.

## Erwartet

Der Dialog bleibt offen und behält die Eingabe, auch wenn sich die Liste dahinter umsortiert.

## Repro

1. In der Übersicht „Hier weiterarbeiten…“ öffnen.
2. Die Verbindung trennen, an der Session ändert sich etwas.
3. Die Verbindung wiederherstellen.

**Ergebnis:** Dialog weg.

**Häufigkeit:** mit dem neuen Abruftakt immer (E2E 0 von 10, auf dem alten Stand 10 von 10)

## Logs

```text
e2e/specs/session-continuation.spec.ts:134, Desktop und Tablet
```

## Tests

`e2e/specs/session-continuation.spec.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/pwa/src/features/overview/presentation/SessionRow.tsx`: Dialogzustand und Dialog hängen an der Karte.

## Behebung

Der offene Dialog liegt jetzt in der Übersicht oberhalb der Gruppen (`use-card-dialog.ts`, `DashboardView.tsx`) statt in der Karte. `hostApi` liefert je Rechner genau einen Client. Schneller Test: `apps/pwa/test/features/overview/card-dialog.test.ts`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
