---
id: BUG-0487
slug: hub-start-haengt-in-wiederherstellung
status: done
severity: S2
area: hub
instance: live
commit: "c7da8e8af"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1870"
created: 2026-12-27
reporter: "Rollout-Protokoll und Journal vom 27.12.2026"
---

# BUG-0487 — Hub-Start bleibt minutenlang in der Wiederherstellung hängen

## Gesehen

Zwei Starts in Folge (27.12., 14:05:17 und 14:06:50) meldeten `adapters loaded` und danach nichts
mehr. Weder `recovery finished` noch `Server listening` erschienen; der Hub war etwa vier Minuten
nicht erreichbar, ohne Fehlerzeile. Der dritte Start (14:09:22) lauschte nach drei Sekunden.
Das Rollout-Skript wartet 90 s und meldete deshalb auch den Rückfall als „nicht gesund“.

Am selben Tag um 20:36 ein dritter Fall: `adapters loaded`, dann vier Minuten nichts, bis der
Watchdog neu startete (20:40). Im Laufbetrieb hing dazu der Hub-Prozess dauerhaft bei 93 % eines
Kerns — bei nur drei laufenden Workern und 463 MB Speicher.

## Erwartet

Der Hub lauscht nach Sekunden. Hängt die Wiederherstellung einer Session, steht im Journal, welche,
und der Start der übrigen läuft weiter.

## Repro

**Sandkasten** (am 28.12.2026, gefahrlos neben dem Live-Hub): Kopie des Datenstands vom 27.12.,
20:35, im eigenen tmux-Server zehn Stellvertreter-Worker (`sleep 100000`) mit den Markern und
Logpfaden der echten Worker; in jedem Log die letzten 3 MB des echten Worker-Logs, Leseoffset 0.
Hub mit `workerRunner: "tmux"` und eigener Config starten, 45–75 s laufen lassen und jeden
tmux-Aufruf zählen (Zähl-Wrapper in `PATH`).

| Stand | bis `listening` | tmux-Aufrufe danach | Anteil `spawn` an der Rechenzeit |
|---|---|---|---|
| vor dem Fix (`main` `431d043c7`) | 14,4 s | 2320 in 58 s = **39,8 je Sekunde**, alle `display-message` | 29,5 s von 75 s = **39 %** |
| nach dem Fix | 8,1 s | 16 `list-panes` in 35 s = **0,46 je Sekunde** | 2,6 s von 45 s = 5,6 % |

Die 8 s nach dem Fix sind das Nachlesen der 3-MB-Logteile (0,3–7,7 s je Session), kein Warten.

**Live** ist der hängende Start nicht gefahrlos nachstellbar (er legt den Handy-Zugang lahm);
belegt ist er über das Journal und die Messreihe zum Mechanismus (unten).

**Häufigkeit:** immer, sobald genügend Worker den Neustart überleben und der Hub genug Speicher
hat — 14:05, 14:06 und 20:36 am 27.12. Nicht bei 14:09, 20:40, 22:37 und 23:13 (0 bis 5 Worker,
`recovery finished` nach 0,9 bis 2,1 s).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | live (`127.0.0.1:7373`, omarchy) für Journal und Messreihe; Sandkasten für den Vergleich |
| Commit | laufender Hub `c7da8e8af` bzw. `431d043c7`; Vergleich mit dem Fix darauf |
| Node-Version | 26.13.1 |
| Adapter | claude, codex, omp, pi (die Daten der zehn Sessions) |
| Repro-Weg | `journalctl --user -u ancientvoid-hub.service`; Sandkasten |

## Logs

Journal, 27.12.2026 (UTC), nur die Startzeilen:

```text
13:05:17.768  adapters loaded            — 14:05: der Hub lauscht nicht
13:06:50.328  adapters loaded            — 14:06: Abbruch und neuer Start, wieder nichts
13:09:22.596  adapters loaded
13:09:24.543  recovery finished
13:09:25.408  listening
19:36:12.450  adapters loaded            — 20:36: wieder nichts; av-watchdog: „hub unhealthy (2nd check) -> restarting“
19:40:16.012  adapters loaded
19:40:16.983  recovery finished
19:40:18.391  listening
```

Messreihe zum Mechanismus (27.12./28.12.): synchroner Anteil von `child_process.spawn("tmux", …)`
im Hub-Prozess, 120 Aufrufe, Median:

```text
RSS des Hubs 50 MB     1,0 ms
RSS des Hubs 1,1 GB   64,4 ms
RSS des Hubs 3,1 GB  209,7 ms
```

Live-Hub 27.12., 21:55, drei übernommene Worker, 463 MB RSS: 93 % eines Kerns über 5 s,
`/api/health` 2 ms (Median), 122 ms (Maximum).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/workers/test/tmux-ende.test.ts` — „zehn laufende Worker kosten zusammen höchstens einen tmux-Aufruf alle zwei Sekunden“ | rot: in 2,6 s weit über hundert `display-message` |
| Unit | dieselbe Datei — „eine Marke, die ein Agent nur ausgibt, beendet seinen laufenden Worker nicht“ | grün; deckt die neue Bestätigung der Marke ab |
| Unit | dieselbe Datei — „ein Worker, der starb, während der Hub weg war, meldet beim Übernehmen Code und Ende“ | grün; vorher Intervall, jetzt Marke oder gemeinsamer Lauf |
| Integration | `apps/hub/test/features/sessions/recovery-deadline.test.ts` (zwei Fälle) | nicht vorhanden; ohne Fix rot (`hängt`, dann Zeitlimit) |
| Nachbar | `apps/hub/test/features/sessions` (103 Dateien, 589 Fälle), `packages/workers` (43 Fälle) | grün, mit Fix grün |

## Eingrenzung

- `packages/workers/src/tmux.ts`, `track()`: `setInterval(…, 200)` fragte für jeden übernommenen
  Worker alle 200 ms `isPaneDead(target)` — fünf tmux-Clients je Sekunde und Worker, ohne Ende.
- Jeder dieser Clients kostet den Hub synchron die Dauer eines `spawn`; sie wächst mit seinem
  Speicher (Messreihe). Zehn übernommene Worker bei 1 bis 2 GB sind 50 Aufrufe je Sekunde zu
  60 bis 130 ms: drei bis sechs Sekunden Blockade je Sekunde. Die Wiederherstellung bekommt
  kaum noch eine Eventloop-Runde und endet nicht.
- `apps/hub/src/composition/recovery.ts` lauschte erst nach `recoverAll()`; `recovery detail`
  stand erst nach dessen Ende im Journal — deshalb keine Zeile während des Hängens.

## Behebung

- **Ende eines Workers ohne Abfragetakt.** Der Wrapper schreibt es als letzte Logzeile
  (`__ANCIENTVOID_EXIT__<code>`); der Tailer liest sie, ein tmux-Aufruf bestätigt sie. Eine Marke,
  die ein Agent nur ausgegeben hat, beendet keinen laufenden Worker.
- **Ein gemeinsamer Lauf für alle beobachteten Panes** (`list-panes -a`, alle zwei Sekunden,
  sofort nach dem Übernehmen und nach einem `kill`): ersetzt die fünf Aufrufe je Worker und
  Sekunde. Pane-ID und PID zusammen entscheiden (BUG-0157), also wird eine wiederverwendete ID
  nicht für die eigene Pane gehalten. Die Zeitgeber halten den Hub beim Stoppen nicht mehr fest.
- **Das Log wird am Ende nicht mehr als Ganzes gelesen.** Vorher las der Hub die Datei komplett
  ein (bei einem 936-MB-Worker-Log ein Gigabyte Zeichenkette), um die Marke zu finden; sie kommt
  jetzt aus dem Tailer.
- **Der Start wartet begrenzt.** `recoverAll` wartet höchstens `recoveryWaitMs` (Standard 10 s).
  Was dann noch läuft, steht als `error`-Zeile `recovery pending — the hub starts without waiting`
  mit Session, Adapter und Status im Journal; der Hub lauscht. Die Session bleibt für Prompt und
  Resume gesperrt (`Session wird wiederhergestellt — kurz warten, dann erneut senden.`), ihr
  Worker wird nicht als Waise entfernt; Warteheilung und Abräumen werden nachgeholt, sobald sie
  endet.
- Angepasst: `recovery-reap-failure.test.ts` zählt das neue Feld `pending` mit.

**Parallel dazu kam #1873 (sim/P0017) auf `main`:** ein gemeinsamer Takt, der alle Panes mit einem
`tmux list-panes -a` fragt — alle 200 ms. Das nimmt die Vervielfachung je Worker, nicht die fünf
Aufrufe je Sekunde: Bei 1 GB Speicher des Hubs bleiben 5 × 64 ms = 320 ms Blockade je Sekunde, bei
3 GB ist jede Sekunde voll. Dieser PR setzt auf #1873 auf: Marke im Log, ein Lauf alle zwei
Sekunden, Pane-ID mit PID. `tmux-polling.test.ts` misst deshalb je zwei Sekunden und deckt die
wiederverwendete Pane-ID ab.

Nicht Teil der Akte: `spawn` bleibt synchron und wächst mit dem Speicher des Hubs — jeder
andere Kindprozess (git, `send-keys` in einen tty-Worker) kostet dasselbe. Das Lesen des
ganzen Logs am Ende eines Workers steht in BUG-0491.

## Live-Beleg nach dem Fix

Ausgerollt mit `1407b4173` am 28.12.2026, 01:08, während fünf tmux-Worker weiterliefen (Journal, UTC):

```text
00:08:41.996  adapters loaded
00:08:42.232  session recovered   7c58e69d codex    153 ms
00:08:42.293  session recovered   4e092f0b claude   216 ms
00:08:42.293  session recovered   e4fc1e41 codex      0 ms
00:08:42.402  session recovered   4a38af42 claude   323 ms
00:08:42.450  session recovered   fd6a1d4f codex    371 ms
00:08:42.501  session recovered   f966329e pi       270 ms
00:08:42.777  session recovered   6c7d6a3b omp      699 ms
00:08:42.854  session recovered   b08872cb pi       776 ms
00:08:42.904  session recovered   3d315177 omp      611 ms
00:08:42.914  recovery finished   pending 0
00:08:44.546  listening
```

| Messung am Live-Hub | vorher, 27.12., 21:55 | nachher, 28.12., 01:10 |
|---|---|---|
| tmux-Worker | 3 | 5 |
| RSS des Hub-Prozesses | 463 MB | 362 MB |
| CPU des Hub-Prozesses über 10 s | 93 % eines Kerns | 7 % eines Kerns |
| `GET /api/health`, 20 Aufrufe | Median 2 ms, Maximum 122 ms | Median 2 ms, Maximum 464 ms |

Der Start dauerte von `adapters loaded` bis `listening` 2,5 s; die Zeile je Session ist neu und nennt
Adapter, Dauer und Ausgang. Ein Minute zuvor, noch auf `b036afd3` mit denselben fünf Workern, brauchte
der Start 4 s — bei frisch gestartetem, kleinem Hub hing er nicht. Die drei Hänger vom 27.12. sind seit
dem Ausrollen nicht wieder aufgetreten (ein Start).

## Wieder aufgetreten: 29.12.2026, 00:57 (Rollout auf `e998acfbd`)

Vermutung bis hierher war: Die Korrektur vom 27./28.12. lässt den Hub auch dann lauschen, wenn Sessions noch in der
Wiederherstellung sind. **Widerlegt.**

| Zeit (UTC) | Journal |
|---|---|
| 23:57:56.120 | `adapters loaded` |
| 23:58:06.168 | `recovery pending — the hub starts without waiting`, 5 offen (claude working, codex parked und error, claude idle, omp parked), 6 wiederhergestellt |
| 23:58:06.181 | `team identity ready` — danach keine Zeile mehr |
| 00:00:56 | nach 180 s ohne `listening`: Worker-tmux-Server beendet, Neustart |
| 00:01:00 | `recovery finished`, 8 wiederhergestellt, 0 offen |

- Der Hänger liegt also **nach** `team identity ready` und vor `listening`, nicht allein im Warten auf die
  Wiederherstellung. Ursache offen.
- Folge: Die drei laufenden Züge (claude, codex, omp) wurden durch den Notfall abgebrochen und setzten danach fort.
- Nächster Schritt: Startschritte zwischen `team identity ready` und `listening` einzeln protokollieren und mit
  laufenden tmux-Workern auf einem Test-Hub nachstellen. Erwartung vor dem Test: Genau ein Schritt wartet auf einen
  der offenen Worker.

## Zweite Ursache gefunden und behoben (29.12.2026, `sim/P0053`)

`pipeWriter` öffnete das stdin-FIFO eines übernommenen Workers nur zum Schreiben. Ohne Leser (Worker tot, Pane
steht wegen `remain-on-exit`) kehrt das Öffnen nie zurück und belegt einen der vier libuv-Threads. Ab vier solchen
Workern steht jeder Dateizugriff: Wiederherstellung und Start enden nicht, bei fast keiner Rechenzeit. Fix:
`O_RDWR`. Regressionstest in `packages/workers/test/tmux-ende.test.ts` (ohne Fix rot).

Offen bis zum Live-Beleg: ein Rollout mit dem Fix. Hängt der Start erneut, zeigt
`cat /proc/<hub-pid>/task/*/wchan` mit `wait_for_partner`, ob ein FIFO die Ursache ist.

## Behebung und Live-Beleg

`pipeWriter` öffnet den FIFO mit `O_RDWR` (`packages/workers/src/tmux-io.ts`), Regressionstest in
`packages/workers/test/tmux-ende.test.ts`. Live-Beleg vom 1.1.2027: Der Live-Hub auf `127.0.0.1:7373`
(PID 2056, Code-Checkout mit dem Fix, `tmux-io.ts` vom 29.12.2026) startete um 21:40:53 MEZ nach einem
Neustart durch Wiederherstellung und Anlauf; kein Thread stand in `wait_for_partner`, der Hub meldet
sich gesund. Issue #1870 ist geschlossen.
