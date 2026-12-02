# Entire-Integration

**Art:** referenz

Entire (entire.com) ist eine Git-Forge für Agent-Mensch-Kollaboration: sie
spiegelt Repos regional, koppelt Agent-Sessions als Checkpoints an Commits
und ersetzt PRs durch Trails. Wir nutzen sie als **interne Entwicklungsebene**
neben dem öffentlichen GitHub — der Code bleibt Open Source, die
Agent-Transkripte bleiben privat.

## Architektur (Stand 2026-11-29)

```
GitHub  securesight-ai/AncientVoid           ← Source of Truth (öffentlich, CI, PRs)
Entire  /gh/securesight-ai/AncientVoid       ← Mirror (aws-eu-central-1 + us-east-2)
GitHub  securesight-ai/AncientVoid-sessions  ← privater Checkpoint-Speicher
Entire  /gh/securesight-ai/AncientVoid-sessions ← Mirror davon (privat)
```

- **GitHub bleibt leading:** Alle Arbeit läuft wie gehabt über `origin`
  (gh-PR-Flow, verify-Gate, Branch-Protection). Die Mirrors folgen über die
  Entire GitHub App.
- **Checkpoints (Agent-Transkripte)** landen beim `git push` über den
  Hook automatisch im privaten `AncientVoid-sessions`-Repo (K5-Redaktion:
  Betterleaks-Scanner maskiert Secrets/Token vor jedem Write, best effort).
  Externe Contributors betrifft das nicht: Entire ignoriert geerbte
  `checkpoint_remote`-Settings bei Fremden (deren Sessions gehen an deren
  eigene Remotes).
- **Pushes durch Entire** (optional, bei GitHub-Ausfall oder für
  Agenten-Clone-Geschwindigkeit): `git push entire <branch>` — wird nach
  GitHub geforwarded, Branch-Protection greift weiter.

## Was im Repo liegt

| Datei | Zweck |
|---|---|
| `.entire/settings.json` | Checkpoint-Ziel (`github:securesight-ai/AncientVoid-sessions`) |
| `.entire/.gitignore` | Entire-lokale Dateien (settings.local.json, logs, …) |
| `.opencode/plugin/entire.ts` | OpenCode-Capture (vendortes Plugin der Entire CLI, MIT) |
| `.githooks/commit-msg` + `.githooks/commit-msg.check.mjs` | Notations-Check als Sh-Wrapper (siehe unten) |
| `.githooks/.gitignore` | Entire-lokale Hook-Artefakte |

## Wichtig für Agenten (und alle mit Entire-CLI)

- **`.githooks/`-Wrapper-Stand nie committen.** `entire enable` (und das
  OpenCode-Plugin bei jedem Agent-Turn) installiert Wrapper in `commit-msg`
  und `pre-push` und benennt die Originale nach `*.pre-entire` um. Das ist
  Maschinenzustand — erscheint als `M .githooks/commit-msg`/`M .githooks/pre-push`
  und bleibt uncommittet (die `.pre-entire`-Dateien sind per
  `.githooks/.gitignore` bereits unsichtbar).
- **Hook-Chaining und Node-ESM:** Entire's `.pre-entire`-Umbenennung bricht
  Node-ESM-Hooks (`ERR_UNKNOWN_FILE_EXTENSION`). Deshalb ist `commit-msg`
  ein Sh-Wrapper, der `commit-msg.check.mjs` aufruft — klappt mit und ohne
  Entire. Neue eigene Hooks ebenso bauen (Endung `.mjs` + Sh-Wrapper), nie
  endungslose Node-Skripte direkt als Hook.
- Commit-Trailer `Entire-Checkpoint: …` kommen vom `prepare-commit-msg`-Hook
  (lokal, Entire-installiert) — sie verknüpfen Commit und Session. Nicht von
  Hand anfassen.

## Git-Seite des Hubs (EPIC-P91, ADR-0132)

`GET /api/git-graph` liefert je Commit die Werte der Trailer
`Entire-Checkpoint:` als `checkpoints`. Das kommt aus `git log` allein und
braucht weder Netz noch Entire-CLI.

Mit installierter und angemeldeter CLI reichert der Hub an; die Ansicht
**liest nur**:

| Route (`session=` oder `project=`) | Inhalt |
|---|---|
| `GET /api/entire/trails` | Trails des Repos mit Branches, Status und Merge-Gates |
| `GET /api/entire/timeline?trail=<n>&branch=<b>` | Aktivität eines Branches, neueste zuerst |
| `GET /api/entire/checkpoints/<id>` | Sessions eines Checkpoints: Agent, Modell, Token |

- Das Repo kommt aus dem GitHub-Remote `origin` des Projekts.
- Ohne CLI, Login, Verknüpfung oder Antwort steht `ok: false` mit Grund und
  Satz in der Antwort (HTTP 200); der Git-Graph bleibt unberührt.
- Die CLI muss im `PATH` des Hub-Dienstes liegen und für dessen Nutzer
  angemeldet sein (`entire auth status`).

## Oberfläche: Session-Reiter „Git“ (EPIC-P91 T91.9, T91.11)

- **Checkpoint-Abzeichen** an jedem Commit mit Trailer, auch ohne
  Entire-Verbindung. Ein Klick öffnet die Details: Agent, Modell und Token von
  Entire, die geänderten Dateien aus Git. Eine Zusammenfassung liefert die CLI
  nicht. Werte, die keine Checkpoint-ID sind, werden nicht abgefragt.
- **Breite Fläche** (ab 700 px, Höhe über 520 px): Trail-Spalte rechts neben
  dem Graphen. Die Timeline-Einträge stehen in der Zeile ihres Commits, in der
  Farbe seiner Spur. Das Trail-Band eines Branches (Absicht, Status, Gates und
  Findings, Approvals) steht an der Zeile seiner Spitze und rollt in sich, wenn
  es lang wird. Oben in der Spalte stehen der Verbindungsstand und die Bänder,
  deren Branch nicht im geladenen Verlauf liegt.
- **Schmale Fläche** (Handy): Knopf „Trails“ öffnet ein Blatt mit Bändern und
  Timeline; jeder Eintrag nennt dort seinen Commit.
- Einträge ohne passende Commit-Zeile, unlesbare Einträge sowie „unvollständig“
  und „gekappt“ werden benannt angezeigt.
- **Dark-Läufe** tragen im Band das Abzeichen „Dark-Lauf · Ralph“. Erkennung:
  Trail-Titel beginnt mit `Ralph dark: ` **und** Branch mit `ralph/`.
- Der Graph lädt unabhängig von Entire. Ohne Verbindung steht dort der Satz des
  Hubs (z. B. „Entire nicht verbunden: …“); die PWA gibt nach 45 s auf.
- Für Sessions eines anderen Flotten-Hosts fragt die PWA Entire nicht ab.
  Entire-Antworten werden nicht für den Offline-Betrieb zwischengelagert.
- Die PWA bietet keine schreibende Entire-Aktion; Links nur mit `https`.
- Tests rufen nie die echte CLI auf: `e2e/support/bin/entire` ist eine Attrappe,
  die im `PATH` jedes Test-Hubs vorn liegt.

### Dark-Läufe als Trail

Ein [Dark-Lauf](loops.md) verknüpft seinen Branch nach dem Pull Request als
Trail `Ralph dark: <Ziel>` (`entire trail create` bzw. `link`). Das ist der
einzige schreibende Zugriff des Hubs (ADR-0132 Nr. 9).

- **Fabric (ADR-0143):** Hub-`EntireAdapter` (probe/prepare/observe/resolve/
  syncApproved) validiert ProvenanceManifest; Profile `required|best-effort`,
  Sync nur autorisiert privat — kein stiller Downgrade ([EPIC-P96](../epics/EPIC-P96-dark-fabric-entire.md)).
- Not-Aus (`darkFactory.enabled`) stoppt auch das Schreiben.
- Ohne CLI, Login oder Verknüpfung steht „Entire-Trail übersprungen — …“ im
  Verlauf; der Lauf geht unverändert weiter.
- Bestehende offene Trails gleichen Titels werden wiederverwendet.
- Den Stand je Lauf zeigt `GET /api/dark-factory` unter `trail`.

## Kosten und Grenzen (Nutzerentscheid 2026-11-28)

- Kostenfrei: Git-Hosting/Mirrors, Checkpoints/Session-Storage, Trails,
  Suche, entire-graph/brain.
- Kostenpflichtig (Prepaid-Credits): die Review-/Eval-**Agents** auf
  Entire-Sandboxes. Nicht aktiviert; die $100-Trial-Credits waren für neue
  Accounts pausiert. **CI bleibt bei GitHub Actions** (`ci.yml`/`nightly.yml`)
  — Entire führt selbst keine Builds/Tests aus, sondern integriert nur
  externe Anbieter (Depot/Buildkite/Dagger/RWX).

## Befehle

```bash
entire status                          # Repo-Zustand: Checkpoints, Agent, Ziel
entire repo view /gh/securesight-ai/AncientVoid   # Mirror-Placements
git fetch entire                       # vom Mirror lesen (EU-Region)
git push entire <branch>               # durch Entire nach GitHub pushen
entire repo mirror resync /gh/securesight-ai/AncientVoid  # Sync anstoßen
entire checkpoint list                 # Checkpoints dieser Sessions
```

Login-Kontext: `SiLenTTz@eu.auth.entire.io` (GitHub-Identität, EU).
CLI-Installation: <https://docs.entire.com/installation>.
