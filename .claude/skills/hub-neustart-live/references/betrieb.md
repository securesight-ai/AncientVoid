# Hub ausliefern: Ablauf, Leerlauf-Test, Test-Hub, Fallstricke

Details zum Skill [`hub-neustart-live`](../SKILL.md).

## Ablauf (in dieser Reihenfolge)

```bash
cd <Checkout, aus dem der Hub läuft>
git checkout main && git pull --ff-only      # NICHT aus einem alten Zweig neu starten
npm -w @ancientvoid/pwa run build            # PWA muss zum Zweig passen (pwaSha!)
grep -oE "assets/index-[A-Za-z0-9_-]+\.js" apps/pwa/dist/index.html   # Merker für die Auslieferung
systemctl --user restart ancientvoid-hub.service
sleep 3
curl -s -o /dev/null -w "health=%{http_code}\n" http://127.0.0.1:7373/api/health
curl -s http://127.0.0.1:7373/api/health | python3 -c "import json,sys; d=json.load(sys.stdin)['deployment']; print(d['runtimeSha'][:8], d['checkoutSha'][:8], d['pwaSha'][:8], d['runtimeDirty'])"
```

Zwei Fakten, die 23.11.2026 Zeit gespart hätten: `apps/pwa/dist` liegt auf der
Platte — das neue Bundle wirkt für neue Seitenlade **vor** jedem Neustart (im HTML
nach `assets/index-….js` grepen), der Neustart dient nur dazu, die drei Shas wieder
deckungsgleich zu machen. Und der Idle-Test unten zählt **Kindprozesse**; tmux-Worker
sind keine Kinder, also wird mitten im Zug neu gestartet. Seit pi als RPC-Prozess läuft
(PR #357) ist das beherrschbar: der Hub übernimmt den laufenden Worker nach dem
Neustart wieder (live beobachtet: ein Pane über fünf Neustarts), vorher riss es den Zug
ab. **Gilt nur für Adapter im RPC-Modus** (`adapters.pi.config.mode: "rpc"`): ein
Einzelprozess pro Zug (`pi -p`) stirbt mit dem Hub, und der Zug endet halbfertig.

Drei Shas müssen gleich sein (`runtimeSha == checkoutSha == pwaSha`) und
`runtimeDirty` false. Nur eine gleiche Zahl ist kein Nachweis: `checkoutSha`
allein beschreibt den Arbeitsbaum, nicht den Prozess.

## Nach jedem Merge: Prozess kann hinter main stehen

Gemessen 23.11.2026: `GET /api/inference/gate` lieferte **404**, obwohl die Route
in main existierte (`apps/hub/src/features/inference/presentation/inference.routes.ts`) — der
laufende Prozess stammte von `83d57105`, der Pforte-Merge `5e71d1e0` war **jünger**.
Die Bug-Akte beskrieb die Pforte als „live“, wirksam war sie nicht. Also:

- Nach jedem Merge an main: neu starten **und** eine Route der neuen Funktion
  abfragen (404 = der Prozess ist zu alt, nicht die Route fehlt).
- `git merge-base --is-ancestor <feature-commit> <runtimeSha>` zeigt in 2 Sekunden,
  ob der laufende Stand die Funktion überhaupt hat.

## Neustart nur, wenn kein Zug läuft

Der Hub spawnen den Adapterprozess pro Zug als Kindprozess. Ein Neustart mitten im
Zug tötet die laufende Antwort — auch die eigene Sitzung, wenn man selbst aus einer
Hub-Sitzung heraus arbeitet. Wächter-Muster (detacht, damit er den eigenen Tod überlebt):

```bash
HUB=$(systemctl --user show ancientvoid-hub.service -p MainPID --value)
leer=0
while :; do
  [ "$(pgrep -P "$HUB" | wc -l)" -eq 0 ] && leer=$((leer+1)) || leer=0
  [ "$leer" -ge 6 ] && break        # 30 s ohne Kindprozess = kein Zug
  sleep 5
done
systemctl --user restart ancientvoid-hub.service
```

Mit `setsid nohup <skript> >/dev/null 2>&1 &` starten, Protokoll mit
`health`, den drei Shas und einer Feature-Route nach `/tmp/hub-neustart-watch.log`
schreiben — sonst ist nach dem Neustart unklar, wer was warum getan hat.

**Terminal-Sitzungen sind keine Züge (01.12.2026):** Jede Sitzung des
Terminal-Tabs (ADR-0087) ist ein dauerhaftes `script`-Kind des Hubs — mit
herdr oder bash darin. Der Leer-Test oben wartet dann bis zum Abbruch,
obwohl kein Zug läuft. Nur Kinder **außer** `script` zählen
(`[ "$(ps -o comm= -p "$c")" = "script" ] || echo x`). Der Neustart beendet
diese Sitzungen (K7, flüchtig): herdrs Panes hält der herdr-Server, einmal
neu verbinden holt sie zurück — im Bericht sagen.

**cliamp ist kein Zug (21.12.2026, Folge von BUG-0429 / PR #1556):** Seit der
Hub den cliamp-Daemon selbst startet und der Daemon den Hub überlebt, sind
`cliamp --daemon` und der Ereignis-Pump `cliamp remote events …` dauerhafte
Kinder des Hubs (`comm` = `cliamp`). Der Leer-Test zählt sie nicht mit —
sonst wartet er fünf Minuten und bricht ohne Neustart ab (gemessen beim
Rollout von PR #1581, zweiter Lauf dann in 30 s):

```bash
case "$(ps -o comm= -p "$c")" in script|cliamp) ;; *) busy=1 ;; esac
```

Der Neustart beendet den Daemon nicht. Der neue Hub findet ihn über
`remote state` und hängt nur den Pump neu an — im Journal steht dann keine
`cliamp`-Zeile, `hubctl player status` meldet `running`.

## Was hier verboten ist

- `pkill node` / `killall node`: der Pi-Prozess läuft auf Node — man schießt sich selbst ab.
  Nur `systemctl --user restart ancientvoid-hub.service`, oder die PID aus
  `ss -ltnp 'sport = :7373'` gezielt beenden.
- Neustart aus einem feature-Zweig oder mit schmutzigem Arbeitsbaum: danach ist
  `runtimeDirty` true und die Auslieferung nicht belegbar. Erst PR mergen, dann main.
- PWA nicht gebaut lassen: der Hub liefert `apps/pwa/dist` aus, der Browser merkt
  sich die Bundle-Datei — ohne Neubau bleibt die alte Oberfläche trotz Neustart.

## Vier Nachträge aus dem Betrieb (02.12.2026, alle gemessen)

- **Auch ein reiner Doku-Commit verschiebt `checkoutSha`.** Danach meldet der Hub
  `checkoutDirty: false` aber `consistent: false`, weil
  `runtimeSha` (alter Stand) ungleich `checkoutSha` (neuer Stand) ist. Direkte Pushes auf
  `main` blockiert die Repo-Regel (`! [remote rejected] main -> main (push declined due to
  repository rule violations)`) — der Docs-Commit hängt deshalb an den Fach-PR dran, und
  `main` bleibt auf `origin/main`; nach Merge + Neustart sind die drei Shas wieder gleich.
- **Dokumentations-Commit an einen offenen PR-Zweig hängen, ohne den Live-Checkout zu
  verlassen:** `git worktree add /tmp/av-docs <zweig>`, dort `git cherry-pick <commit>`, dann
  pushen, `git worktree remove`. Im Worktree fehlt `node_modules`, der Pre-Push-Hook scheitert
  dann an `eslint: command not found`: dort zuerst `npm ci`, nie `--no-verify`.
  `git push origin <sha>:refs/heads/<zweig>` allein geht **nicht**
  (non-fast-forward, weil der Commit nicht auf der Zweigspitze sitzt).
- **Kratz-Hub: der Port liegt in `server.port`, nicht oben.** Eine Konfiguration mit
  `"port": 7399` ganz oben ignoriert der Hub und landet mit `listen EADDRINUSE 127.0.0.1:7373`
  am Live-Hub. Richtig: komplette `hub.config.json` kopieren und `server.port`, `server.host`,
  `dataDir` setzen (`pwaDir` relativ zum Repo lassen).
- **agent-browser hat hier keinen `viewport`-Befehl** ("Unknown command: viewport") — Viewport
  ist voreingestellt; Größe aus `imageObservations.geometry` ablesen statt einstellen.

## Kratz-Hub für Nachweise (parallel zum Live-Hub)

Adapter- und Protokolländerungen an der echten Sitzungssitzung beweisen, ohne eine
laufende Sitzung anzufassen: zweiter Hub auf eigener Config, eigener Port, eigene DB.

```bash
# /tmp/av-kratze/config.json — hub.config.json kopieren und nur diese Felder ändern:
#   dataDir "/tmp/av-kratze/data"   und   server.port 7399, server.host "127.0.0.1",
#   "workerRunner": "tmux"        — "process" überlebt keinen Hub-Neustart, "child" ist ungültig (Hub startet nicht)
#   "adapters": [ { "id": "pi", "module": "@ancientvoid/adapter-pi",
#                   "config": { "mode": "rpc" } } ]
ANCIENTVOID_CONFIG=/tmp/av-kratze/config.json setsid nohup node apps/hub/src/main.ts >/tmp/av-kratze/hub.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7399/api/health
npm run --silent hubctl -- token issue kratz --db /tmp/av-kratze/data/hub.db
```

- **`--db` ist Pflicht:** ohne den Schalter schreibt `hubctl token issue/revoke/list`
  in die **Live-DB** `data/hub.db`. 2026-11-23 sind dabei drei Scratch-Tokens am
  Live-Hub gelandet (`scratch-rpc`, `scratch-live`, `scratch-ui`) — widerrufen.
- Neustart-Übergabe testen: `kill` auf die Hub-PID (Port suchen, nie `pkill node`),
  Hub neu starten, dann `GET /api/sessions/:id` → `persistentWorker: true`, und mitten
  im nächsten Zug lenken. tmux-Worker überleben den Hub-Kill (`tmux ls`).
- pi putzt seine Prozesszeile: `pgrep -f 'pi --mode rpc'` findet nichts. Nachweis über
  Verhalten (ereignis `pi.worker_end` ausbleiben, Gedächtnis über Züge) oder
  `tmux ls`, nicht über `ps`.
- RPC-Rahmen sind **LF-only**: ein Test-Fake, der sein Ereignis ohne `\n` einspeist,
  lässt im Adapter zwei Datensätze zu einer ungültigen Zeile verschmelzen — der
  Rahmen wird verworfen und ein Befehl hängt bis zum Timeout.

## Drei Nachträge aus dem Betrieb (26.–30.11.2026, alle gemessen)

- **Der Browser hält die alte `index.html` fest, obwohl der Hub `max-age=0` + ETag schickt.**
  `open <url>` kann dann das vorherige Bundle rendern — ein Feature wirkt „kaputt“, ist aber
  nur veraltet. Beweisen statt raten: im Bundle auf der Platte greifen
  (`grep -oE "assets/index-….js" apps/pwa/dist/index.html`), im Hub-HTML vergleichen
  (`curl -s http://127.0.0.1:7373/ | grep -oE "assets/index-[A-Za-z0-9_-]+\.(js|css)"`), und im
  Laufenden die Seite selbst fragen: `document.querySelectorAll("script[src]")`. Cache-Bust mit
  Query: `open "http://127.0.0.1:7373/?ver=<bundlehash>#/…"`. So wurde am 30.11. ein
  vermeintlich kaputter Prompt-Verlauf als reiner Cache-Effekt entlarvt (Seite lief
  `index-cYWaaxp9.js`, Platte/main schon `index-CKNyMRI1.js`).
- **Verifikation aus einem noch offenen Zweig ist erlaubt, aber kein Auslieferungsnachweis:**
  `apps/pwa/dist` wird vom Hub direkt von der Platte bedient — ein Bau aus dem Feature-Zweig ist
  sofort sichtbar. Nach dem Merge deshalb aus `main` neu bauen und neu starten, sonst sind
  `pwaSha` und `runtimeSha` nicht deckungsgleich mit der gelieferten Oberfläche.
- **Gate-Ausgangswerte: nie `$?` nach einer Pipe lesen.** `npm run -s check:knip | tail -4`
  liefert den Code von `tail` — alle 13 Gates wirkten grün, während knip in CI rot war.
  Richtig: `npm run -s check:knip >/tmp/g.log 2>&1; echo $?`.
- **CI-Fehler im überlappten `verify`-Schritt finden:** der Schritt gruppiert jede Prüfung mit
  `::group::`/`::endgroup::`. `gh run view <id> --log` holen und pro Gruppe die letzten Zeilen
  ausdrucken (py: Zeilen nach `##[group]` bis `##[endgroup]`) — damit war der knip-Fund in
  unter einer Minute eingegrenzt. Fehlt dort ein Fehler, war es `wait $apt_pid` oder ein
  Flake-Test (Beispiel: BUG-0302, `session-manager.test.ts` nach Recovery ohne `waitFor`;
  Rerun grün).

## Zwei Nachträge aus dem Betrieb (26.12.2026, beide mit Hub-Ausfall gemessen)

- **Der Wachhund darf nicht in der Werkzeug-Sitzung einer Hub-Session leben.** Mit
  `setsid nohup … &` aus dem Bash-Werkzeug gestartet, starb das Rollout-Skript beim Stopp des
  Hubs zusammen mit der Agenten-Session — vor der Datensicherung, die Ausgabe war nach
  `/dev/null` geleitet. Der Wächter-Timer brachte den Hub nach 68 s auf dem alten Stand zurück.
  Richtig: eigene Einheit mit `systemd-run --user --unit=av-rollout-<tag> …`, `PATH` mit
  `--setenv=PATH=…` setzen (die Einheit kennt die Shims des Node-Managers nicht), das Protokoll
  per `tee` in eine Datei schreiben, und ein Totmann-Timer (`--on-active=8min`) hält den Wächter
  für den Fall bereit, dass das Skript gewaltsam endet.
- **Nach sauberem Stopp gibt es kein `hub.db-wal` und kein `hub.db-shm` mehr.** `cp` über alle
  drei Dateien brach ab, der Hub fehlte 88 s. Sicherung nur vorhandener Dateien (`hub.db` ist
  nach dem Stopp vollständig); nach dem Standwechsel bei jedem Fehler zurückfallen, nicht
  abbrechen.
- **Vor dem ersten Ernstlauf trocken prüfen:** Vorprüfung und Leerlauf-Test in genau dieser
  Einheit (`systemd-run --user --wait --pipe`), PWA-Bau nach `-- --outDir <Wegwerf-Verzeichnis>
  --emptyOutDir` — das Bündel auf der Platte bleibt unberührt. Beide Proben dauern unter einer
  Minute; der dritte Lauf des Tages kam mit 4 s Unterbrechung durch.

## Ein Nachtrag aus dem Nachweis am Evo (1.1.2027, EPIC-P131 T131.9)

- **Der Test-Hub aus dem E2E-Werkzeug ist der schnellere Kratz-Hub.** Ein Wegwerf-Spec mit
  `test.use({ hubOptions: { inference: { engines: [ … ] } } })` startet einen echten Hub mit eigenem
  Datenordner, eigenem Token und eigenem Bündel (`dist-e2e`); die Fixture `app` meldet die Seite ab.
  Gegen die echte Brücke zeigt er, was der Live-Hub mit demselben Eintrag zeigen würde — der Live-Hub
  bleibt unberührt. Vorher den Stand des Live-Hubs aus `/api/health` lesen (`runtimeSha`), nicht aus
  Notizen: Am 1.1. lief er längst mit dem Code, den eine Epic-Notiz noch als „nicht ausgerollt“ führte.
- **Nur explizite Pool-IDs an die Brücke** (`gemma-4-12b` …). `laufend` und die Halogen-ID starten
  Halogens Units am Evo und verdrängen die Modelle des Pools.
- **In jeden Live-Nachweis gehören das Vorwärmen über die Hub-Route** (`POST /api/inference/evo`) **und
  der Zustand „lädt“** — genau dort lagen BUG-0520 (Vorwärmen meldete „nicht verfügbar“) und BUG-0521
  („belegt 0,0 GiB“), die Attrappe und Tests nicht sahen. Maschinenwerte je Sekunde aus
  `/api/inference/sources` mitlesen; Screenshots allein belegen keine wechselnden Werte.
- **`pool`-Eintrag und Neustart des Live-Hubs sind eine Entscheidung der Entwicklerin** (Produktiv-Hub,
  fremde uncommittete Arbeit im Live-Checkout möglich). Ohne Antwort bleibt der Schritt in P000.
