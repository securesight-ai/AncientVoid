---
id: BUG-0503
slug: laerstaerke-regler-sendet-prozent-als-db
status: done
severity: S3
area: pwa
instance: dev
commit: "a6f7189e6"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1624"
epic: "EPIC-P104"
created: 2026-12-22
reporter: "Agent, 22.12.2026 (bei der Umstellung auf cliamp 3, BUG-0437)"
---

# BUG-0503 — Der Lautstärke-Regler der Player-Seite sendet Prozent als dB und zeigt die Lautstärke nicht

## Gesehen

Auf der Player-Seite (Medien) lässt sich die Lautstärke mit dem Regler nicht
leiser als 0 dB stellen: links (`0`) sendet `volume {value: 0}` — das ist
0 dB, volle Lautstärke. Jede Stellung ab 6 landet bei +6 dB, der Obergrenze
des Spielers. Den Bereich dazwischen gibt es nicht. Und der Regler zeigte
nie die eingestellte Lautstärke: er hatte keinen Wert.

Am Live-Hub nicht durch Wiedergabe beobachtet (bewusst vermieden), sondern
aus Code und der Doku von cliamp erschlossen — aufgefallen am 22.12.2026 bei
der Umstellung auf Protokoll 3 (BUG-0437). Es gilt für cliamp 2.4.1 wie 3.1.0.

## Erwartet

0 ist die Untergrenze des Spielers (`volume_min`, Standard −50 dB), 100 ist
+6 dB, und der Regler zeigt, was der Spieler meldet.

## Repro

Voraussetzung: Player läuft, `player.enabled`; am Handy oder am PC die
Seite Medien → Player.

1. Regler „Lautstärke“ ganz nach links ziehen.
2. `cliamp remote call state.get` (2.4.1: `cliamp remote state`) →
   `settings.volume` ist `0`, nicht `-50`.

**Ergebnis nach Schritt 2:** 0 dB. **Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `a6f7189e6` (vor dem Fix) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | PWA, `cliamp remote call` |

## Logs

```text
apps/pwa/src/features/media/presentation/PlayerTab.tsx:45
  <input type="range" min="0" max="100" onChange={(e) => onCall("volume", { value: Number(e.target.value) })} />

cliamp docs/cli.md:        `--vol` | float | 0 | `volume_min` (default -50) to +6 dB
cliamp v2.4.1, remote-control.md:  `volume` sets an absolute dB value.
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Einheit | `apps/pwa/test/features/media/media-hub.test.tsx` | zwei Fälle „BUG-0503“ — Regler sendet `−50 / −22 / +6` statt `0 / 50 / 6` und zeigt die gemeldete Lautstärke; ohne Fix rot |
| E2E | `e2e/specs/media-hub-cliamp-3.spec.ts` | Regler 50 → `player.volume {db: -22}` → Regler 50 |

**Lücke vorher:** Kein Test fasste den Regler an.

## Eingrenzung

Nur die Oberfläche: `features/media/presentation/PlayerTab.tsx`. Die Leitung
ist recht — `volume {value}` war schon in 2.4.1 ein absoluter dB-Wert, und
der Mundart-Transport (BUG-0437) gibt ihn als `player.volume {db}` weiter
(`apps/hub/src/features/player/application/dialekt.ts:44`; `snapshot.volume`
ist die gemeldete Lautstärke in dB, `dialekt.ts:145`). Kiosk (`volume.adjust`,
±5 dB) und Mini-Player (lauter/leiser als Delta) sind nicht betroffen.

**Fix (PR [#1935](https://github.com/securesight-ai/AncientVoid/pull/1935), Fixes #1624):**
`features/media/domain/laerstaerke.ts` rechnet zwischen Regler und Spieler
(0 % = −50 dB, 100 % = +6 dB, auf ein Zehntel dB; Begrenzung an beiden
Enden). Der Regler zeigt die gemeldete Lautstärke und hält die Stellung der
Hand, bis der Spieler sie meldet — er springt nicht zurück. Hat der Spieler
eine andere Untergrenze als −50 eingestellt, begrenzt er selbst; der Regler
landet dann neben der gewählten Stelle, nie außerhalb. Die Brücke meldet die
Untergrenze nicht — sie auszulesen wäre eine Änderung am Vertrag.

## Nummer (28.12.2026)

Die Akte hieß BUG-0439, angelegt am 22.12.2026 in einem Sitzungs-Zweig, der
nie einen PR bekam. Zur selben Zeit vergab eine andere Sitzung 0439 an den
`null`-Textframe auf dem STT-Stream (Issue #1634, auf `main` erledigt) —
beide lasen „nächste Nummer“ aus ihrem eigenen Arbeitsbaum. Weil die Nummer
dort Geschichte ist (Commits, Issue, Indexzeile), bekommt diese Akte 0503; das
Issue #1624 heißt seit dem ebenso. Der Fix lag fertig im Zweig
`fix/bug-0439-lautstaerke-regler` (Commit ea6ce97e2) und wurde am 28.12.2026
auf den heutigen `main` gehoben.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt ([#1624](https://github.com/securesight-ai/AncientVoid/issues/1624))
- [x] `bugfix` — PR [#1935](https://github.com/securesight-ai/AncientVoid/pull/1935)

## Behebung (28.12.2026)

[#1935](https://github.com/securesight-ai/AncientVoid/pull/1935), seit 28.12.2026 auf `main`: 0 ist die Untergrenze
des Spielers (−50 dB), 100 ist +6 dB, der Regler zeigt die gemeldete Lautstärke. Unit-Test ohne Fix rot, mit Fix
14 grün; `media-hub-cliamp-3.spec.ts` grün.
