# ADR-0130 — Entire neben der Git-Seite: nur lesend, Git bleibt führend

**Status:** akzeptiert (Nutzerauftrag 29.11.2026, EPIC-P91 Spur C) ·
**Betrifft:** Nachtrag zu [ADR-0071](0071-git-commit-graph.md);
`packages/contracts/src/{git-graph,entire}/`,
`packages/core/src/modules/{git-graph,entire}/`, `apps/hub/src/modules/entire/`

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

4. **Anreicherung nur lesend.** Modul `entire` kennt genau vier Aufrufe:
   `trail list`, `trail show`, `trail timeline`, `checkpoint explain`, jeweils
   `--json` mit ausdrücklichem Projekt bzw. Repo (aus dem GitHub-`origin`).
   Kein Befehl, der schreibt.
5. **Eigenes Arbeitsverzeichnis.** Die CLI läuft in einem leeren Git-Ordner
   des Hubs (`<dataDir>/entire-cwd`), nie im Projekt: keine Dateien im
   Projekt, keine Projekt-Konfiguration, die das Ziel umlenkt.
6. **„Nicht verbunden“ ist ein Zustand.** Fehlende CLI, fehlender Login,
   unbekanntes Repo, Zeitlimit und fremdes Format kommen als
   `{ ok: false, reason, message }` mit HTTP 200. Der Git-Graph hängt nicht
   davon ab; er wird getrennt geladen.
7. **Grenzen.** 10 s je Aufruf, 20 s für alle Trail-Details, höchstens 20
   Trails und 50 Timeline-Einträge; Antworten 60 s im Speicher, Fehler 30 s.
8. **Rechte.** `GET /api/entire/…` zählt wie der Git-Graph als `read`; über
   die Flotte nicht erreichbar.

## Alternativen

- **Zuordnung über die Entire-API:** ohne Login keine Abzeichen. Verworfen.
- **Eigene Route für Trailer:** zweiter `git log` für dieselben Commits.
  Verworfen.
- **Entire-API direkt ansprechen:** der Hub müsste Anmeldedaten selbst
  halten. Verworfen.

## Folgen

- Das Feld ist optional; ältere Clients ignorieren es.
- Abzeichen und Trail-Spalte in der PWA sind eigene Schritte (EPIC-P91).
- Die Formate von `trail show` und `trail timeline` stammen aus dem Quelltext
  der CLI 0.13.5, nicht aus einer echten Antwort (es gab keinen Trail).
  `checkpoint explain --json` liefert Agent, Modell und Token, aber weder
  Zusammenfassung noch Dateien; Dateien kennt der Git-Graph.
