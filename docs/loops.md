# Loops / Dark Factory (EPIC-P19, ADR-0038)

**Art:** how-to

Beim Start einer Session lässt sich ein **Loop** wählen (Zeile „Loop“ im Start-Formular, PWA).
Ein Loop ist ein eigenständiges System, das seine Agenten selbst ausführt; der Hub zeigt, beantwortet Fragen und steuert.

## So hängt es zusammen

```text
Start-Formular ──POST /api/sessions {loop}──▶ Hub ──▶ Session mit Adapter "loop:<id>"
                                               │         (loopAsAdapter, Snapshot für K7)
                                               ▼
                                     LoopConnector (packages/loops/<name>)
                                               ▼
                                  Loop-System (MQTT-Broker bzw. Dateien/CLI)
```

- Der **Connector** sieht nur `@ancientvoid/contracts` (`check:arch`-Regel `loops-only-contracts`).
- Die Session trägt den internen Adapter `loop:<id>`; EventStore, Recovery, Freigaben, Push und PWA laufen unverändert.
  Die Adapter-Liste (`/api/adapters`) führt diese Shims nicht; sie stehen in `GET /api/loops`.
- Die Auswahl des Start-Formulars steht als `args.loop` im Event `session.created`.
- **Ohne Worktree:** ein Loop arbeitet im Projekt des Loop-Systems selbst.
- **Steuern über den normalen Weg:** Pause/Fortsetzen = `park`/`resume`, Betriebsart = „Modus“ (`configure`), „nächste Aufgabe“ = Prompt.
- **Wiederanlauf (K7):** je Session liegt `data/loops/<sessionId>.json` (Startvorgabe + Leseposition). Nach einem Hub-Neustart
  liest der Connector ab dort weiter — nichts doppelt, nichts fehlt. Wartet ein Lauf zwischen zwei Zügen (Status
  `idle`), meldet der Connector das über `resumesAfterRestart`; der Hub stoppt ihn dann auch ohne tmux nicht (ADR-0133).
- **Ereignisse:** `system`-Events mit `payload.kind` = `loop.info | loop.state | loop.progress | loop.gate | loop.stats | loop.report |
  loop.broken | loop.recovered | loop.hold | loop.command | loop.notify | loop.repair | loop.trail`. Inhalte, die der Loop als Agenten-Output liefert, erscheinen als normale Chat-Events.
- **Fragen** des Loops kommen als Freigaben (`AskUserQuestion` bzw. Tool-Freigabe) in die vorhandene Ansicht; Antwort nur einmalig
  `allow`/`deny` bzw. Auswahl, nie „immer erlauben“.

## Einrichten (`hub.config.json`)

```json
"loops": [
  { "id": "aspark-factory", "module": "@ancientvoid/loop-aspark-factory", "config": {
      "url": "mqtt://127.0.0.1:1883", "username": "leitstand",
      "passwordEnvFile": "~/.aspark-factory/factory.env", "passwordKey": "MQTT_LEITSTAND_PASSWORD",
      "factoryctl": "/pfad/zu/aSPARK-Factory/factoryctl", "factoryHome": "~/.aspark-factory" } },
  { "id": "securesight-factory", "module": "@ancientvoid/loop-securesight-factory", "config": {} }
]
```

Schlüssel nur als Datei (`passwordFile`, oder bei aSPARK ein Schlüssel in `factory.env`), nie als Wert in der Konfiguration. Ein Loop, der nicht lädt, bleibt in der Auswahl
sichtbar, gesperrt, mit dem Grund. Ohne Eintrag steht er als „nicht eingerichtet“ da.

## API

- `GET /api/loops` — Liste mit `available`, `reason` und den Fähigkeiten des Connectors (Betriebsarten, riskante Betriebsarten,
  Orchestratoren, Steuerbefehle, Optionen). Keine Secrets.
- `POST /api/sessions` mit `loop: { id, mode?, orchestrator?, options? }` statt `adapter` — nur für Menschen (Policy `loops.start`);
  ein Agenten-Token bekommt 403, ein nicht angebundener oder unbekannter Loop 422, eine Auswahl außerhalb der Fähigkeiten 422.

## Einen Connector schreiben

`createLoopConnector(config?) => LoopConnector` exportieren (`packages/contracts/src/loops/connector.ts`) und
`runLoopContractTests(createLoopConnector, …)` aus `@ancientvoid/adapter-testkit` grün bekommen. Der Fake-Loop
(`@ancientvoid/adapter-testkit/fake-loop`) ist die Vorlage und läuft in den E2E-Specs.


## Ralph im Hub (`@ancientvoid/loop-ralph-hub`, ADR-0110)

Der hub-getriebene Ralph-Loop treibt **jede promptbare Agenten-CLI** — Adapter
und LLM wählst du über den Befehl, der Hub liefert nur die Schleife:

```json
{ "id": "ralph-hub", "module": "@ancientvoid/loop-ralph-hub", "config": {
    "turnTimeoutMs": 3600000, "maxTurns": 40 } }
```

Start-Optionen: `target` (aus der Liste der Projekt-Dokumente gewählt, unten), `agent` und `model`
(aus dem Katalog, unten), `command`
(Agenten-Befehl mit `{prompt}`-Platzhalter, sonst hängt der Hinten, z. B.
`claude -p {prompt}` oder `codex exec {prompt}`), `maxTurns` und für `dark`
`existing`. Ablauf: Der
Connector sät `<workdir>/.ralph/<target>-state.json` aus der Epic-Datei,
spawn`t pro Turn einen Agenten mit dem Ralph-Protokoll-Prompt, meldet
Fortschritt/Gates als `loop.*`-Events (Ausgabe gekürzt + Blob, K5) und stoppt
bei `wartend` — Abnahme bleibt deins (Betriebsart `goal-gate`). Pause stoppt
neue Turns.

**Agent und Modell statt Freitext (ADR-0140):** Jeder Adapter, der die Standardform eines
Zugs ohne Menschen erklärt (`capabilities.headless`), steht im Start-Formular als **Agent** zur
Wahl — in der Reihenfolge der Registry, der erste vorgewählt: cursor-agent, claude, opencode,
codex. Das **Modell** ist der Katalog des Harness, der Registrierungs-Default ist vorbefüllt.
Der Hub setzt beides in `command` um (eine Stelle, auch für `hubctl` und Automationen): die
Standardform des Harness mit dem Prompt als Argument. Sie enthält dessen Unattended-Schalter,
denn ein Loop kann niemanden fragen — der Agent committet und ändert ohne Rückfrage, Push, PR
und Merge macht nur der Loop. Ein direkt angegebener `command` gewinnt (Auswahl **„Eigener
Befehl“**); ohne solchen Adapter bleibt der Befehl Pflicht wie bisher. Der entstandene Befehl
liegt im Snapshot (K7). Ein neuer Harness ist Loop-Agent, sobald sein Adapter `headless`
erklärt — mit Beleg am installierten CLI (ADR-0140 nennt die vier belegten Formen und Versionen).

**Ziel aus den Dokumenten statt getippt (ADR-0142):** Unter dem Zielfeld steht „Aus den
Dokumenten des Projekts wählen": Was das Projekt an Zielen trägt, mit Suche und Art-Filter —
Epics (`EPIC-P96`) mit ihren Aufgaben (`T96.1`), Bugs (`BUG-0334`), ADRs (`ADR-0141`), die PRD.
Ein Antippen setzt die Kennung ins Feld; ein neuer Kurzname bleibt getippt. Eine **Aufgabe** ist
ohne eigenen Auftragstext ein Lauf: Der Connector nimmt die Aufgabenzeile aus ihrem Epic samt der
Abnahmekriterien, die sie nennt. Ein **ADR** als Ziel heißt „ADR umsetzen" (Text gekürzt, der
Agent liest die Datei). Die Liste kommt aus dem gewählten Checkout
(`GET /api/loops/<id>/targets?project=…`), der Lauf arbeitet von `origin/<Basis>`.

**Genau ein Ralph-Loop (BUG-0259):** Registriere `ralph-hub` **oder** den
Hermes-Beobachter `ralph`, nie beide — zwei Frontends für dasselbe
State-Protokoll verwässern die eine Wahrheit über den Lauf. Der Beobachter
bleibt als Paket vorhanden; neue Setups registrieren `ralph-hub` (freie
Adapter-/LLM-Wahl über `command`).

**Agent-Review (ADR-0113, BUG-0259):** Erreicht der Arbeitslauf `wartend`,
startet der Connector automatisch genau eine Review-Session (Rolle `review`,
eigene State-Datei `<target>-review-state.json`, eigenes Turn-Budget ≤ 5) —
als **eigene, in der PWA sichtbare Session**. Die Review prüft deterministisch
(Endchecks: lint/typecheck/gezielte Tests, Diff gegen die State-Wahrheit),
beantwortet beantwortbare Fragen selbständig und schreibt ihr Fazit in die
Review-State-Datei; erst deren `wartend` meldet der Arbeitslauf grün
(`loop.review`-Events mit Fazit, blockiert = Level 2). Ohne Session-Starter
bleibt das Mensch-Gate — laut benannt. Während jedes Agenten-Turns sendet der
Connector ein `loop.heartbeat`-Event — das erste beim Start des Turns (mit
Turn-Nummer, Zug-Limit und aktueller Aufgabe), danach alle 30 s; Pause und
Fortsetzen meldet er sofort als `loop.command`. Daraus zeigt das Loop-Panel
der Session jederzeit, was der Loop tut: laufender Turn mit Uhr und aktueller
Aufgabe, Review, CI, Merge, Halt — und sagt es, wenn ein Lebenszeichen
ausbleibt (BUG-0347/0348). Nach Hub-Neustart nimmt ein
offener Lauf aus State-Datei + Session-Snapshot wieder auf und wartet auf
dieselbe Review (K7, nichts doppelt).

### Betriebsart `dark`: vom Ziel bis zum Merge (ADR-0129)

`dark` ist riskant (Bestätigung im Start-Formular, nur Menschen am eigenen
Gerät) und läuft ohne Menschen. Jeder Start geht durch die Bremsen des Hubs
([Konfiguration `darkFactory`](configuration.md#dark-factory-darkfactory)):
Not-Aus (Vorgabe: aus), Tageslimits, ein offener Lauf je Ziel und Projekt,
Diff-Grenze. Ohne diese Bremsen lehnt der Connector `dark` ab.

**Dark Fabric (ADR-0143 / EPIC-P96):** Multi-Factory-Projekte teilen denselben
Execution Core; `hubctl fabric` zeigt DAG/Budget/Evidence. Spur F emittiert
unter `.factory/evidence/fabric/` ([factory-schnittstelle.md](factory-schnittstelle.md));
Shadow (`shadowed`) merged nie.

#### Anforderung rein, geprüftes Ergebnis raus (ADR-0133)

1. **Auftrag** ist der Text beim Start (Prompt-Feld) samt der Bug-Datei des
   Ziels; ein Epic zählt über seine Tasks. Ziel darf `EPIC-…`, `BUG-…` oder ein neuer
   Kurzname sein. Ohne Auftrag beginnt nichts.
2. **Abnahmekriterien** sind die Epic-Tasks; ohne Epic plant der Agent sie im
   ersten Zug. Mit Auftragstext kommt `REQ` dazu. Sie werden festgehalten.
3. **Review** urteilt je Kriterium; gemergt wird nur, wenn jedes `ok` ist.

| Gate | Grün heißt | Rot endet als `blocked` bei |
|---|---|---|
| `verify` | State `wartend`, alle Aufgaben erledigt, Kriterien festgehalten, Commits auf `ralph/<target>`, sauberer Worktree des Laufs | kein Auftrag oder Plan, Diff über dem Limit, Binärdatei, Änderung unter `.github/`, fremder Branch gleichen Namens |
| `review` | Review-Rolle meldet `wartend` und jedes Kriterium `ok` in einer frischen State-Datei, Stand unverändert | `blocked`/`stopped`, Kriterium offen, Zeitlimit, Turn-Limit ohne Urteil, Stand geändert |
| `ci` | jeder Pflicht-Check erfolgreich, kein anderer Check rot oder offen | roter, fehlender oder übersprungener Pflicht-Check, Zeitlimit, unbekanntes `gh`-Format |
| `merge` | `gh pr merge --auto --merge --match-head-commit <sha>`, PR gemergt | Ablehnung, Zeitlimit, Merge oder Auto-Merge außerhalb des Connectors |

- Push, PR und Merge macht **nur der Connector**. Agenten-Züge bekommen ein
  gesperrtes `gh`; ein Merge-Versuch beendet den Lauf. Das ist keine Sandbox
  (ADR-0129 §2): Branch-Protection auf dem Ziel-Repo bleibt Pflicht.
- Voraussetzungen im Projekt: POSIX-Host, `gh` angemeldet, Remote `origin`.
  Der Lauf zieht selbst (`fetch`) und arbeitet in seinem **eigenen Worktree**
  von `origin/<Basis>` ([ADR-0141](adr/0141-dark-lauf-eigener-worktree.md)):
  Dein Checkout bleibt, wie er ist — kein sauberer Arbeitsbaum nötig, kein
  Zweigwechsel; auch der Checkout, von dem der Hub läuft, taugt als Projekt.
  Wo die Worktrees liegen: Connector-Option `worktreeDir`, sonst
  `<stateDir>/dark/worktrees` bzw. `../.<Projekt>-ralph/dark/worktrees`, wenn
  das State-Verzeichnis im Projekt liegt. Nach dem Merge räumt der Lauf seinen
  Worktree weg; nach einem roten Gate bleibt er für „Weiter“ und zur Ansicht
  (`git worktree list`). Ein frischer Worktree hat keine installierten
  Abhängigkeiten — der Agent installiert sie bei Bedarf selbst. `.ralph/`
  trägt er in `.git/info/exclude` ein.
- Der Agent läuft ohne Menschen: Der Befehl muss ohne Rückfragen arbeiten und
  committen dürfen (die Rechte stellt die Agenten-CLI ein).
- Ist Entire verbunden, verknüpft der Hub den Branch nach dem PR als Trail
  `Ralph dark: <Ziel>` (`loop.trail`, [Entire](entire.md#dark-läufe-als-trail)).
  Sonst wird laut übersprungen; ein Trail entscheidet nie über den Lauf.
- Nach einem Hub-Neustart (K7) geht es in der gespeicherten Phase weiter, mit
  und ohne tmux; ein vorhandener PR wird übernommen, kein zweiter angelegt.
  Stürzt die Schleife selbst ab, startet ihr Wächter sie bis zu dreimal neu.
- „Stop“ beendet den Lauf als `blocked`. Ein bereits aktivierter Auto-Merge
  lässt sich dann womöglich nicht mehr abschalten — das steht als
  `loop.broken` im Verlauf.
- Connector-Config: `ciPollMs` (Vorgabe 20000), `ghCommand` (Vorgabe `gh`),
  `worktreeDir` (wo Dark-Läufe ihre Worktrees anlegen, ADR-0141; Vorgabe beim
  State-Verzeichnis bzw. neben dem Projekt), `pstackDir` (Claude-Code-Harness-
  Baum der gepinnten pstack-Revision, ADR-0129 §7; ohne Pfad endet Profil
  `pstack` laut als `loop.broken`).

#### Profil `pstack` (ADR-0129 §7)

Optional, nicht die Vorgabe. Pin `0.15.49`
(`4d5593ed7f5d978ab643800443aad3d8c131d289` in `cursor/plugins`). Der Connector
kopiert den Baum nach `.ralph/dark/<session>/pstack` und lädt ihn nur für den
Agenten-Aufruf (`--plugin-dir` / `CLAUDE_CODE_PLUGIN_DIRS`). `.claude/skills/`
und die Nutzer-Config bleiben unberührt. `poteto-mode` ja; Playbooks
`autopilot-full`, `autopilot-stack`, `shipping`, `babysit`, `autonomous-run`
sind gesperrt. Fingerprint `pstack@<version>+<revision>` steht im `loop.info`.
Automationsziel `loop` darf `"profile": "pstack"` setzen. Eval-Serie ohne/mit
Profil: T91.8, nur mit Go und Budget.

#### Rotes Gate: reparieren, fortsetzen, übergeben (ADR-0133)

- Der Lauf **repariert selbst** (`loop.repair`), bis zu
  `darkFactory.maxRepairAttempts` Mal: roter Test, offene Aufgabe, nicht
  erfülltes Kriterium oder rote CI gehen als neuer Arbeitszug an den Agenten
  (CI-Protokoll inklusive); eine Review ohne Urteil wird neu gestartet. Weist
  der pre-push-Hook den Stand ab, bekommt der Agent dessen Ausgabe.
- Rote CI-Jobs werden je Push zuerst **einmal neu angestoßen** — ein Wackler
  kostet keinen Reparaturversuch.
- Ist die **Basis weitergelaufen** und passt der Branch nicht mehr
  konfliktfrei hinein, holt der Agent sie per `git merge origin/<Basis>` in den
  Branch (Merge-Commit, nie Rebase oder Force-Push). Erkannt vor der Review am
  Merge-Probelauf, danach am PR (`mergeable: CONFLICTING`); nach der
  Merge-Freigabe gibt es keinen Merge im Konflikt.
- Nie repariert: Not-Aus, Merge-Versuch oder Merge am Connector vorbei,
  umgeschriebener Branch, CI-Zeitlimit, „Stop“, alles nach der Merge-Freigabe.
- Danach ist der Lauf **angehalten** (`loop.hold`), Branch und PR bleiben:
  - **Weiter** (Session → Loop) nimmt ihn auf seinem Branch wieder auf. Er
    geht erneut durch alle Bremsen und zählt ins Tageslimit.
  - **Übergeben** reicht Auftrag, Branch, PR und Halt an eine andere Session
    und beendet den Dark-Lauf.
  - **Neu starten** am selben Ziel: „früherer Lauf am Ziel“ auf
    `weiterführen` (Vorgabe) oder `neu beginnen` (`ralph/<Ziel>-2`).

#### Dark in Slices: wann, was vorab stehen muss (EPIC-P105, ADR-0129 Nachträge 04./16.12.2026)

**Wann Dark:** Das Ziel ist ein Epic (oder eine Bug-Akte) mit abgegrenzten Aufgaben,
Abnahmekriterien und ohne offene Menschen-Entscheidung. Alles andere (Entwurf, offenes
„Menschliches Go“, ADR im Status Vorschlag) startet nicht.

**Was vorab stehen muss (Mensch, im Basis-Stand, nie im Lauf-Branch):**

- `.ralph-gates.json` mit `perTask` (voller Unit-Lauf, Lint, Typecheck, `check:*`); ist die Basis schon rot, meldet der Start das.
- Je Aufgabe, die auf eine Menschen-Freigabe wartet: `Deps=Mensch:<was>` in der Aufgabenzeile.
  Beleg ist ein akzeptiertes `ADR-nnnn` oder der Vermerk `freigegeben:` in der Zeile.
- Ausnahmen für Wächter-Dateien oder einen bewusst geänderten Test: `.ralph-guard-allow.json` (je Ziel, Pfadmuster).
- Start-Bestätigung (`defined=true`); der Start ist kein Go.

**Ablauf:** Der Lauf arbeitet eine Aufgabe nach der anderen. Je erledigter Aufgabe:
Gate je Aufgabe (rot ⇒ Aufgabe wieder offen, nach drei Versuchen `blocked`), Branch
`<Laufzweig>/<Aufgabe>`, PR gegen den Slice davor (der erste gegen die Basis), eigene
Review mit Diff und Kriterien nur dieser Aufgabe. Der Hub merged die Slices in Reihenfolge
nach grüner Review und CI (Merge-Commit, kein Squash über Slices). Ändert die nächste
Aufgabe Dateien eines noch offenen Slices, wartet der Lauf bis zu dessen Merge.
Das Diff-Limit (`maxDiffLines`, Vorgabe 20.000) gilt je Slice, nicht je Lauf.

**Endzustände:** `blocked` (Gate/Wächter/Limit, mit Grund), „wartet auf Mensch“ (erste
gesperrte Aufgabe, nach dem Merge der freien Slices; kein Fehler), angehalten (`loop.hold`, s. o.).

**Menschliche Schritte:** Gesperrte Aufgabe freigeben (ADR akzeptieren oder `freigegeben:` setzen)
und den Lauf mit „Weiter“ fortsetzen; Slices eines `blocked`-Laufs, die stehen bleiben, schließen;
Testfreigaben und Wächter-Ausnahmen eintragen.

#### Start per Automation

Eine Automation mit Ziel `loop` startet `ralph-hub` in `dark` ohne Menschen.
Der Hub handelt dabei als interner Akteur `automation`; er darf nur diese eine
Aktion und nur in Projekten aus `darkFactory.projects` (zusätzlich gilt
`projectRoots`). Anlegen und ändern kann solche Automationen nur ein Mensch an
diesem Hub, derzeit über `hubctl` mit einer JSON-Definition; die PWA zeigt sie
an, bearbeitet sie aber nicht.

```json
{
  "name": "Bugs nachts beheben",
  "schedule": { "kind": "event", "event": "bug_created" },
  "target": {
    "kind": "loop", "loop": "ralph-hub", "mode": "dark",
    "project": "/srv/checkouts/mein-repo",
    "command": "claude -p {prompt}",
    "profile": "pstack"
  }
}
```

Bei Zeitplänen (`once`, `daily`, `cron` …) steht das Ziel fest
(`"target": "BUG-0170"`, optional `maxTurns`). Beim Auslöser `event` kommt das
Ziel aus dem Ereignis; `target` entfällt, und „Jetzt ausführen“ gibt es nicht.

| Auslöser | feuert, wenn | Ziel |
|---|---|---|
| `bug_created` | auf `origin/<baseBranch>` eine neue Datei `bugs/bug-NNNN-*.md` mit `status: open` liegt | `BUG-NNNN` |
| `verify_red_main` | ein Pflicht-Check auf dem Basis-Branch rot abgeschlossen ist | `CI-<sha7>` |

- Der Hub fragt alle `triggerPollSeconds` selbst nach, nur lesend (`git fetch`,
  `git ls-tree`, `git show`, `gh api`), und nur in Projekten der Allowlist.
- Der erste Blick ist die Ausgangslage: Altbestand löst nichts aus. Jedes
  Ereignis feuert höchstens einmal; läuft im Projekt schon ein Dark-Lauf,
  wartet es.
- Eine abgelehnte Zulassung steht in der Laufhistorie der Automation
  (`dark_off`, `dark_limit`, `dark_duplicate`) und im Dark-Journal.
- `GET /api/dark-factory` zeigt Schalter, Limits, heutigen Verbrauch, Läufe,
  Ablehnungen und den letzten Fehler je Auslöser.
- Die Allowlist gilt beim Start. Laufende Läufe hält nur der Not-Aus an.

## aSPARK-Factory (`@ancientvoid/loop-aspark-factory`)

Der Hub ist ein Leitstand-Client einer Linie (AsyncAPI 0.9.0, alle Nachrichten `v:1`). Pro Session ein MQTT-Client

| Topic | im Hub |
|---|---|
| `agent/<line>/info` | `loop.info` (Betriebsart, Aktivität); `status:offline` (Last Will) = `loop.broken`, Status `down` |
| `…/<session>/state`, `…/progress` | `loop.state`, `loop.progress` (Aufgaben, Phase, Gate policy/review/ci/merge) |
| `agent/<line>/stats`, `…/report` | `loop.stats`, `loop.report` (Bericht über 2 KB als Blob) |
| `…/<session>/ask` | Rückfrage auf dem Handy; Antwort nach `…/answer` (`allow`/`deny`, bei Fragen Indizes + Notizen) |
| `agent/<line>/command` | `pause`, `resume`, `set-mode`, `work` (nur Issue-Nummer); geprüft gegen `commands[]` der Linie |

**Neues Repo anbinden.** Mit `factoryctl` in der Config zeigt die Startauswahl „Linie“ die vorhandenen Linien (`~/.aspark-factory/lines`)
und „Neues Repo anbinden …“. Dort Repo (`owner/name`, GitLab `group/…/name`), Name der Linie (leer = Repo-Name), Art, Betriebsart
(ohne dark) und optional den GitLab-Server angeben und das Repo-Token eintragen. Beim Starten ruft der Hub `factoryctl new …`
(Token über stdin, nie gespeichert oder geloggt) und startet dann die Session auf der neuen Linie; die Linie meldet sich wenige Sekunden später. Einmalig vorher
im Terminal: `./factoryctl setup` (Claude-Token, Broker); fehlt es, nennt der Hub den Befehl. Dasselbe geht ohne Session über
`POST /api/loops/aspark-factory/onboard`.

Grenzen: kein `allow-always` (v1 der Factory); „Nein“ auf eine Frage kennt das Protokoll nicht, die Linie handelt dann
nach ihrem `timeoutAction`. Das Passwort steht nie in der Config, nur `passwordFile`. Tests: echter `mosquitto`
auf Zufallsport (`packages/loops/aspark-factory/test/aspark.test.ts`), übersprungen, wenn er fehlt.

## securesight-Factory (`@ancientvoid/loop-securesight-factory`)

Ein Projekt = ein Loop (Projektwurzel = die gewählte Projektauswahl, sie braucht `scripts/betrieb.py`). Der Hub ruft den Supervisor alle
`pollMs` (Standard 15 s, höchstens 30 s) und liest Dateien live (fs.watch, sonst alle 2 s) und **schreibt nichts**; der Supervisor darf nur lesen und eskalieren, `notify-ack` und Fortsetzen
macht die Person im Projekt.

| Quelle | im Hub |
|---|---|
| `betrieb.py supervisor-status --json` | `loop.info` (Betriebsart, Iteration, Watchdog), Prüfungen als Gate `gates`; Exit 3 = `loop.hold` (Status degraded), Exit 4 = Watchdog ausgefallen, 5/Schemafehler = `loop.broken` |
| `.harness/notify/*.json` | `loop.notify` (Stufe, Grund, Lauf) einmal je Datei |
| `.harness/transcript/*.ndjson` | `loop.transcript`, ab Start des Loops (keine Vorgeschichte), Schema 1 und 2, Cursor je Datei |
| `.factory/progress.json` (früher `.harnez/`) | `loop.progress` (Story, Aufgabe, Phase) |
| `~/.hermes/ralph/<epic>-state.json` | nur bei Orchestrator `hermes` (+ Option `epic`): `loop.progress` mit `source: hermes` |

Konfiguration: `python`, `pollMs`, `hermesDir`. Jede Quelle fällt einzeln aus: ihr Fehler wird `loop.broken`, die anderen laufen weiter.

## Oberfläche

Eine Loop-Session zeigt im Kopf das Abzeichen „Loop · Name · Betriebsart“ (rot bei Störung, gelb bei Halt oder Pause) und
darunter das Panel: Fortschritt, Gate, Halt (`loop.hold`), Störungen (`loop.broken`, bis `loop.recovered`), Eskalationen,
Statistik und Tagesbericht. Alles wird aus den `loop.*`-Ereignissen der Session gefaltet (`deriveLoopView`); was der Loop
nicht gemeldet hat, bleibt leer. Pause/Weiter und der Wechsel der Betriebsart gehen als Steuerbefehl an den Connector, eine
Betriebsart mit Außenwirkung wird vorher bestätigt. Fragen des Loops erscheinen in der Freigaben-Ansicht.

`loop.hold`, `loop.broken` und `loop.notify` lösen zusätzlich eine Benachrichtigung aus (Glocke und Push).

## securesight-factory im Projektmodus und Steuerung (EPIC-P26, ADR-0043)

- **Zwei Sessions, ein Lauf:** „Lauf starten“ (`POST /api/factory/start`) legt einen **Treiber** (Claude/maki, erster
  Prompt `/factory <Auftrag>`) und den **Beobachter** (Loop `securesight-factory`, Modus `project`) an. Die Verknüpfung steht
  als `factory.linkage` auf beiden Sessions (JSONL, K7). Der Beobachter liest nur (`factory progress show`,
  `.factory/lauf-status.json`, Fehlerbelege, Intake) und schreibt nichts ins Projekt.
- **Anzeige:** Das Loop-Panel der Beobachter-Session zeigt Verknüpfung (Treiber läuft/beendet), Intake-Zustand
  (ausführungsbereit oder nicht), Lauf, Fortschritt, Fehlerbelege und Störungen — alles aus `loop.*`-Ereignissen bzw. dem
  gelesenen Treiber-Status. Endet nur der Treiber, steht dort „Treiber beendet“, nie „fertig“.
- **Steuerung** (`POST /api/factory/:id/command`, Policy `factory.control`, nur Menschen): feste Allowlist
  `end_run` (beendet beide Sessions), `resume` (`/factory` an den Treiber), `set_mode` (`factory init --reconfigure`; Betriebsart `a`
  merged automatisch und verlangt eine Bestätigung). Alles andere, auch `notify_ack` im Projektmodus, wird mit Grund abgelehnt.
  Jeder Befehl — auch ein abgelehnter — erzeugt ein `factory.command`-Ereignis auf beiden Sessions.
- **Einrichtung:** Das Formular „Factory-Projekt anlegen“ ruft `factory init`; ein Fehler zeigt den Grund der Factory,
  „nicht bereit“ zeigt die Checkliste und startet **keinen** Lauf. Der Hub setzt weder Trust noch Berechtigungen.
- **Namen:** „harnez“ steht nur noch im dokumentierten `.harnez/`-Lesefallback; `npm run check:names` (im Gate) prüft das.
- **Abnahme:** E2E `e2e/specs/factory-lauf.spec.ts` und Messlauf `docs/messlauf/2026-11-09-p26-factory.md` laufen gegen eine
  Attrappe der `factory`-CLI. Die manuelle Abnahme mit der echten Factory (AC-P26-10) bleibt `not_run`.
