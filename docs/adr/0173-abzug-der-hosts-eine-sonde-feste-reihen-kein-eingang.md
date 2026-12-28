# ADR-0173 — Abzug der Hosts: eine Sonde, feste Reihen, kein Eingang

Status: vorgeschlagen (EPIC-P110 T110.3, 28.12.2026; Abnahme ist das Menschen-Gate am Ende des Epics) · Bezug: [EPIC-P110](../../epics/EPIC-P110-netz-cockpit-traumzyklus.md) §3.1, §3.2 und §3.5, ADR-0117 (Host-Metriken, Punkt 7), ADR-0154 (Netz-Zustand), ADR-0146 (Feature-Schichten), ADR-0023 (ehrliche Zahlen)

## Kontext

Der Zustandsbericht (ADR-0154) kennt Platten, Swap und Backups. Was fehlt: welche Dienste seit wann laufen, was auf welchem Port lauscht, ob ein RAID noch Redundanz hat, und ob das Soll der Dienste erfüllt ist. Diese Angaben sind keine Messwerte, die ein Samplerreihen könnte — sie liest nur der Host selbst.

ADR-0117 Punkt 7 erlaubt SSH genau als Ausnahme: eigener Schlüssel mit `command=` und `restrict`, festes lesendes Kommando, keine Eingaben aus der PWA, Timeout. Der erste Anlauf dieses Epics (PR #1900, zurückgenommen) ist an genau dieser Stelle gescheitert: Der Hub schickte ein Client-Kommando an einen Schlüssel, der keines weitergibt, und legte Sammler an, die nie lasen.

## Entscheidung

### 1. Eine Sonde, im Repo, ohne Eingang

`scripts/netz-probe.sh` — POSIX-sh, liest nur und schreibt nichts (Umleitung nur nach `/dev/null` und auf die Standardausgaben). Sie nimmt kein Argument und liest nichts von der Tastatur. Welche Reihe sie liest, steht in `NETZ_MODUS`; hinter `command=` steht der Wert fest in der Schlüsselzeile.

| Reihe | liest | Takt |
|---|---|---|
| `abzug` (Standard) | Units von System und Benutzer in je einem `systemctl show`, Container aus `docker inspect`, lauschende Sockets, Inodes, `/proc/mdstat`, Stempel-Dateien aus `~/.config/ancientvoid/netz-stempel`, Größe des Journals | laufend |
| `nacht` | dazu: große Logdateien, alte Worktrees, `.bak-*`, Modell-Dateien ab 10 GiB, SMART, Tailscale Serve/Funnel, ufw, fstab, Mounts, Crontab | nächtlich |
| `leserate` | liest je Modell-Datei ab 10 GiB 256 MiB direkt (`O_DIRECT`, am Seitencache vorbei) und misst Bytes je Sekunde; dazu Größe, mtime, atime, Einhängepunkt samt Mount-Optionen | im Traumzyklus |

Die Form: `@@ <Abschnitt>` leitet einen Abschnitt ein, Felder trennt `|`, `! <Meldung>` heißt, dass eine Quelle nicht lesbar war — der Hub zeigt die Meldung, statt eine 0 zu behaupten. Der Kopf nennt `version=1`, `modus`, `jetzt` und `uptime`; eine andere Fassung weist der Hub laut zurück. Was `find` nicht lesen durfte oder was es nicht gab, steht als Meldung im Abschnitt, nie als Datei.

Warum die Reihe nicht als Kommando gewählt wird: Ein Schlüssel, der `$SSH_ORIGINAL_COMMAND` weitergibt, nimmt Eingaben an. Mit `NETZ_MODUS` in `command=` bleibt je Schlüssel genau ein festes Kommando — je Reihe ein Schlüssel.

### 2. Was der Hub daraus macht

Vertrag in `@ancientvoid/contracts/netz`, additiv zu ADR-0154:

- `GET /api/netz/dienste` liefert `NetzDiensteReport`: je Host `gesammeltUm`, `fehler`, `dienste[]` (Kennung, Art, Name, Zustand, „seit“, RAM, CPU-Anteil, Name im Soll), `raid[]` (alle RAID-Arrays desselben Abzugs — nicht nur die ohne Redundanz; additiv, T110.8) und `truncated`; höchstens 200 Dienste je Host, was darüber zählt `truncated`. Die Listen stehen in dieser eigenen Route, der Zustandsbericht bleibt klein.
- Drei Alarmarten dazu, alle `crit` und alle mit „seit wann“ (Ruhe):

| Alarm | Kriterium | „seit wann“ |
|---|---|---|
| `service_failed` | eine Unit des Systems oder des Benutzers im Zustand `failed` | der Zeitpunkt, zu dem die Unit den Zustand annahm |
| `service_drift` | ein Dienst des Solls läuft auf seinem Host nicht: keine Angabe der Prüfung trifft zu, und der Abzug konnte jede Quelle der Prüfung lesen | der erste Abzug, der ihn fehlte |
| `raid_degraded` | ein RAID ohne Redundanz (`[U_]`, eine markierte Platte, RAID 1 mit einer Platte) | der erste Abzug, der es zeigte |

- `GET /api/netz/abzug` liefert `NetzHostAbzug`: den eigenen Abzug dieses Hubs — Ist ohne Bewertung (Dienste, RAID ohne Redundanz, Stempel, Beginn jeder Soll-Abweichung). Es ist der einzige Netz-Pfad, den ein Fleet-Token lesen darf (`FLEET_ROUTABLE`, ADR-0017); die drei Berichte bleiben Menschen- und Agentenfläche.
- Ein Container mit Fehlerende steht still: Er steht als `failed` in der Liste und alarmiert nicht — er stört niemanden.
- „Kein Docker“ auf einem Host heißt, ein dort erwarteter Container fehlt. Eine andere Meldung einer Quelle heißt: nicht lesbar — aus einer stummen Quelle folgt kein Fehlen.
- Ein Stand gilt als aktuell, bis er doppelt so alt ist wie der Takt seiner Quelle (mindestens 30 s). Aus einem nicht aktuellen Abzug kommt kein Alarm; die Berichte zeigen weiter, was er sah, neben der Meldung, die sagt, warum er nicht aktuell ist.

### 3. Speicher — Abweichung von K7, wie ADR-0117 Punkt 5

Die Tabellen `netz_*` in der Hub-Datenbank (Migration 50) halten je Host den letzten Abzug je Reihe, Dienste, Sockets, Stempel, RAID-Fehler, Soll-Abweichungen und den letzten Ausfall. Es sind keine Events: Ein Abzug betrifft keine Session und würde den Journal-Strom fluten. Recovery ist der nächste Abzug — er liest alles wieder. Verloren ginge höchstens der Anfang eines Zustands, den nicht der Host nannte (eine Soll-Abweichung, ein RAID-Fehler); er begänne neu. Der letzte Stand bleibt über einen Neustart lesbar.

### 4. Quellen

- **Eigener Host:** Der Hub führt die Sonde aus dem Repo aus.
- **Hosts ohne Hub:** `netz.sshHosts[]` der Hub-Konfiguration, je Host ein eigener Schlüssel (`identityFile`); der Hub öffnet SSH ohne Kommando.
- **Hosts mit eigenem Hub (T110.7):** Der Home-Hub liest bei jedem Peer `GET /api/netz/abzug` — Ist ohne Bewertung — und bewertet ihn hier, nach seinem eigenen Soll wie bei jedem anderen Host: eine Regelquelle (ADR-0154). Wie bei hostmetrics führt er beim Lesen zusammen, ohne eigenen Takt: `state`, `dienste` und `datenorte` holen vor dem Bericht nach, was älter als `netz.peersIntervalSec` ist (Standard 60 s); frische Abzüge kosten nichts, ein hängender Abruf stapelt sich nicht, und das Lesen wartet höchstens eine Frist (2,5 s, alle Peers zugleich). Scheitert der Abruf, bleibt der letzte gute Abzug mit der Meldung — `nicht erreichbar`, `Version zu alt — Hub auf diesem Host aktualisieren` (404/403: der Hub dort kennt den Pfad nicht oder lässt Fleet-Token nicht durch), `HTTP n`, `unbekanntes Antwortformat`. `netz.mergePeers: false` lässt es bei den eigenen Sammlern; der Bericht nennt dann `peers` als fehlende Quelle.
- **Lesegeschwindigkeit (T110.21):** Der Hub ruft die Reihe `leserate` nur auf seinem eigenen Host ab, höchstens einmal am Tag, mit zehn Minuten Frist. Er behält den Verlauf 90 Tage (`netz_leserate`, Migration 51) und meldet `read_slow` (warn), wenn eine Datei zweimal hintereinander mehr als 30 % unter ihrer besten Messung seit dem letzten Schreiben oder unter der schnellsten Nachbardatei desselben Einhängepunkts liegt. Der Alarm hängt nicht am laufenden Abzug; ohne Messung in drei Tagen verfällt er. Hosts ohne Hub bräuchten einen zweiten Schlüssel für diese Reihe und sind noch nicht dabei.
- **Backups (T110.4):** Den letzten Erfolg meldet die Stempel-Datei auf dem Host. Die Sonde liest je Zeile der Liste `~/.config/ancientvoid/netz-stempel` (`<Kennung im Soll> <Pfad>`) Zeit und Größe der Datei — den Inhalt nur bei Dateien bis 1 KB, ein Dump ist ein Archiv. Restic-Repos liest der Hub über `netz.restic[]` der Hub-Config: je Backup ein festes Kommando ohne Shell, das `restic snapshots --json` liefert, meist `sudo -n <festes Skript>` über eine Vermittler-Regel (ADR-0139). Das Repo-Passwort bleibt außerhalb des Hub-Prozesses (EPIC-P110 §3.7). Was nicht gelesen wurde oder scheiterte, steht als fehlende Quelle `restic` im Bericht; ein leeres Repo ist gelesen und meldet keinen letzten Erfolg.

## Verworfene Wege

- **Reihe als SSH-Kommando** (`ssh nas sonde.sh nacht`): Sie scheitert an jedem `command=` ohne Weitergabe, und mit Weitergabe wäre der Schlüssel ein Eingang.
- **Erweiterung der Sonde von P81** (`scripts/host-monitoring-probe.sh`) um Dienste: Ihr Abzug besteht aus `/proc`- und `/sys`-Dateien im 5-S-Takt und hat eine Punktgrenze von 2 000. Dienste ändern sich langsam und gehören in einen anderen Takt. Zwei Sonden, zwei Schlüssel.
- **Dienste als Events:** flutet den Session-Strom (K7, siehe Punkt 3).
- **`atime` als Lesemuster** (§3.5 des Epics): Auf omarchy ist `/home` mit `noatime` eingehängt — dort zählt atime keinen Lesevorgang. Die Reihe `leserate` liefert deshalb die Mount-Optionen mit; T110.21 und T110.22 brauchen für das Lesemuster ein anderes Maß.

## Konsequenzen

- **Vertrag:** `@ancientvoid/contracts/netz` wächst additiv (Route, `NetzDiensteReport`, drei Alarmarten; `NetzHostAbzug` mit `GET /api/netz/abzug`, fleet-routbar).
- **Roll-out ist Menschenarbeit** (T110.19, Eintrag in EPIC-P000): Auf jedem Host mit Backups liegt die Stempel-Liste `~/.config/ancientvoid/netz-stempel`. Die Sonde liegt auf jedem Host ohne Hub als `~/ancientvoid-netz.sh`, je Reihe ein Schlüssel in `authorized_keys`, zum Beispiel
  `command="NETZ_MODUS=abzug /bin/sh ~/ancientvoid-netz.sh",restrict ssh-ed25519 …` dazu `netz.sshHosts` in der Hub-Konfiguration. Bis dahin steht der Host mit der Meldung des scheiternden Abzugs in der Liste.
- **Ohne root ehrlich:** SMART, ufw und das Journal melden „keine Berechtigung“, solange keine sudo-Regel besteht (EPIC-P110 §3.7).
- **Tests:** `apps/hub/test/features/netz/abzug.test.ts` fährt die Sonde mit Attrappen und einmal gegen den echten Host (Linux) und hält ihre Invarianten fest: kein Eingang, kein Schreiben, keine Reihe außer den drei.
- **Tests:** `apps/hub/test/features/netz/peer-abzug.test.ts` hält die Peers fest: erster Abruf beim Lesen, frisch wird nicht neu gelesen, hängender Abruf stapelt sich nicht, Meldung je Fehler und der letzte gute bleibt; `routes.integration.test.ts` zeigt einen Peer in Dienste-Liste und Zustandsbericht.
