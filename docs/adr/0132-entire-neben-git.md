# ADR-0132 — Entire neben der Git-Seite: Git bleibt führend

**Status:** akzeptiert (Nutzerauftrag 29.11.2026, EPIC-P91 Spur C; Nr. 9:
Nutzerentscheid 29.11.2026, „Dark-Läufe bekommen das Maximum an Autonomie“) ·
**Betrifft:** Nachtrag zu [ADR-0071](0071-git-commit-graph.md) und
[ADR-0129](0129-dark-factory-ralph-connector-merge.md);
`packages/contracts/src/{git-graph,entire,loops}/`,
`packages/core/src/modules/{git-graph,entire,dark-factory}/`,
`apps/hub/src/modules/entire/`, `packages/loops/ralph-hub/`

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

4. **Anzeige nur lesend.** Für die Ansicht kennt Modul `entire` genau vier
   Aufrufe: `trail list`, `trail show`, `trail timeline`, `checkpoint explain`,
   jeweils `--json` mit ausdrücklichem Projekt bzw. Repo (aus dem
   GitHub-`origin`). Keine Route schreibt. Einzige Ausnahme: Nr. 9.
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

9. **Dark-Läufe schreiben Trails** (T91.12). Nach dem veröffentlichten PR
   verknüpft der Connector den Branch über `LoopDarkGate.linkTrail?`
   (optional) mit einem Trail `Ralph dark: <Ziel>`.
   - Schreibbefehle: nur `trail create` und `trail link`. Nichts wird
     freigegeben, geschlossen oder gemergt.
   - Nur für den eigenen, zugelassenen Lauf und dessen Branch; bei Not-Aus
     nicht. Interaktive Sessions, `goal-gate` und HTTP erreichen den Weg nicht.
   - Nach außen gehen Ziel, Branch, Basis und PR-Link, nie der Auftragstext.
   - **Kein zweiter Trail:** vor jedem Schreiben `trail list` und `trail show`
     für offene Trails gleichen Titels. Ist das nicht lesbar, wird nicht
     geschrieben. Ein Trail ohne Branch wird ergänzt statt neu angelegt.
   - **Nie ein Gate:** jeder Fehlschlag steht als `loop.trail` mit
     `linked: false` im Verlauf und im Dark-Journal; ein zweiter Versuch folgt
     vor dem Merge. Der Lauf wartet höchstens die Zeitlimits der Aufrufe
     (Lesen 10 s, Schreiben 60 s).

## Alternativen

- **Zuordnung über die Entire-API:** ohne Login keine Abzeichen. Verworfen.
- **Eigene Route für Trailer:** zweiter `git log` für dieselben Commits.
  Verworfen.
- **Entire-API direkt ansprechen:** der Hub müsste Anmeldedaten selbst
  halten. Verworfen.
- **Der Agent legt den Trail an:** Zugriff nach außen aus dem Agenten-Zug,
  ohne Not-Aus und Journal. Verworfen.
- **Nur `--idempotency-key`:** gilt laut CLI allein für den Link-Schritt, das
  Anlegen bliebe doppelt möglich. Verworfen.

## Folgen

- Das Feld ist optional; ältere Clients ignorieren es.
- Abzeichen und Trail-Spalte in der PWA sind eigene Schritte (EPIC-P91).
- Die Formate von `trail show` und `trail timeline` stammen aus dem Quelltext
  der CLI 0.13.5, nicht aus einer echten Antwort (es gab keinen Trail).
  `checkpoint explain --json` liefert Agent, Modell und Token, aber weder
  Zusammenfassung noch Dateien; Dateien kennt der Git-Graph.
- `trail create` und `trail link` sind nur gegen eine Attrappe belegt. Ob
  Entire einen frisch gepushten Branch schon kennt, zeigt erst ein echter Lauf.
- Ein Trail bleibt nach einem blockierten Lauf offen; ein Mensch schließt ihn.
