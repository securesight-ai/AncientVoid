# 0176: Learning-Loop-Zugang wird fuer jedes Projekt und jeden Harness automatisch zugestellt

- **Status:** accepted
- **Date:** 2026-12-28
- **Evidence:** [P0031](../../sim/P0031-learning-loop-wird-je-nach.md), [P0026](../../sim/P0026-alle-modelle-ueber-selben-stabil.md), [P0027](../../sim/P0027-arbeitsplan-der-session-hoert-in.md)

## Context

Die Learning-Loop existierte als Regel und als Projektordner, aber ihr Zugriff hing vom Harness ab. Pi konnte eine globale `AGENTS.md` laden; FreeHand und andere Harness luden sie nicht. Damit begann ein neues Projekt je nach Harness entweder mit der Loop oder ohne sie. Der Test in `session-rules.test.ts` zeigte zudem, dass eine abgeschaltete Sitzungsregel bisher alle Zusatzinformationen unterdrückte.

## Decision

Die Learning-Loop bekommt zwei getrennte, verbindliche Zugänge:

1. `~/.agents/learning-loop/global.md` enthält ausschließlich projektübergreifende Regeln.
2. `docs/learning-loop.md` im Projekt enthält nur Bereiche, Fehlerbilder, Nachweise und Prüfwerkzeuge dieses Projekts.

Der Hub stellt beiden Pfad bei jeder neuen oder fortgesetzten Session her — unabhängig von `sessionRules.enabled`, Harness und Projekt. Die projektindividuelle Datei wird bei Bedarf aus `docs/learning-loop-projekt-vorlage.md` angelegt. `scripts/learning-loop-install.mjs` installiert die globale Datei und den Projektzugang. Ein Harness-spezifisches Regelwerk bleibt zusätzliche Verstärkung, aber nicht mehr Voraussetzung.

## Consequences

- Jedes neue Projekt bekommt denselben Einstieg; FreeHand, Pi, Claude und ACP müssen dafür keine eigene Regelinstallation besitzen.
- Globale und individuelle Regeln bleiben trennbar: Projektwechsel ändert nur die Projektdatei.
- Sessions ohne aktive Regeln erhalten weiterhin keine stillen Zusatzregeln; nur die beiden Lernzugänge werden genannt.
- Der Hub prüft Dateisichtbarkeit, nicht Inhalt. Eine falsche Projektdatei bleibt ein Qualitätsproblem und wird über Review und Sim-Akte verbessert.
- Diese Zustellung wird erneut überprüft, wenn ein Harness eine native, zuverlassige Regel-Injektion bekommt oder die Learning-Loop nicht mehr pro Session, sondern nur projektbezogen gelesen werden soll.
