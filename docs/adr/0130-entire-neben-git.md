# ADR-0130 — Entire neben der Git-Seite: nur lesend, Git bleibt führend

**Status:** akzeptiert (Nutzerauftrag 29.11.2026, EPIC-P91 Spur C) ·
**Betrifft:** Nachtrag zu [ADR-0071](0071-git-commit-graph.md);
`packages/contracts/src/git-graph/`, `packages/core/src/modules/git-graph/`

## Kontext

Entire verknüpft Commits über den Trailer `Entire-Checkpoint:` mit
Agenten-Sessions ([docs/entire.md](../entire.md)). Die Git-Seite zeigt davon
nichts. CLI und Login sind nicht überall vorhanden.

## Entscheidung

1. **Zuordnung aus Git allein.** `buildGitGraph` liest die Trailer
   `Entire-Checkpoint:` im selben `git log` mit und liefert sie als
   `GitGraphCommit.checkpoints?: string[]`. Kein Netz, keine Entire-CLI.
2. **Nur echte Trailer.** Es zählt, was Git als Trailer erkennt (letzter
   Absatz). Eine Erwähnung im Fließtext ist kein Checkpoint.
3. **Fremder Text.** Die Werte stammen aus Commit-Nachrichten. Sie sind
   gekürzt (`GIT_GRAPH_MAX_CHECKPOINT_CHARS`), aber nicht geprüft; wer sie an
   einen Befehl gibt, prüft die Form zuerst.

## Alternativen

- **Zuordnung über die Entire-API:** ohne Login keine Abzeichen. Verworfen.
- **Eigene Route für Trailer:** zweiter `git log` für dieselben Commits.
  Verworfen.

## Folgen

- Das Feld ist optional; ältere Clients ignorieren es.
- Das Abzeichen in der PWA ist ein eigener Schritt (EPIC-P91).
