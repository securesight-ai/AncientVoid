# ADR-0129 — Dark Factory für Ralph: Merge nur durch den Connector, interner Akteur `automation`

**Status:** akzeptiert (Nutzerauftrag 29.11.2026: Ralph darf in der Dark
Factory ohne Menschen laufen, auch per Automation gestartet, inklusive
Auto-Merge bei Grün) · **Betrifft:** EPIC-P91 Spur A, Nachtrag zu
[ADR-0110](0110-ralph-im-hub.md) §5, [ADR-0113](0113-ralph-review-session.md),
[ADR-0038](0038-loop-dark-factory.md); `packages/contracts` (`loops/`,
`approvals/policy.ts`, `automations/`), `packages/core`, `apps/hub`,
`packages/loops/ralph-hub`
**Nachtrag:** [ADR-0133](0133-dark-factory-autonom.md) ändert, was nach einem
roten Gate geschieht (Selbstreparatur, Wiederaufnahme) und den Wiederanlauf.

## Kontext

ADR-0110 §5 verbietet dem hub-getriebenen Ralph Push und Merge. ADR-0038
macht `dark` zur riskanten Betriebsart, die nur ein Mensch startet. Der
Auftrag verlangt Läufe ohne Menschen vom Ziel bis zum Merge. Beim Lesen des
Bestands (29.11.2026) fielen vier Lücken auf, die ein Auto-Merge nicht erbt:

1. Die Review-Rolle (ADR-0113) liest eine State-Datei mit festem Namen. Eine
   alte Datei mit `wartend` gälte sofort als grünes Urteil.
2. Endet die Review-Session ohne Endzustand, wartet der Arbeitslauf endlos.
3. `POST /api/sessions` mit `adapter: "loop:…"` zählt als `sessions.create`
   (Flotte: erlaubt, Agent: erfragbar) und umgeht damit `loops.start`.
4. `gh pr merge --auto` merged sofort, wenn das Ziel-Repo keine
   Required Checks erzwingt.

## Entscheidung

### 1. Nachtrag zu ADR-0110 §5: zwei Betriebsarten

`goal-gate` bleibt unverändert: Ende bei `wartend`, kein Push, kein Merge.
`dark` ist eine **riskante** Betriebsart mit den Gates
`verify → review → ci → merge`. Jedes rote Gate endet als `blocked` mit
Gate-Name und Grund. Es gibt keinen Rückfall auf ein Menschen-Gate, der
stillschweigend wartet.

### 2. Merge-Hoheit beim Connector

Nur der Connector pusht, legt den PR an und ruft
`gh pr merge --auto --merge` auf — nie der Agent, nie Squash, nie
Force-Push, nie ein Push auf den Basis-Branch.

- **Erst grün, dann Merge-Befehl.** Der Connector wartet selbst, bis jeder
  Required Check (Config, Vorgabe `verify`) erfolgreich und kein anderer
  Check rot oder offen ist. Erst dann folgt der Merge-Befehl. Die
  Garantie hängt so nicht an der Branch-Protection des Ziel-Repos (weicht
  in der Reihenfolge bewusst von EPIC-P91 §3.2 ab).
- **Gebunden an den geprüften Stand.** Review, Push und Merge gelten für
  genau eine Commit-SHA (`--match-head-commit`). Ändert sich der Stand,
  endet der Lauf `blocked`.
- **`verify`** heißt: State `wartend`, alle Aufgaben erledigt, Branch
  `ralph/<target>` mit eigenen Commits, sauberer Arbeitsbaum, Diff unter dem
  Größenlimit, keine Binärdatei und **keine Änderung unter `.github/`** (ein
  Lauf darf die CI nicht ändern, die ihn freigibt).
- **Agent ohne `gh`.** Agenten-Züge (Arbeit und Review) bekommen ein `gh`
  im `PATH`, das jeden Aufruf ablehnt und Merge-Versuche vermerkt, sowie eine
  leere `gh`-Konfiguration ohne Token. Ein Vermerk beendet den Lauf laut.
  Zusätzlich gilt jeder Merge, Auto-Merge oder Stand auf dem Basis-Branch,
  den der Connector nicht freigegeben hat, als Abbruchgrund.
  **Das ist keine Sandbox:** Ein Agent mit absolutem Pfad und eigenen
  Zugangsdaten kann beides umgehen; die Nachprüfung erkennt es dann erst
  hinterher. Schutz davor leisten Branch-Protection und
  [ADR-0122](0122-sandbox-fuer-worker.md).

### 3. Review-Rolle schließt deterministisch ab

Im Dark-Lauf bekommt jede Review eine frische State-Datei mit zufälligem
Namensteil, ein Zeitlimit (Config) und den zu prüfenden Commit-Bereich. Nur
`wartend` ist grün. `blocked`, `stopped`, Zeitlimit, Startfehler und ein
veränderter Stand sind rot. Endet die Review-Session am Turn-Limit ohne
Urteil, schreibt der Connector `blocked`.

### 4. Bremsen gehören dem Hub

`LoopIo.dark?: LoopDarkGate` (neu, optional) — der Connector fragt, der Hub
entscheidet. Ohne dieses Tor startet `dark` nicht. Die Hub-Config
`darkFactory` wird bei **jeder** Frage frisch gelesen; unlesbar heißt aus.
Über das optionale `linkTrail` desselben Tors macht der Hub den Branch bei
Entire sichtbar ([ADR-0132](0132-entire-neben-git.md) Nr. 9); das ist kein Gate.

| Bremse | Wirkung |
|---|---|
| Not-Aus `enabled` (Vorgabe `false`) | kein Start, kein Push, kein Merge |
| Tageslimit Läufe und Merges (UTC-Tag) | Ablehnung mit Grund |
| Dedupe | höchstens ein offener Dark-Lauf je Ziel **und je Projekt** (die Läufe teilen sich den Checkout) |
| Diff-Größe | `verify` rot |

Zulassungen, Ablehnungen, Merge-Freigaben und Ergebnisse stehen in einem
Journal (`<dataDir>/dark/`, K7). Die Merge-Freigabe wird vor dem Befehl
dauerhaft geschrieben.

### 5. Interner Akteur `automation`

Neue Akteursart. Über HTTP darf sie **nichts** (auch nicht lesen). Intern
erlaubt `automationPolicyFor` genau eine Aktion: `loops.start` mit
`ralph-hub` und `dark` auf einem Projekt der Allowlist `darkFactory.projects`.
Jede Erweiterung braucht einen neuen ADR.

`loops.start` bleibt für `agent:`, `bridge:`, `fleet:`, `display:` und
`companion:` `deny`. Folgen:

- Jeder HTTP-Sessionstart mit `loop`, `adapter: "loop:…"` oder `args.loop`
  ist `loops.start`.
- Automationen mit Ziel `loop` verwaltet nur ein Mensch an diesem Hub:
  `agent:` ist für `automations.*` gesperrt, und Flotten-Tokens erreichen
  `/api/automations` über HTTP nicht (ADR-0017). Wird die Route je
  flottenfähig, braucht sie für Ziel `loop` eine eigene Menschen-Prüfung
  (ein Test hält das fest).
- Der connector-interne Starter (ADR-0113) lehnt `dark` ab: Ein Lauf erzeugt
  keine weiteren Dark-Läufe.

### 6. Wiederanlauf (K7)

Die Phase des Laufs liegt im Loop-Cursor, die Bremsen im Journal. Vor dem
Anlegen sucht der Connector den PR zum Branch und übernimmt ihn — ein
Neustart erzeugt keinen zweiten PR.

Ein Dark-Lauf wartet ohne eigenen Prozess auf Review und CI; seine Session
steht dann auf `idle`. Die Recovery ruft `recover()` für solche Sessions
bisher nicht (ADR-0050). Ausnahme, core-intern: Der Loop-Shim meldet
`resumesWhileIdle` für Dark-Läufe und Dark-Reviews. Alle anderen Sessions,
auch `goal-gate`, verhalten sich wie vorher. Am Adapter-Vertrag ändert sich
nichts.

## Alternativen

- **Merge-Befehl sofort nach PR-Anlage, GitHub wartet:** nur sicher mit
  Required Checks im Ziel-Repo. Verworfen.
- **Agent merged selbst nach Prompt-Regel:** keine prüfbare Grenze. Verworfen.
- **`loops.start` für ein Automations-Token öffnen:** ein Token ist
  weitergebbar und gilt für HTTP. Verworfen.
- **Worktree je Dark-Lauf:** erlaubt parallele Läufe, braucht aber ein
  Arbeitsverzeichnis je Spawn im Adapter-Vertrag. Zurückgestellt.

## Folgen

- Freigegebene Projekte sollten eigene Checkouts sein: Der Lauf wechselt
  dort den Branch und verlangt einen sauberen Arbeitsbaum. **Nachtrag
  (ADR-0141, 01.12.2026):** nicht mehr — der Lauf arbeitet in seinem eigenen
  Worktree; der Checkout des Menschen bleibt unberührt.
- Der Branch `ralph/<target>` darf beim Start nicht existieren; nach einem
  `blocked` entscheidet ein Mensch über Branch und PR.
- `dark` läuft nur auf POSIX-Hosts (`sh`); anderswo scheitert der Start laut.
- Echter Probelauf mit echtem Repo und Auto-Merge: Freigabe durch Jan,
  Abnahme über EPIC-P000. Bis dahin ist alles nur mit Attrappen belegt.
