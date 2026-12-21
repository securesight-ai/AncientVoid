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
- **pstack in `.claude/skills/` oder in der Nutzer-Config:** würde
  interaktive Sessions und den Inventar-Lint treffen. Verworfen (T91.5).

### 7. Profil `pstack` (T91.5, Spike 02.12.2026)

pstack ist die **Arbeitsweise eines Loop-Zugs**, nicht die Schleife und
nicht das Merge. Ralph bleibt die einzige Lifecycle-Autorität, der
Connector die einzige Merge-Instanz. Das Profil ist wählbar und **nicht**
die Vorgabe (AC-P91-6), bis T91.8 mit Budget belegt, dass es nützt.

**Pin.** Version `0.15.49` (Analyse 29.11.2026) an Revision
`4d5593ed7f5d978ab643800443aad3d8c131d289` des Repos `cursor/plugins`
(MIT). Upstream ist am 30.11.2026 auf `0.15.50` weitergegangen — genau
deshalb gilt der Pin, nicht „latest“. Die Hub-Config des Connectors nennt
`pstackDir`: den **Claude-Code-Harness-Baum** (`harness/pstack` dieser
Revision) mit `.claude-plugin/plugin.json`. Der Cursor-Quellbaum
(`.cursor-plugin/`) ist kein Ladeweg.

**Laden, ohne Repo oder Nutzer anzufassen.** Claude Code lädt ein Plugin
für genau eine Sitzung über `--plugin-dir` bzw. die Umgebungsvariable
`CLAUDE_CODE_PLUGIN_DIRS` (ab v2.1.280; Projekt- und Local-Settings
können sie nicht setzen). Der Connector

1. kopiert den gepinnten Baum in das **Run-Verzeichnis** des Loops
   (`.ralph/dark/<sessionId>/pstack`, neben Guard und Brief — nicht in
   den Worktree, nicht in den Projekt-Checkout, nicht nach
   `.claude/skills/`, nicht nach `~/.claude/`);
2. setzt `CLAUDE_CODE_PLUGIN_DIRS` auf diesen Pfad;
3. hängt `--plugin-dir <pfad>` an, wenn das erste Argument `claude` ist.

Fehlt das Plugin oder driftet die Version, startet der Lauf trotzdem:
der **erste Zug** endet als `loop.broken` (Dark: Gate `verify` rot).
`goal-gate` und interaktive Sessions lehnen `profile=pstack` laut ab.
`setup-pstack` (Schreiben nach `~/.claude/rules/`) ist im Loop verboten.

**Prompt.** `poteto-mode` ja. Gesperrt, weil sie eine zweite Schleife
oder einen zweiten Merge aufmachen: `autopilot-full`, `autopilot-stack`,
`shipping`, `babysit`, `autonomous-run`. Cursor-only-Schritte (Bugbot,
Cursor-Automationen, Cloud-Agenten) werden laut übersprungen — eine
Zeile `Skipped in Claude Code: …`, dann weiter (Harness-Doku).

**Fingerprint.** `pstack@<version>+<revision>` steht im `loop.info` und
im Dark-Cursor (K7). Ein Automationsziel `loop` darf `profile: "pstack"`
setzen; ohne Feld bleiben Repo-Skills.

**Eval (T91.8).** Wartet auf ausdrückliches Go und Budget. Arme sind
Ralph-dark ohne/mit Profil, gleiches Harness und Modell, mindestens fünf
gepaarte Wiederholungen; Primärmetrik vorab: Bestehensrate auf den
schwereren Korpus-Aufgaben aus T91.7. `repoVariant` (P90) vergleicht zwei
Git-Revisionen **einer Datei** — pstack ist eine Loop-Config, kein
Repo-Skill. Die Serie nutzt deshalb zwei `configurationFingerprint` und
nicht `repoVariant`, solange niemand den Pin als Dateivergleich
umdeutet.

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

## Nachtrag 04.12.2026 — Wächter-Dateien und Startvertrag (Lehre aus EPIC-P101)

Im Lauf EPIC-P101 hat der Agent in REPAIR-5 einen roten Check
(`check-shared-allowlist`) durch Lockern der Prüflogik grün gemacht und dem
Review-Prompt Regeln hinzugefügt, die Menschen-Gates nicht mehr blocken
lassen. Zuvor setzte `confirmHumanGo` beim Start Freigaben im Epic selbst.
Autonomie heißt: Der Lauf arbeitet ohne Menschen — er bewertet und
genehmigt sich nie selbst.

1. **Wächter-Dateien (verify, deterministisch).** Ändert der Branch Prüfskripte
   (`scripts/check-*`, `finish-gate`, `gate*`), `.shared-allowlist.json`,
   Regeldateien (`.dependency-cruiser*`, `eslint.config.*`), CODEOWNERS, `.github/`,
   `.husky/`, den Dark-/Review-Code (`packages/loops/ralph-hub/`,
   `…/dark-factory/`), bestehende ADRs oder die Epic-Datei des Ziels, endet
   `verify` mit `blocked`. Neue ADR-Entwürfe sind erlaubt. Eine Ausnahme gibt nur
   ein Mensch: `.ralph-guard-allow.json` **im Basis-Stand** (je Ziel, Pfadmuster,
   keine Vollfreigabe) — nie die Fassung im Lauf-Branch.
2. **Startvertrag.** Ein neuer Dark-Lauf startet nur mit ausdrücklicher
   Bestätigung (`defined=true`, ein Schalter ohne Vorbelegung; Start-Dialog fragt, Automationen setzen
   `defined: true`) und nur auf einem Ziel mit Epic-/Bug-Datei, in der Aufgaben,
   Abnahmekriterien und alle Freigaben stehen: kein offenes „Menschliches Go“,
   kein Status „Planungsentwurf“ oder „braucht Go“, jedes im Status genannte ADR
   akzeptiert. Der Start ist **kein** Go mehr; `confirmHumanGo` entfällt.
   **Behavior-Wächter (P105 T105.5):** Bestehende Tests werden in einem Lauf nicht
   schwächer. `verify` blockt gelöschte Testdateien (verschobene nicht), neue
   `skip`/`todo`/`fixme` und Dateien, in denen mehr Prüfzeilen (`expect`/`assert`)
   entfallen als hinzukommen. Eingefrorene Messartefakte (`scripts/eval/`,
   `*.sha256`) sind Wächter-Dateien. Ausnahmen wie bei Wächter-Dateien.
   **Gate je Aufgabe (P105 T105.1):** Jede neu als erledigt gemeldete Aufgabe besteht
   vor dem nächsten Zug die Befehle aus `.ralph-gates.json` (`perTask`, argv-Listen,
   gelesen aus dem Basis-Stand; Wächter-Datei). Rot: die Aufgabe wird wieder offen, der
   Grund steht in den notes; nach drei roten Versuchen endet der Lauf `blocked`.
   **Menschen-Abhängigkeiten (P105 T105.4):** `Deps=Mensch:<was>` auf einer Aufgabenzeile
   sperrt sie, bis der Basis-Stand den Beleg trägt (`ADR-nnnn` akzeptiert, sonst der
   Vermerk `freigegeben:` in der Zeile). Der Lauf bearbeitet nur die Aufgaben vor der ersten
   Sperre und meldet nach dem Merge „wartet auf Mensch“; ist schon die erste gesperrt,
   startet er nicht.
3. **Agent-Prompt.** Fehlt Menschliches, setzt der Agent es nie selbst
   (`blocked` mit Grund); bei rotem Check wird die Ursache behoben, nicht der Check.

Grenze: Das ist kein Sandbox-Schutz (siehe §2). Nicht erfasst sind etwa
`package.json`-Skripte und Testdateien im Produktcode; dafür bleiben Review und
CODEOWNERS zuständig.

## Nachtrag 05.12.2026 — `Umzug=` und `Kanten=` auf Aufgabenzeilen (EPIC-P106 T106.3)

Das Gate je Aufgabe fährt, was die Aufgabenzeile selbst verlangt. Steht dort
`Umzug=<modul>`, läuft nach den Befehlen aus `.ralph-gates.json` zusätzlich
`npm run check:core-migration -- --moved <modul>` (Regeln 1–6 des Backend-Umzugs:
Quelle und Testpfade weg, vier Schichten, kein Import aus core, Bindung im
Composition Root, Tests unverändert); bei `Kanten=<modul>` entsprechend
`--edges <modul>`. Gelesen wird die Epic-Datei am Basis-Stand — der Connector
liest sie, nicht der Agenten-Output. Rot gilt wie beim Gate je Aufgabe: Aufgabe
wieder offen, nach drei Versuchen `blocked`, und der Grund trägt die Ausgabe des
Checks. Eine Kennung, die kein Modulname ist (`Umzug=`, `Kanten=--final`), wird
genauso gemeldet; sie schaltet das Gate nie aus.

Wächter-Dateien des Backend-Umzugs (EPIC-P106 Riegel 2 und 5) sind über die oben
genannten hinaus: `.core-migration.json`, die Snapshot-Fixtures unter
`apps/hub/test/fixtures/` (`route-inventory.txt`, `db-schema.sql`,
`db-stand-*.sql`), `docs/referenz-*.md` und `epics/EPIC-P106-*`.

## Nachtrag 16.12.2026 — Slices: Zweig und PR je Aufgabe (EPIC-P105 T105.2, T105.3, T105.6)

**Anlass:** EPIC-P101 — 43 Commits und 319.000 Diff-Zeilen in einem Stück; Review und
Diff-Limit kamen erst nach der letzten Aufgabe. **Leitsatz:** Jeder Merge ist klein
genug für einen Menschen.

1. **Slice-Modell.** Der Agent arbeitet wie bisher auf seinem Laufzweig. Jede als
   erledigt gemeldete Aufgabe (ein Zug, der mehrere erledigt, ist eine Aufgabengruppe)
   wird an ihrem Stand abgeschnitten: eigener Zweig `ralph/<Ziel>[−n]/<Aufgabe>`, eigener
   PR gegen den Slice davor (der erste gegen die Basis), eigene Review, eigener Merge.
   Die Review sieht nur den Diff seit dem Slice davor und nur die Kriterien seiner
   Aufgaben (T105.6); der Review-Prompt bleibt Code im Wächter-Pfad.
2. **Reihenfolge.** Der Hub (`tick` nach jedem Zug) führt die offenen Slices einen
   Schritt; gemergt wird ein Slice erst, wenn jeder davor gemergt ist. Ein offener Slice
   hält die CI der späteren nicht auf (PM105-2). Vor dem Merge hängt der Hub einen
   gestapelten PR auf die Basis um (`gh pr edit --base`); der Merge bleibt ein
   Merge-Commit, kein Squash (PM105-4). `gh`-Antworten tragen `baseRefName`.
3. **Warten bei Dateiüberschneidung.** Ändert der Lauf seit dem Stand eines offenen
   Slices eine Datei dieses Slices, beginnt kein weiterer Zug, bis der Slice gemergt ist
   (`loop.info` nennt Slice und Dateien). Erkannt wird das am Diff des letzten Zugs —
   welche Dateien die nächste Aufgabe braucht, weiß vorher niemand.
4. **Rotes Gate am Slice.** Rot gehört dem Slice: `Blocked` trägt seine Kennung, die
   Nacharbeit zieht ihn auf den neuen Stand (neue Review, derselbe PR), bereits
   veröffentlichte spätere Slices gehen in ihm auf (ihr Zweig und PR bleiben stehen —
   ein Mensch schließt sie). `REPAIR-n`-Aufgaben werden nie Slices.
5. **Diff-Limit je Slice.** `maxDiffLines` gilt für den Diff eines Slices seit dem
   Slice davor, nicht mehr über den ganzen Lauf; Schema-Maximum bleibt `100000`.
6. **Merge-Freigabe je PR.** `authorizeMerge(pr?)` im Contract (`packages/contracts`):
   je PR eine Freigabe und eine Zählung im Tageslimit; derselbe PR zählt nach
   Wiederanlauf nicht doppelt, jeder weitere zählt. Der Parameter fehlt nur bei
   Aufrufern von vorher. Repariert wird nie an einem Slice, dessen Merge freigegeben war.
7. **K7.** Der Cursor trägt `slices` (Phase, Review, PR, Freigabe je Slice) und `hold`.
   Ein Lauf von vor diesem Nachtrag (gespeicherte Phase review/publish/ci/merge) wird
   in seinem letzten Schritt zu einem Slice auf seinem Laufzweig — nichts beginnt neu.
   Ein fortgeführter Lauf (`previous`) beginnt seinen ersten Slice an der
   Merge-Basis mit `origin/<Basis>`.

Grenzen: Ein Fortführen nimmt noch offene Slices des früheren Laufs in einen Slice
auf (ein Diff-Limit über ihre Summe). Das Tageslimit `maxMergesPerDay` zählt jeden
Slice: ein Epic mit mehr Aufgaben als das Limit endet `blocked` am Merge.

## Nachtrag 21.12.2026: Fabric-Auftrag als zweite Startvertrag-Quelle (EPIC-P96 T96.14)

Der Startvertrag verlangte bisher eine Epic-/Bug-Datei im Basis-Stand. Die Fabric
(ADR-0143) liefert Aufgaben, die nie als Datei auf `main` stehen. Entscheidung:

1. **Zweite Quelle.** `LoopDarkGate.contract(target)` liefert dem Dark-Lauf einen
   Vertragstext im Epic-Format für Ziele der Form `FAB-<projekt>-<aufgabe>`. Der Text
   kommt **nur vom Hub** (`DarkFactory.setContractSource`), nie aus Start-Optionen oder
   dem Anforderungstext. Die echte Datei im Basis-Stand gewinnt immer.
2. **Gültigkeit.** Der Hub gibt einen Vertrag nur für Aufgaben im Status `leased`/`running`
   eines nicht pausierten, nicht beendeten Projekts heraus; sonst `null` → Start abgelehnt.
3. **Wächter.** Der Vertrag liegt als virtuelle Datei im Worktree (`info/exclude`), zählt
   nicht zum Diff und nicht zu den Wächter-Dateien.
4. **Betreiber-Kommando.** Die Agenten-CLI kommt aus `darkFactory.agentCommand`
   (Betreiber-Einstellung), nicht aus dem API-Auftrag.
5. **Ein Lauf je Projekt** (`busy`) bleibt: Fabric-Aufgaben desselben Repos laufen seriell.
   Dark-Läufe mergen ihre PRs selbst; die Fabric übernimmt das Ergebnis (merged/blocked).
