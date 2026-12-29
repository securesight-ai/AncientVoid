---
id: P0065
title: Externe Messprogramme wie powermeter haben keinen Andockpunkt, obwohl HostMetricPoint ihre Werte schon ohne Summierung tragen kann
status: solved
area: hub
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: [0186]
skills: []
superseded_by:
---

# P0065: Externe Messprogramme wie powermeter haben keinen Andockpunkt, obwohl HostMetricPoint ihre Werte schon ohne Summierung tragen kann

**Suspected cause:** `hostMetrics` kennt nur eingebaute Sammler. Dabei trägt `HostMetricPoint` freie Einheiten, und
`powerDomain: null` zählt in keiner Summe (ADR-0117). Es fehlt nur eine konfigurierbare Quelle, die ein
versioniertes JSON eines fremden Programms liest; Vertrag der Lese-API und Seite können bleiben.

## Attempts

- V1 2026-12-29
  - **Context:** `origin/main` abd4e0a7c, powermeter 8b024d5 (MIT), Linux omarchy
  - **Change:** Format `ancientvoid.messwerte/1`, Konfiguration `hostMetrics.externalSources`, Quelle ohne Blockieren des Sammeltakts, Brücke `scripts/messquellen/powermeter.mjs`
  - **Why:** Kais Vorschlag, externe Module getrennt zu halten; powermeter als Testfall
  - **Hypothesis:** siehe Suspected cause
  - **Expected (before the test):** Mit echtem powermeter (eine feste Quelle mit 42 W) erscheint in der Messprobe ein Punkt 42 W mit `powerDomain: null`; die Komponentensumme ist mit und ohne externe Quelle gleich; ein hängendes Programm verlängert einen Sammeldurchgang um weniger als 200 ms; ein fehlendes Programm steht in `errors`, die übrigen Werte bleiben; keine Änderung an Lese-API und Seitenstruktur
  - **Result:** Echtes powermeter, eine feste Quelle: Punkt 42 W mit `powerDomain: null`, dazu Kosten, Preis und Wh heute. Die Summe enthält nur `gpu` und `cpu-package:0` (mit 152,1 W, ohne 151,3 W; getrennte Messzeitpunkte). Durchgang mit hängendem Programm 97 ms gegen 44 ms (+53 ms). Fehlendes Programm steht als `spawn … ENOENT` in `errors`, 153 übrige Punkte bleiben. Über Konfiguration und `wireHostMetricsService`: 4 Punkte, keine Fehler, Verlauf vorhanden. Lese-API und Seitenstruktur unverändert; nur EUR und ct/kWh bekommen zwei Nachkommastellen
  - **Decision:** adopted, ADR-0186 (vorgeschlagen)
  - **Evidence:** apps/hub/test/features/hostmetrics/external.test.ts, scripts/messquellen/powermeter.test.mjs

- V2 2026-12-29
  - **Context:** powermeter 8b024d5 als Dienst auf drei Linux-Rechnern und als geplante Aufgabe unter Windows 10
  - **Change:** keine an AncientVoid; Brücke unverändert gegen die echten Installationen ausgeführt
  - **Why:** V1 lief nur mit einer festen Quelle
  - **Hypothesis:** Die Brücke braucht je Plattform keine Anpassung
  - **Expected (before the test):** Auf allen vier Rechnern liefert die Brücke ein gültiges `ancientvoid.messwerte/1` mit Leistung, Kosten, Preis und Wh heute
  - **Result:** Vier von vier gültig: omarchy CPU 79,1 W, hivemind NVIDIA 54,9 W, evo AMD APU 85,1 W, bmax CPU 9,7 W. Auf evo nur mit von Hand eingetragener AMD-Quelle: powermeters Erkennung sucht in einem Anschluss-Ordner (`card1-DP-1`) und außerdem eine Ebene zu hoch (`device/hwmon*/power*_input` statt `device/hwmon/hwmon*/power*_input`)
  - **Decision:** adopted
  - **Evidence:** Ausgabe der Brücke je Rechner, gegen `ExternalReadings` geprüft

- V3 2026-12-29
  - **Context:** `externalSources` in der omarchy-`hub.config.json` eingetragen, Live-Hub auf 7a53c6ac8 (ohne ADR-0186), PR 2034 noch offen
  - **Change:** keine; eingetragener Aufruf mit dem Skriptpfad des Zweigs durch Quelle und `externalCommand` ausgeführt
  - **Why:** erneuter Test nach dem Eintrag
  - **Hypothesis:** Der Eintrag wirkt erst mit neuem Hub-Code
  - **Expected (before the test):** Live keine `ext:powermeter:*`-Punkte; aus dem Zweig liefert derselbe Eintrag gültige Punkte
  - **Result:** Eingetragener Skriptpfad fehlt noch im Live-Checkout; der alte Hub läuft mit dem unbekannten Schlüssel weiter. Aus dem Zweig 4 Punkte mit `powerDomain: null`, erster Takt 4 ms. Brücke auf hivemind, evo, bmax gültiges Format
  - **Decision:** adopted
  - **Evidence:** Ausgaben des Testlaufs

- V4 2026-12-29
  - **Context:** PR 2034 nach main gemergt (`51de5ff81`), ADR-0186 angenommen; `scripts/fleet-deploy.sh` auf hivemind (silenttz-server) und evo (evox2), `hostMetrics.externalSources` dort vor dem Neustart eingetragen
  - **Change:** Rollout des gemergten Standes auf zwei Fleet-Hubs, Eintrag je Hub davor in der `hub.config.json`
  - **Why:** Live-Nachweis, dass der Hub im Dienst die Brücke findet und die Punkte mit Verlauf führt
  - **Expected (before the test):** je Hub vier `ext:powermeter:*`-Punkte in der Verlaufs-DB, `power:components` ohne sie, kein Fehlereintrag der Quelle im Journal
  - **Result:** hivemind: 4 Punkte (nvidia 54,9 W, Wh heute 287,3, Kosten 0,086 EUR, Preis 29,87 ct/kWh), `power:components` 106,9 W = amdgpu 52,2 + nvidia 54,7, ohne den externen Wert. evo: 4 Punkte (amd 8,7 W), `power:components` 8,76 W = amdgpu. Kein Fehler seit dem Start; Brücke im PATH der Unit 92 ms bzw. 86 ms. omarchy nicht ausgerollt: Release-Checkout durch den uncommitteten AncientStudio-Patch schmutzig (`checkoutDirty: true`), `rollout.sh` bricht in der Vorprüfung (Exit 3)
  - **Decision:** adopted für hivemind und evo; omarchy offen (wartet auf sauberen Release-Checkout)
  - **Evidence:** Kopie von `~/.local/share/ancientvoid/hostmetrics.db` je Hub (Tabellen `keys`, `minutes`), `journalctl --user -u ancientvoid-hub` seit dem Start, `rollout/2026-12-29-sammel/rollout.sh --trocken` (Exit 3)

- V5 2026-12-29
  - **Context:** Rollout `rollout/2026-12-29-flotte/rollout.sh` (nicht dieses Agenten): omarchy auf main `8fc082bb1` plus lokalem Studio-Commit (`99c470b8c`), hivemind und evo folgen nach ADR-0188 auf `8fc082bb1`
  - **Change:** keine; Abnahme auf allen drei Hubs nach dem Nachzug
  - **Why:** omarchy war in V4 offen; Nachweis, dass der Eintrag aus der omarchy-`hub.config.json` mit dem neuen Code wirkt
  - **Expected (before the test):** auf omarchy vier `ext:powermeter:*`-Punkte in der Verlaufs-DB, `power:components` ohne sie; auf hivemind und evo die Punkte weiterhin nach dem Neustart
  - **Result:** omarchy: 4 Punkte (cpu 78,9 W, Wh heute 553,9, Kosten 0,165 EUR, Preis 29,87 ct/kWh), `power:components` 119–142 W bei amdgpu 40–52 W, ohne den externen Wert. hivemind: nvidia 55,1 W, `power:components` 93–109 W = amdgpu + nvidia. evo: amd 33,1 W, `power:components` 33,1–34,1 W = amdgpu. Je 12 Minuten Verlauf seit 22:14 bzw. 22:16, kein Fehlereintrag. `/api/hostmetrics` jetzt auch auf loopback 401 — Abnahme über DB-Kopie
  - **Decision:** adopted; omarchy geschlossen
  - **Evidence:** Kopie von `hostmetrics.db` je Hub, `journalctl --user -u ancientvoid-hub -p err` seit dem Start, `/api/health` (omarchy `consistent: true`, `checkoutDirty: false`), `~/AGENTS.md` Abschnitt „Flotte mitziehen und lokaler Commit“

- V6 2026-12-29
  - **Context:** CPU-Messung (RAPL) auf hivemind und evo; Jans udev-Zeile mit `MODE="0444"` lief als eine Zeile mit der evo-Zeile zusammen, auf hivemind blieb die Regeldatei leer, `udevadm trigger` bekam den Rest als Argument
  - **Change:** hivemind mit Freigabe und passwortlosem sudo: erst die auf evo vorliegende Form `RUN+="/bin/chmod 444 …/intel-rapl*/energy_uj"`, dann `RUN+="/bin/chmod 444 /sys/class/powercap/%k/energy_uj"`, je `udevadm control --reload` und `udevadm trigger --subsystem-match=powercap`; danach `systemctl --user restart powermeter.service`
  - **Why:** `MODE=` wirkt nur auf Device-Knoten, `intel-rapl` hat keinen; udev expandiert in `RUN+=` keinen Glob
  - **Expected (before the test):** Glob-Form ohne Wirkung (chmod exit 1 im udev-Worker); `%k`-Form setzt `energy_uj` beider Zonen auf `r--r--r--`; powermeter findet danach `cpu rapl`; der Hub zählt RAPL in `power:components`, der externe cpu-Punkt erscheint
  - **Result:** hivemind: Glob-Form dreimal „Process … failed with exit code 1“, Modus unverändert `-r--------`; `%k`-Form: `intel-rapl:0` und `intel-rapl:0:0` auf `-r--r--r--`, als Benutzer lesbar. powermeter nach Neustart: `scan` zeigt `cpu rapl`, CSV `hivemind,cpu` 75,9–76,8 W neben nvidia. Hub (DB-Kopie, Minute 22:59): neuer builtin-Punkt `rapl:intel-rapl:0` 77,0 W, `power:components` 131,7 W = RAPL 76,96 + nvidia 54,77 (das amdgpu-hwmon ist die APU desselben Pakets und weicht RAPL, ADR-0117), extern `ext:powermeter:hivemind:cpu:watts` 77,1 W nicht in der Summe, 0 Fehler. evo: Regeldatei in Glob-Form vorhanden, nicht angezogen, Modus weiter root; sudo braucht dort ein Passwort → offen bei Jan
  - **Decision:** adopted (hivemind); evo offen
  - **Evidence:** `journalctl -u systemd-udevd` auf hivemind (drei chmod-Fehler), `ls -l /sys/class/powercap/intel-rapl:0/energy_uj`, `powermeter scan`, CSV-Ende, Kopie von `hostmetrics.db`

- V7 2026-12-29
  - **Context:** bmax (Windows 10, kein Hub) soll als eigener Host erscheinen; Auflagen des Eigentümers: erzwungener Befehl mit `from=`, nur `report --json` und `export --since`, kein Agent-Forwarding, kein PTY, `host: "bmax"`, kein Node auf bmax, Tabellentest mit Fake-SSH
  - **Change:** Schlüssel `~/.ssh/ancientvoid_powermeter_bmax` auf omarchy; Zwangs-Skript `C:\Users\silenttz\.ssh\powermeter-gezwungen.ps1` (Allowlist der zwei Kommandos, sonst Exit 1); Eintrag mit `from="192.168.178.41,192.168.178.27,100.113.133.42"`, `command=`, `no-agent-forwarding,no-port-forwarding,no-pty,no-X11-forwarding,no-user-rc` in `C:\ProgramData\ssh\administrators_authorized_keys`; Brücke `--ssh`/`--identity`; Hub: `host` am Eintrag macht die Quelle zum Host der Art `external`
  - **Why:** ADR-0186 hängt externe Werte an den eigenen Host — bmax' 7 W dürften nicht als omarchy-Wert erscheinen; bmax hat kein NetBird, daher LAN- und Tailscale-IP von omarchy statt der NetBird-IP
  - **Expected (before the test):** erlaubte Kommandos liefern JSON bzw. CSV, `scan`, `whoami` und ungequotetes `export` enden mit Exit 1, PTY-Anfrage wird abgelehnt; Brücke von omarchy liefert vier Punkte mit `bmax:cpu:watts`; nach Rollout Host `bmax` mit vier `ext:powermeter-bmax:*`-Punkten
  - **Result:** Erster Eintrag in `~/.ssh/authorized_keys` wirkte nicht: silenttz ist Mitglied der Administratoren, sshd liest für ihn `administrators_authorized_keys` (dort stehen die vier bisherigen Schlüssel); Eintrag dorthingestellt, Nutzerdatei auf drei Zeilen zurück. `report --json` und `export --since "2026-12-29 22:50"` liefern Daten (bmax CPU 7,1–7,6 W), `scan`/`whoami`/ungequotet → „nicht erlaubt“, Exit 1, `-tt` → „PTY allocation request failed“. Brücke aus omarchy: vier Punkte, `bmax:cpu:watts` 7,2 W. Hub: offen bis Rollout
  - **Decision:** adopted (Zugang, Brücke, Code); Sichtbarkeit im Hub offen
  - **Evidence:** `Get-WinEvent -LogName OpenSSH/Operational`, `net user silenttz`, `ssh-keygen -lf` auf beiden Dateien, fünf Testaufrufe mit dem Schlüssel, Brückenausgabe, `scripts/messquellen/powermeter.test.mjs` (8 Fälle), `apps/hub/test/features/hostmetrics/external.test.ts` (8 Fälle)
