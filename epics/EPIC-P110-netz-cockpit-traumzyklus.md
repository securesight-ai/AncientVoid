# EPIC-P110 — Netz-Cockpit und Traumzyklus: eine Wahrheit für Zustand, Datenorte und nächtliche Pflege

**Status:** Planungsentwurf vom Nutzer reviewt und **freigegeben am 09.12.2026** („P110 passt"); Umsetzung startet nach P106-Landung für `hostmetrics` · **Phase:** P110 · **Dauer:** M1 2–3 Agenten-Wochen, M2 3–4, M3 2–3 (grobe Schätzung) · **Abhängigkeit:** setzt [EPIC-P101](EPIC-P101-architektur-feature-schichten.md) (Feature-Schichten, Root/Feature-Wiring) und [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md) (`hostmetrics` zieht aus Core ins Feature-Backend — das neue Feature `netz` entsteht **nach** diesem Umzug, sonst doppelt verschoben); ergänzt [EPIC-P103](EPIC-P103-rahmen-a-leitstand.md) (Leitstand = Hub-Zustand; „Netz" ist ein Werkzeug daneben, kein zweiter Leitstand); baut auf abgeschlossenem Grund: **P81** (Host-Metriken, ADR-0117, SSH-Probe, Verlauf), P34 (`ToolPane`), P66 (Filter-/Klapp-Zustand), `approvals`, `automations`. P30/P31 bleiben On hold und unberührt. **Tracker:** [#970](https://github.com/securesight-ai/AncientVoid/issues/970) ([`docs/issues.md`](../docs/issues.md)). Quelle: Vault `20_systems/network/Inventur-2026-12-Uebersicht.md` (Inventur 08./09.12.2026), PRD-Entwurf `arbeitsbaeume/netz-cockpit/docs/PRD.md`. **Ergänzung 27.12.2026:** Kais SSD-Fund (Read Disturb) → [`docs/2026-12-27_ssd-read-disturb-fund.md`](../docs/2026-12-27_ssd-read-disturb-fund.md)

## 1. Ziel

Nutzerauftrag 09.12.2026: *„Wir haben inzwischen ein so großes System, dass ich eine gute Visualisierung von allem benötige … eine kleine UI-Cockpit-Anwendung, wo wir verschiedene System-Ebenen (Prozesse, Hardware, Agenten, Workflows, Datenbanken, andere Daten) anschauen können in eigenen Seiten mit Filtern … inklusive regelmäßiger Security-Scans, Fehler- und Bug-Suche sowie Verbesserungen im System selbst.“* Und: *„AncientVoid wäre dafür perfekt. Man kann Hosts anbinden und hat direkt ein optimales Monitoring.“*

Die Inventur hat gezeigt, warum: Vier Dateisysteme > 87 % voll, zwei Backup-Ketten seit Monaten still kaputt, 539 GB ohne zweite Kopie, ein Web-Terminal im LAN — **nichts davon war sichtbar**, obwohl P81 bereits alle Hosts misst. Es fehlt nicht das Messen, sondern die *Bewertung* (Schwellen, Erwartungen, „was soll sein“), die *zweite Dimension* (Dienste, Backups, Agenten, Datenorte — nicht nur Sensorwerte) und ein **Traumzyklus**, der nachts prüft, Triviales selbst repariert und Kritisches mit Plan zur Freigabe vorlegt.

**Eine Wahrheit:** Der Hub ist die einzige Stelle, die Zustand *bewertet*. Grafana/Prometheus/Loki (Vault-Stack `observability`) bleiben Zeitreihen-Archiv, kein zweites Regelwerk. Vault (`20_systems/network/SSOT-Netz.md`) bleibt Soll-Dokument für Datenorte; das Epic liest daraus (maschinenlesbare Beilage), schreibt nicht hinein.

## 2. Scope

**In:**
- Feature `netz` (nach P101-Schichten: `apps/hub/src/modules/netz`, Core-Vertrag in `packages/core/src/modules/netz` nur, wo P101 es vorschreibt; sonst Feature-lokal): Schwellen und Erwartungen über P81-Punkten, eine Route je Seite, Ampel.
- PWA-Werkzeugseite „Netz“ (unter `#/netz`, `ToolPane`): 10 Seiten (§3.2), gemeinsames Filtermodell, Verlinkung ins Vault.
- Neue Sammler nur für Lücken: Dienste/Units je Host, Backup-Stempel, DB-Größen, Hermes-Cron, Agent-Bus; Prometheus-Targets für hivemind/evox2/NAS im Bestandsstack.
- **Traumzyklus** (`dream`, Teil des Features `netz`): nächtlicher Prüflauf über alle Hosts, Report als Vault-Notiz, Freigaben über `approvals`, Fix nur aus Allowlist.
- `datenorte.yaml` als maschinenlesbare Soll-Datei (erzeugt aus dem Vault-SSOT, Version im Repo), inkl. Verweis auf die Agenten-Regeln (Vault `60_agents/NETZ-REGELN.md`, nicht im Repo).

**Out (bewusst):**
- Kein neuer Scraper-Daemon, keine eigene Zeitreihen-DB, keine eigene Auth, kein eigener Scheduler.
- Keine automatischen Änderungen an Diensten außerhalb der Allowlist (§3.4); kein Agent beantwortet eine Freigabe für sich (P40-Regel).
- Keine aktiven Scans gegen Geräte von Familienmitgliedern oder fremde Tailnet-Nodes (`kaisgamingdesk`).
- Keine Migration (das ist der Vault-Migrationsplan), keine Postgres-Konsolidierung (eigenes Epic), keine Nextcloud-Familienfreigaben.
- evox2: nur lesen und dokumentieren; Vorschläge tragen den Hinweis „securesight führt aus“.
- Kein zweiter Leitstand: Swarms/Automationen-Übersicht bleibt P103; „Netz“ verlinkt hinein.

## 3. Design-Details

### 3.1 Ein Feature `netz`, eine Bewertung, Rest statt Events
- **Vertrag** (ADR-0117 folgend): `GET /api/netz/state` liefert `NetzStateReport` (Objekt je Host: `disks[]`, `services[]`, `backups[]`, `agents[]`, `dataStores[]`, `alarms[]`, `dream?`). Obergrenze wie P81 (2 000 Punkte), REST, kein Event-Strom. Ableitungen (Ampel, „seit wann“) sind Read-Modelle über EventStore/Verlauf — keine zweite Quelle.
- **Schwellen:** `disk_used_pct` ≥ 80 warn, ≥ 90 crit (konfigurierbar je Mount; NAS-Volume1 mit RAID `[1/1]` hat eigenes Kriterium `raid_degraded`). `swap_used_pct` ≥ 80 crit. Backup: `now − last_ok > 2 × Takt` crit. Erwartete Dienste: Soll-Liste aus `datenorte.yaml` (`services:`), Abweichung = Alarm „Soll/Ist“.
- **Quellen:**
  - P81-Punkte (vorhanden): `fs:<mount>`-Keys aus `filesystems.ts` liefern Bytes; `used_pct` wird im `hostmetrics`-Feature ergänzt (ein Punkt, kein neues Modul) — **nach P106**, damit nicht zweimal verschoben.
  - Dienste: Erweiterung der SSH-Host-Probe um `systemctl list-units --state=running/failed --no-legend`, `docker ps -a --format`, `ss -ltnp` — **nur lesende Kommandos, über den bereits beschränkten NAS-Schlüssel bzw. die bestehenden Host-Proben** (ADR-0117: `command=`, `restrict`, Timeout, keine Eingaben aus der PWA). Ob die Host-Keys `command=`-beschränkt sind, prüft **T110.3**.
  - Backups: Stempel-Dateien der Vault-Skripte (`vault-snapshots/.last-content-hash`, `.last-head`), Restic `snapshots --json` (Repo-Passwort via Vermittler-Regel, **P97**), Dump-Daten (Neo4j `brain-full-dump`).
  - DB-Größen: `pg_database_size`, `du` auf Docker-Volumes, Neo4j-Store — über vorhandene Verbindungen, keine neuen Credentials; Credentials bleiben im Vermittler.
  - Agenten: Agent-Bus `100.74.58.126:18799` (P94-Notizen), Hermes-Cron (Export), mobile-hub.
- **Soll/Ist:** `datenorte.yaml` (Version im Repo, erzeugt aus Vault-SSOT mit `tools/netz/datenorte-build.ts`) enthält `hosts`, `services` (Soll-Dienste mit Beschreibung, Unit, Port, Daten-Pfad), `dataStores` (Klasse, Pfad, Zugriffsweg, Backup-Pfad, Takt), `backups` (Pfad, Takt, Verify-Art). Abweichung Ist ↔ Soll = Alarm „Konfig-Drift“ (M3).

### 3.2 Zehn Seiten, ein Filtermodell
| Seite | Route | Daten | Filter |
|---|---|---|---|
| Übersicht | `#/netz` | Ampel je Host aus `state` | Zeitraum |
| Hardware | `#/netz/hardware` | P81 Platten/Sensoren, RAID-Status NAS, SMART (NAS vorhanden; andere Hosts: „keine Berechtigung“ ehrlich) | Host, Gerät |
| Dienste | `#/netz/dienste` | Units/Container mit **seit wann**, Beschreibung (aus Soll), RAM/CPU (`ps`-Probe, read-only) | Host, Typ, Status |
| Agenten | `#/netz/agenten` | Bus-Teilnehmer, letzte Aktivität, Tasks, Host | Host, Rolle |
| Workflows | `#/netz/workflows` | `automations`, Hermes-Cron, Loops, Timer mit letztem Erfolg | Status |
| Datenbanken | `#/netz/datenbanken` | DB-Größen, letzter Dump, letzter Restore-Test | Host, Typ |
| Datenorte | `#/netz/datenorte` | `datenorte.yaml` × Ist (existiert Pfad? Backup zuletzt?) | Klasse (heiß/warm/kalt), Gerät |
| Backups | `#/netz/backups` | Pfade, Letzter Erfolg, Alter, Verify | Pfad, Zustand |
| Sicherheit | `#/netz/sicherheit` | `ss` Welt-Interfaces, Tailscale Serve/Funnel (omarchy, hivemind, evox2), ufw, `scan`-Feature, zero-breach (omarchy) | Host, Schweregrad |
| Träume | `#/netz/traeume` | Dream-Berichte, Freigaben (über `approvals`) | Datum, Aktion |

Jede Zeile: „Warum“-Link (Vault-Pfad), „Seit wann“ (aus Verlauf/EventStore), „Was tun“ (Vorschlag oder Freigabe-Knopf). Filterzustand bleibt wie P66.

### 3.3 Grafana/Prometheus: Archiv, nicht Regelwerk
- node-exporter Targets für hivemind, evox2, NAS (NAS: Textfile-Collector über die SSH-Probe, wenn ADR-0117-konform — T110.5).
- Ein Grafana-Ordner „Netz“ mit **einem** Dashboard (Übersicht), gespeichert als Code im Vault-Stack (Provisioning).
- Alertmanager **aus** für dieselben Regeln (sonst doppelte Alarme) — nur für Metriken, die der Hub nicht kennt (z. B. Loki-Logmuster).

### 3.4 Traumzyklus (`dream`)
- **Takt:** täglich 04:00 (`automations`-Timer), nach den Backups (02:17 NAS, 03:30 lokal). Sonntags ausführlicher (Doppelungen, Konfig-Drift).
- **Prüfreihen:**

| Reihe | Liest | Fix-Allowlist (ohne Freigabe) | Freigabe |
|---|---|---|---|
| Disk | `df`, `df -i`, RAID | — | > 90 % → Müll-Vorschlag |
| Tote Dateien | `/tmp/*` > 2 d, `*.bak-*` > 90 d, leere Archive | `/tmp/agent-*`, `/tmp/*-wt` ohne offene Handles | alles andere |
| Dienste | `--failed`, `Exited > 7 d` | — | Stop/Restart/Löschen |
| Logs | Journal > 1 GB, `*.log` > 1 GB, Docker-Log > 500 MB | `journalctl --vacuum-size=1G` | Logrotate, Log-Driver |
| Backups | Stempel, Restic, Dumps | — (nur Alarm) | Restore-Test, neue Jobs |
| Doppelungen | `docker system df` reclaimable > 20 GB, HF-/venv-Doppel | — | alles |
| Konfig-Drift | Ports ↔ Soll, fstab ↔ findmnt, Unit-Pfade | Doku-Update (Vault `.md`, MR) | Config |
| Sicherheit | `ss` Welt, Funnel/Serve, ufw | — | jedes Öffnen/Schließen |
| Fehlkonfig | Unit → fehlender Pfad, Timer ohne Exec, Cron → totes Skript | — | Fix je Befund |
| **SSD-Pflege** | **Lesemuster großer Dateien (> 10 GB), SMART-Werte, Lesegeschwindigkeit** | — | **Refresh (Neuschreiben) bei häufigem Lesen** |

- **Ausgabe:** Vault `50_journal/traeume/<datum>.md` (3 Sätze + Tabelle; Commits nur vom Server — Regel Vault-AGENTS), `approvals`-Einträge je Freigabe mit Plan (Befehl, Rückweg, Risiko), Push an Jan nur bei `crit`.
- **Fix-Ausführung:** Versionierte Skripte im Repo (`tools/dream/fixes/*.sh`), laufen mit `nice -n 19 ionice -c3`, Timeout, Protokoll im EventStore. Vor jedem Fix: Snapshot des Zustands. **Keine Shell auf Hosts außerhalb der Allowlist.**

### 3.5 SSD-Pflege und Read Disturb (Ergänzung 27.12.2026)

**Hintergrund:** Kais Erfahrung ([`docs/2026-12-27_ssd-read-disturb-fund.md`](../docs/2026-12-27_ssd-read-disturb-fund.md)) zeigt, dass häufiges Lesen großer Dateien (z.B. Sprachmodelle) die Lesegeschwindigkeit deutlich reduzieren kann. Ein Modell (132 GB) wurde ~100 mal komplett gelesen → Lesegeschwindigkeit sank von 5,8 GB/s auf 2,3 GB/s. Nach dem Neuschreiben: wieder 5,8 GB/s.

**Stand 28.12.2026 — was von der Tabelle unten gilt (Beleg: [ADR-0173](../docs/adr/0173-abzug-der-hosts-eine-sonde-feste-reihen-kein-eingang.md) §4):**

- **Lesemuster fällt weg.** `atime` zählt keine Lesevorgänge (`relatime`: höchstens einer je Tag, `noatime`: keiner). „> 50 je Woche“ ist damit nicht messbar. Gemessen wird das Symptom selbst: die Lesegeschwindigkeit je Datei.
- **Langsam** ist eine Datei, die zweimal hintereinander (Abstand ein Tag) mehr als 30 % unter ihrer besten Messung seit dem letzten Schreiben **oder** unter der schnellsten anderen großen Datei desselben Einhängepunkts liegt. Der zweite Vergleich findet auch Dateien, die vor der ersten Messung schon langsam waren.
- **Refresh nie mit nacktem `cp`:** Auf btrfs und XFS legt `cp` seit coreutils 9 einen Reflink an — die neue Datei zeigt auf dieselben alten Zellen, es wird nichts neu geschrieben. Nötig ist `cp --reflink=never`, dazu freier Platz in Dateigröße, keine offenen Handles und ein Prüfsummenvergleich vor dem Umbenennen.

**Prüfreihe „SSD-Pflege" (ursprünglicher Entwurf):**

| Kriterium | Messung | Schwelle | Aktion |
|---|---|---|---|
| **Lesemuster** | `atime`/`relatime` großer Dateien (> 10 GB) | > 50 vollständige Lesevorgänge/Woche | Alarm + Vorschlag Refresh |
| **Lesegeschwindigkeit** | Regelmäßiger Test (`fio` oder `hdparm -t`) auf repräsentativer Datei | Dekgradation > 30% über 30 Tage | Alarm + Vorschlag Refresh |
| **SMART-Werte** | `smartctl -a` (falls verfügbar) | `Wear_Leveling_Count` > 80%, `Media_Wearout_Indicator` < 10% | Alarm |
| **Modell-Dateien** | Verzeichnis-Scan für `.gguf`, `.safetensors`, `.bin` > 10 GB | Letzter Refresh > 60 Tage + häufiges Lesen | Vorschlag Refresh |

**Maßnahmen:**

1. **Alarm:** „Datei X wird häufig gelesen (Y Mal/Woche), Lesegeschwindigkeit könnte sinken (aktuell Z GB/s, vor 30 Tagen W GB/s)"
2. **Vorschlag:** „Datei neu schreiben (Refresh) für optimale Lesegeschwindigkeit"
3. **Automatisierung (mit Freigabe):**
   - Gelegentliches Neuschreiben großer, häufig gelesener Dateien
   - Takt: alle 30-60 Tage (konfigurierbar)
   - Ausführung: `cp --reflink=never --preserve=all <datei> <datei>.tmp`, Prüfsummen vergleichen, dann `mv` (atomar)
   - Zeitfenster: nachts (Traumzyklus), `nice -n 19 ionice -c3`
   - Protokoll: EventStore-Eintrag mit Vorher/Nachher-Messung

**Beobachtung:**

- **Kais SSD:** Im Auge behalten, Daten sammeln (Lesegeschwindigkeit über Zeit)
- **Andere Hosts:** SMART-Werte und Lesemuster beobachten
- **Dokumentation:** Welche Dateien auf welcher SSD, Lesemuster, Wartungsintervall

**Offene Fragen:**

1. Wie stark belastet Read Disturb die SSD langfristig?
2. Gibt es SSDs, die besser damit umgehen (Enterprise-SSDs mit besserem Wear-Leveling)?
3. Wann wird eine SSD defekt durch Read Disturb (vermutlich sehr viel später als durch Write-Cycles)?

**Umsetzung:**

- **T110.21 (neu):** Sammler für SSD-Lesemuster und Lesegeschwindigkeit (nach T110.10)
- **T110.22 (neu):** Prüfreihe „SSD-Pflege" im Traumzyklus (nach T110.10)
- **T110.23 (neu):** Refresh-Automatisierung mit Freigabe (nach T110.11)

### 3.6 A2A und Agenten-Regeln
- Kommunikation der Agenten läuft über den **Agent-Bus** (`:18799`), nicht über gemeinsame Dateisysteme (Vault `Migrationsplan` §2). Zeratul (Hermes, omarchy) kennt alle Hosts; Kerrigan/Nemesis kennen omarchy nicht.
- Vault `60_agents/NETZ-REGELN.md`: Tabelle Agent ↔ Host ↔ Arbeitsverzeichnis ↔ Schreibziel ↔ Verbote ↔ Backup. Das Feature liest sie für Seite „Agenten“ (nur Anzeige).
- Kein Modell-Download durch Agenten ohne Freigabe: **keine technische Sperre** in diesem Epic (P97-adjacent), aber der Traumzyklus meldet HF-/Ollama-Wachstum > 10 GB/Woche als Alarm.

### 3.7 Sicherheit
- Cockpit nur im Tailnet (Hub-Auth vorhanden), kein Funnel.
- Sammler ohne root; SMART: `smartd`-Export oder eine sudo-Regel nur `smartctl -a` (Jan entscheidet; bis dahin „keine Berechtigung“ als Wert).
- Agenten-Zugriff aufs NAS nur via Vermittler-Regeln; Repo-Passwörter nie im Hub-Prozess.
- Dream-Fixes sind destruktiv nur in der `/tmp`-Allowlist; alles andere Freigabe.

## 4. Aufgaben (Checkliste)

**M1 — Sichtbarkeit (2–3 Wochen; Start nach P101-M1 und P106-Landung für `hostmetrics`)**
- [x] **T110.1** P81-Punkte prüfen: `fs:`-Keys liefern Bytes → `used_pct` je Mount im `hostmetrics`-Feature ergänzen (Contract + Test). **K1** Geprüft 28.12.2026: `fs:<mount>:used_percent` liefert P81 bereits (`hostmetrics/application/filesystems.ts`, Tests `collector.test.ts` und `ssh-host.test.ts`); `hostmetrics-messwert.ts` liest ihn seit [PR #1363](https://github.com/securesight-ai/AncientVoid/pull/1363), `GET /api/netz/state` zeigt ihn seit [PR #1914](https://github.com/securesight-ai/AncientVoid/pull/1914).
- [x] **T110.2** ADR „Netz-Zustand: Schwellen, Soll/Ist, Ruhe“ als [ADR-0154](../docs/adr/0154-netz-zustand-schwellen-soll-ist-ruhe.md) (Status vorgeschlagen bis zur Abnahme am Epic-Ende). **K2** Umgesetzt 16.12.2026: [PR #1363](https://github.com/securesight-ai/AncientVoid/pull/1363).
- [ ] **T110.3** Sammler „Dienste“: read-only `systemctl`/`docker ps`/`ss` je Host über vorhandene Proben; für NAS `command=`-Erweiterung nur, wenn ADR-0117 es erlaubt, sonst Textfile. **K3** Teilumsetzung 28.12.2026: [PR #1914](https://github.com/securesight-ai/AncientVoid/pull/1914) — eigene Sonde `scripts/netz-probe.sh` mit festem Kommando je Schlüssel statt Erweiterung der P81-Sonde ([ADR-0173](../docs/adr/0173-abzug-der-hosts-eine-sonde-feste-reihen-kein-eingang.md)); `GET /api/netz/dienste`, Alarme `service_failed`, `service_drift`, `raid_degraded`. Offen: Roll-out der Sonde auf den Hosts ohne Hub (T110.19) und die Abzüge der Hosts mit eigenem Hub (Peers).
- [ ] **T110.4** Sammler „Backups“: Stempel-Dateien, Restic via Vermittler (P97-Regel), Dump-Daten. **K4** Teilumsetzung 28.12.2026: [PR #1922](https://github.com/securesight-ai/AncientVoid/pull/1922) — Stempel aus `~/.config/ancientvoid/netz-stempel` (Zeit, Größe, Inhalt nur bis 1 KB — ein Dump ist ein Archiv), Restic über `netz.restic[]` als festes Kommando ohne Shell (das Repo-Passwort bleibt außerhalb des Hub-Prozesses); `backup_stale` greift damit über echte Stempel. Offen: Roll-out — Stempel-Listen, Vermittler-Regel und Repos (T110.19).
- [ ] **T110.5** Sammler „Datenbanken“ und Prometheus-Targets hivemind/evox2/NAS; Grafana-Ordner „Netz“. **K5**
- [ ] **T110.6** `datenorte.yaml`-Format + Build aus Vault-SSOT; Soll für omarchy/hivemind/evox2/NAS im Repo. **K6** Teilumsetzung 28.12.2026: [PR #1923](https://github.com/securesight-ai/AncientVoid/pull/1923) — Vertrag `NetzDatenorte`, `datenorte.yaml` im Repo als Seed mit den vier Hosts (ohne Erwartungen), Build `scripts/netz-datenorte-build.ts` aus dem ```datenorte-Block der Vault-Beilage (`--check` meldet „Soll veraltet“), `GET /api/netz/datenorte?klasse=` (AC-P110-2, Menschenfläche). Der Build liegt unter `scripts/` statt `tools/netz/`, wo die Werkzeuge des Repos liegen. Offen: die Beilage im Vault-SSOT mit Dienste, Backups und Datenorten (T110.19). Ergänzt 28.12.2026: `netz.sollDatei` lädt eine Soll-Datei außerhalb des Repos; das Repo ist öffentlich, private Hosts und Pfade gehören nicht hinein.
- [ ] **T110.7** Feature `netz`: `state`, Alarmerzeugung, `approvals`-Anbindung; Routen mit Tests. **K7** Teilumsetzung 16.12.2026: Vertrag `NetzStateReport`, vier Schichten, `GET /api/netz/state` mit Tests ([PR #1363](https://github.com/securesight-ai/AncientVoid/pull/1363)). Nachgezogen 28.12.2026: Alarme aus dem Abzug und `GET /api/netz/dienste` ([PR #1914](https://github.com/securesight-ai/AncientVoid/pull/1914)), Stempel-Sammler ([PR #1922](https://github.com/securesight-ai/AncientVoid/pull/1922)), Soll aus T110.6 und `GET /api/netz/datenorte` ([PR #1923](https://github.com/securesight-ai/AncientVoid/pull/1923)), Hosts mit eigenem Hub: `GET /api/netz/abzug`, beim Lesen zusammengeführt ([PR #1929](https://github.com/securesight-ai/AncientVoid/pull/1929)). Offen: Anbindung an `approvals` (T110.12).
- [ ] **T110.8** PWA-Seite „Netz“: Übersicht, Hardware, Dienste, Backups, Datenorte (erste fünf), Filter nach P66, Verlinkung Vault. **K8** Umgesetzt 28.12.2026: [PR #1938](https://github.com/securesight-ai/AncientVoid/pull/1938) — Feature `netz` in vier Schichten, fünf Reiter im Hash (ADR-0147), Host-Filter nach P66, „Warum“-Link in die Vault-Notiz des Hosts; `warumd` je Host und `raid[]` in der Dienste-Liste kamen additiv in den Vertrag. Offen: SMART-Werte im Reiter Hardware (T110.21).
- [ ] **T110.9** E2E `netz-cockpit.spec.ts`: vier synthetic Hosts, ein voller Disk, ein toter Backup-Stempel → Ampel rot, Filter, Link. **K9** Umgesetzt 28.12.2026: [PR #1938](https://github.com/securesight-ai/AncientVoid/pull/1938) — läuft am Handy und am PC; die Berichte sind gestellt, weil der Test-Hub keinen Netz-Sammler hat.

**M2 — Traumzyklus (3–4 Wochen)**
- [ ] **T110.10** Prüfreihen 1–5 (Disk, tote Dateien, Dienste, Logs, Backups) als lesende Skripte; Report-Format. **K10** Teilumsetzung 28.12.2026: `GET /api/netz/traum` (nur Menschen) rechnet die Befunde der Reihen Disk, tote Dateien, Dienste, Logs, Backups und SSD aus den Alarmen und der nächtlichen Sonden-Reihe, die der Hub jetzt täglich auf seinem eigenen Host liest; liest nur und führt nichts aus. Offen: Nachtlauf auf Hosts ohne Hub und Peers, fester Takt 04:00, Report als Datei (T110.13).
- [ ] **T110.11** Fix-Allowlist + Ausführungsrahmen (nice, Timeout, Protokoll, Snapshot); Fixes versioniert. **K11** Umgesetzt 28.12.2026 ([ADR-0175](../docs/adr/0175-traumzyklus-freigaben-je-lauf-allowlist-ab-werk-aus.md)): geschlossene Fix-Menge, `nice`/`ionice`, Frist, Protokoll, Skripte unter `scripts/dream/`; die Allowlist ist ab Werk aus (`netz.traum.autofix`). Offen: Roll-out (T110.19).
- [x] **T110.12** `approvals`-Freigaben mit Plan (Befehl, Rückweg, Risiko); Push nur bei `crit`. **K12** Freigaben umgesetzt 28.12.2026: Aktion `netz.fix` je Lauf unter `traum-<Datum>`, Ausführung nach dem Ja. Push bei `crit` umgesetzt 28.12.2026: Meldung `netz.crit`, jeder Befund einmal (`netz_gemeldet`), Ziel `#/netz`.
- [ ] **T110.13** Report → Vault `50_journal/traeume/` über den Server-Weg (Commit-Regel). **K13** Teilumsetzung 28.12.2026: `netz.traum.berichtOrdner` bekommt je Lauf `<Datum>.md`; der Hub committet nicht. Offen: Ordner im Vault einstellen und den Commit-Weg festlegen (T110.19).
- [ ] **T110.14** Seiten „Agenten", „Workflows", „Datenbanken", „Sicherheit", „Träume". **K14** Teilumsetzung 28.12.2026: Reiter „Träume“ (Befunde, Protokoll, Weg zu den Freigaben). Offen: „Agenten“, „Workflows“, „Datenbanken“, „Sicherheit“ — dafür erhebt der Hub noch keine Daten.
- [x] **T110.15** Historien-Test: Inventur-Funde vom 01.12. zurückgerechnet (AC-P110-6). **K15** Umgesetzt 28.12.2026: `traum-historie.test.ts` rechnet die vier Funde zurück; „ohne zweite Kopie“ sind Datenorte der Soll-Datei ohne `backup` (ohne Klasse `kalt`). Die Seed-Datei im Repo führt noch keine Datenorte (T110.6).
- [ ] **T110.21** Sammler für SSD-Lesemuster und Lesegeschwindigkeit (`atime`-Scan, `fio`/`hdparm`-Test, SMART-Werte). **K21** *(neu 27.12.2026, nach Kais SSD-Fund)* Teilumsetzung 28.12.2026: Der Hub misst auf seinem eigenen Host einmal am Tag die Lesegeschwindigkeit großer Modell-Dateien (vier Stichproben mit `dd iflag=direct`, auch Hugging-Face- und Ollama-Blobs ohne Endung), Verlauf 90 Tage, Alarm `read_slow` (warn) im Cockpit. `atime` und `fio` entfallen (§3.5). Offen: SMART-Werte, Hosts ohne eigenen Hub und Peers.
- [ ] **T110.22** Prüfreihe „SSD-Pflege" im Traumzyklus: Lesemuster großer Dateien, Lesegeschwindigkeits-Degradation, SMART-Werte. **K22** *(neu 27.12.2026)*
- [ ] **T110.23** Refresh-Automatisierung mit Freigabe: Neuschreiben großer, häufig gelesener Dateien (`.gguf`, `.safetensors`, `.bin` > 10 GB). **K23** *(neu 27.12.2026)* Teilumsetzung 28.12.2026: `scripts/dream/ssd-refresh.sh <datei>` schreibt eine Datei sicher neu (ohne Reflink, Byte-Vergleich, verweigert bei offener Datei, hartem Verweis oder Platzmangel; Tests `ssd-refresh.test.ts`), von Hand aufrufbar. Offen: Start über eine Freigabe (T110.12) und Eintrag des Laufs im Protokoll.

**M3 — Drift und Robustheit (2–3 Wochen)**
- [x] **T110.16** Prüfreihe Konfig-Drift (Ports ↔ Soll, fstab, Unit-Pfade, Cron → Skript). **K16** Umgesetzt 28.12.2026 für den Host des Hubs: Reihe „drift“ (fstab-Ziel nicht eingehängt), Cron und Unit-Pfade über „fehlkonfig“; Ports ↔ Soll meldet der Alarm `service_drift` (T110.7). Offen: Hosts ohne Hub und Peers (T110.10).
- [x] **T110.17** Prüfreihe Fehlkonfiguration (Timer ohne ExecStart, Unit-Referenzen auf fehlende Pfade). **K17** Umgesetzt 28.12.2026: Sonden-Abschnitt `fehlkonfig` — Timer ohne Ziel-Unit, eingeschaltete Units mit fehlender ExecStart-Datei, Cron-Zeilen ins Leere; was hinter gesperrten Ordnern liegt, gilt als unbekannt. Offen: Hosts ohne Hub und Peers.
- [x] **T110.18** `docs/netz-cockpit.md` (How-to: Host aufnehmen, Soll pflegen, Freigabe erteilen, Rückbau) + Guide-Eintrag. **K18** Umgesetzt 28.12.2026: [docs/netz-cockpit.md](../docs/netz-cockpit.md), Verweis im Guide und Eintrag in `docs/uebersicht.md`.
- [ ] **T110.19** Roll-out: Home-Hub zuerst, ein Peer, NAS-Zeile; Nachtdurchlauf beobachten (3 Nächte). **K19** Der Teil, der jetzt schon ansteht — Sonde auf den Hosts ohne Hub, Stempel-Listen, Restic über Vermittler-Regel, Soll aus dem Vault-SSOT —, ist Menschenarbeit und liegt in EPIC-P000 als T000.87; der Rest folgt mit den weiteren Aufgaben. Vorbereitet 28.12.2026: Der Hub legt die Automation „Netz: Nachtlauf beobachten“ pausiert an; offen sind Ausrollen, Aktivieren und drei beobachtete Nächte.
- [ ] **T110.20** Abschluss-Gate: Nightly grün, alle E2E-Shards, AC-P110-1 bis -8 belegt. **K20**

## 5. Acceptance Criteria (AC-P110-k)

- **AC-P110-1:** Übersicht zeigt für omarchy, hivemind, evox2, NAS je Disk-Belegung, Swap, Backup-Letztstand; ein Mount ≥ 80 % ist gelb, ≥ 90 % rot, mit „seit wann“.
- **AC-P110-2:** `GET /api/netz/datenorte?klasse=kalt` liefert maschinenlesbar Pfad, Zugriffsweg, Backup-Pfad, letzten Erfolg — aus `datenorte.yaml` × Ist.
- **AC-P110-3:** Dienste-Seite listet je Host Units/Container mit Laufzeit, Beschreibung aus Soll, RAM/CPU; Soll-Ist-Abweichung ist ein Alarm.
- **AC-P110-4:** Backups-Seite zeigt für jeden Pfad den letzten Erfolg; ein Stempel älter als 2 × Takt ist rot. Die beiden Vault-Skripte erscheinen mit heutigem Stand.
- **AC-P110-5:** Ein Dream-Lauf schreibt `50_journal/traeume/<datum>.md` und legt für jeden nicht-allowlisteten Fund eine `approvals`-Freigabe mit Plan an; kein Fix außerhalb der Allowlist wurde ausgeführt (EventStore-Protokoll).
- **AC-P110-6:** Historien-Test: mit den Daten vom 01.12. meldet der Lauf leere tgz-Snapshots (128 B), rsync-23 (Snapshot-Stempel 02.09.), Root 96 %, `/srv/securesight.ai` ohne zweite Kopie.
- **AC-P110-7:** Kein Sammler braucht root; wo SMART nicht lesbar ist, steht „keine Berechtigung“ statt 0. Keine Eingabe aus der PWA erreicht eine Shell.
- **AC-P110-8:** Alertmanager und Hub alarmieren dieselbe Regel nicht doppelt (eine Quelle, in ADR-0154 festgehalten).
- **AC-P110-9 (neu 27.12.2026):** Traumzyklus erkennt große Dateien (> 10 GB), die häufig gelesen werden (> 50 vollständige Lesevorgänge/Woche), und schlägt Refresh vor. Lesegeschwindigkeits-Degradation > 30% über 30 Tage ist ein Alarm. Ein Refresh (Neuschreiben) mit Freigabe stellt die Lesegeschwindigkeit wieder her (gemessen vor/nach).

Störfall-Bedingungen je Premortem-Punkt (nachgetragen 28.12.2026 nach [Störfall-Kriterien](../docs/stoerfall-kriterien.md); die oberen ACs bleiben, wie freigegeben):

- **AC-P110-10:** Wenn eine Kennzahl des Netzes ein zweites Mal als eigene Fläche oder eigene Alarmregel entstehen soll, dann muss es dabei bleiben, dass nur der Hub bewertet und Grafana Archiv ist. (← PM110-1). Beweis: Review gegen „In/Out“ (§2), [ADR-0154](../docs/adr/0154-netz-zustand-schwellen-soll-ist-ruhe.md) §1.
- **AC-P110-11:** Wenn ein Schlüssel der Netz-Sonde ein Kommando gereicht bekommt (`SSH_ORIGINAL_COMMAND`), dann muss die Sonde es nicht ausführen: kein Argument, kein Lesen von der Tastatur, kein Schreiben (← PM110-2). Beweis: `apps/hub/test/features/netz/abzug.test.ts` („nimmt keine Eingaben an und schreibt nichts“).
- **AC-P110-12:** Wenn ein Fund des Traumzyklus außerhalb der Allowlist einen Fix verlangt, dann muss der Lauf nur eine Freigabe mit Plan anlegen und nichts ausführen (← PM110-3). Beweis: Test des Traumlaufers (T110.12); AC-P110-5.
- **AC-P110-13:** Wenn im Netz Regeln auf `crit` stehen, dann muss der Push nur diese nennen und der Tagesbericht eine Datei sein (ADR-0154 §3) (← PM110-4). Beweis: Test der Push-Regel (T110.12).
- **AC-P110-14:** Wenn das Vault-SSOT vom Stand der Soll-Datei im Repo abweicht, dann muss `npm run netz:soll -- --check` mit 1 enden („Soll veraltet“) und nichts schreiben (← PM110-5). Beweis: `apps/hub/test/features/netz/datenorte.test.ts`.
- **AC-P110-15:** Wenn Netz-Code in eine falsche Schicht wandert (`shared/`, Adapter mit Hub-Internas), dann muss der Wächter rot werden (`check:arch`, `check:architektur`) und nicht erst ein Review auffallen (← PM110-6). Beweis: beide Guards im `verify`-Job, `features/netz` unter den geprüften Pfaden.
- **AC-P110-16:** Wenn ein Bericht die Obergrenzen übersteigt (Hosts, Dienste je Host), dann muss die Route abschneiden und `truncated` nennen (← PM110-7). Beweis: `apps/hub/test/features/netz/dienste.test.ts`.
- **AC-P110-17:** Wenn ein Host mit eigenem Hub nicht antwortet oder eine alte Fassung spricht, dann muss der Bericht seinen letzten Abzug mit der Meldung zeigen, warum er nicht aktuell ist — nie ohne Meldung, nie als „noch kein Abzug“ (← PM110-7). Beweis: `apps/hub/test/features/netz/peer-abzug.test.ts`.
- **AC-P110-18:** Wenn ein Host nur beobachtet werden darf (evox2), dann darf der Hub dort nichts verändern: Die Sonde schreibt nichts, und die Fix-Allowlist enthält keinen Fix für diesen Host (← PM110-8). Beweis: `apps/hub/test/features/netz/abzug.test.ts` (schreibt nichts); Review der Allowlist in T110.11.
- **AC-P110-19:** Wenn ein Restic-Repo ein Passwort verlangt, dann muss es außerhalb des Hub-Prozesses bleiben: Das Kommando steht fest in `netz.restic[]` als Argumentliste ohne Shell, und die Config hat kein Feld für ein Passwort (← PM110-9). Beweis: `apps/hub/test/features/netz/restic.test.ts`; Config-Schema `netz.restic[]`.

## 6. Premortem

| Failure-Modus | Mitigation |
|---|---|
| PM110-1 Drittes Cockpit entsteht doch (Team baut eigenen Scraper) | „In/Out“ hier festgeschrieben; ADR-0154; Grafana nur Archiv; Leitstand bleibt P103 |
| PM110-2 Sammler wird SSH-Scraping mit freiwilligen Kommandos | ADR-0117: `command=`/`restrict`, feste Kommandos, T110.3 prüft bestehende Keys |
| PM110-3 Traumzyklus löscht etwas Wichtiges | Allowlist nur `/tmp`-Muster ohne offene Handles; Snapshot vorher; Freigabe für alles andere; EventStore-Protokoll |
| PM110-4 Report flutet Jan | Push nur `crit`; Tagesbericht als Datei; Budget in ADR-0154 |
| PM110-5 Soll-Datei veraltet (Vault-SSOT ändert sich) | Build aus SSOT im Nightly, Abweichung „Soll veraltet“ als eigener Alarm; MR statt Handedit |
| PM110-6 Kollision mit P101/P106 (Feature wird vor dem Umzug gebaut) | M1 startet erst nach P106-Landung für `hostmetrics`; `netz` entsteht direkt in der Zielschicht |
| PM110-7 Zentrale Auswertung wird Flaschenhals | REST mit Obergrenze, Ruhe-Pause (ADR-0117 „Ruhe“), Peer-Zusammenführung wie P81 |
| PM110-8 evox2 wird verändert | Sammler read-only, Hinweis „securesight führt aus“, kein Fix-Skript für evox2 in M2/M3 |
| PM110-9 Backup-Passwort landet im Hub | Vermittler-Regel (P97), Hub bekommt nur URL des Vermittlers, nie das Passwort |

## 7. Definition of Done

Alle AC belegt (Nightly-Run-Link), E2E grün, ADR-0154 abgenommen, `docs/netz-cockpit.md` im Guide-Inventar, Roll-out auf Home-Hub + ein Peer + NAS, drei Nächte Traumzyklus mit Protokoll ohne Fehlalarm, Vault-SSOT und Root-.md der Hosts verweisen auf `#/netz`.
