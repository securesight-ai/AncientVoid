# EPIC-P110 — Netz-Cockpit und Traumzyklus: eine Wahrheit für Zustand, Datenorte und nächtliche Pflege

**Status:** Planungsentwurf vom Nutzer reviewt und **freigegeben am 09.12.2026** („P110 passt"); Umsetzung startet nach P106-Landung für `hostmetrics` · **Phase:** P110 · **Dauer:** M1 2–3 Agenten-Wochen, M2 3–4, M3 2–3 (grobe Schätzung) · **Abhängigkeit:** setzt [EPIC-P101](EPIC-P101-architektur-feature-schichten.md) (Feature-Schichten, Root/Feature-Wiring) und [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md) (`hostmetrics` zieht aus Core ins Feature-Backend — das neue Feature `netz` entsteht **nach** diesem Umzug, sonst doppelt verschoben); ergänzt [EPIC-P103](EPIC-P103-rahmen-a-leitstand.md) (Leitstand = Hub-Zustand; „Netz“ ist ein Werkzeug daneben, kein zweiter Leitstand); baut auf abgeschlossenem Grund: **P81** (Host-Metriken, ADR-0117, SSH-Probe, Verlauf), P34 (`ToolPane`), P66 (Filter-/Klapp-Zustand), `approvals`, `automations`. P30/P31 bleiben On hold und unberührt. **Tracker:** [#970](https://github.com/securesight-ai/AncientVoid/issues/970) ([`docs/issues.md`](../docs/issues.md)). Quelle: Vault `20_systems/network/Inventur-2026-12-Uebersicht.md` (Inventur 08./09.12.2026), PRD-Entwurf `arbeitsbaeume/netz-cockpit/docs/PRD.md`.

> **Nachtrag 16.12.2026 (EPIC-P113 — Plan-Korrektur vor Umsetzungsbeginn):** Drei
> Angaben dieses Entwurfs sind überholt und gelten in dieser Fassung: (1) Das Feature
> liegt nach ADR-0146 in `apps/hub/src/features/netz/` und `apps/pwa/src/features/netz/`,
> Verdrahtung in `apps/hub/src/composition/netz.ts`, Verträge in `packages/contracts/src/`;
> die unten genannten Pfade `apps/hub/src/modules/netz` und
> `packages/core/src/modules/netz` gibt es nicht mehr (siehe
> [`docs/howto-feature-anlegen.md`](../docs/howto-feature-anlegen.md)). (2) Das
> Netz-Zustand-ADR braucht eine freie Nummer: 0150 ist „Zugangswege: Passkey je
> Adresse“, 0151 ist für P111 vorgemerkt (von ADR-0152 referenziert) — nächster Kandidat
> 0154. (3) T110.1 ist umgesetzt; der Key heißt `fs:<mount>:used_percent`. Ohne
> Menschen-Gate umsetzbar sind T110.2, der Format-Teil von T110.6, T110.7 bis T110.9 und
> der Domänen-Teil von T110.10 bis T110.15; die Sammler, T110.19 und der Roll-out
> brauchen echte Hosts, Vault-Zugang und die Vermittler-Regel für restic.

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

- **Ausgabe:** Vault `50_journal/traeume/<datum>.md` (3 Sätze + Tabelle; Commits nur vom Server — Regel Vault-AGENTS), `approvals`-Einträge je Freigabe mit Plan (Befehl, Rückweg, Risiko), Push an Jan nur bei `crit`.
- **Fix-Ausführung:** Versionierte Skripte im Repo (`tools/dream/fixes/*.sh`), laufen mit `nice -n 19 ionice -c3`, Timeout, Protokoll im EventStore. Vor jedem Fix: Snapshot des Zustands. **Keine Shell auf Hosts außerhalb der Allowlist.**

### 3.5 A2A und Agenten-Regeln
- Kommunikation der Agenten läuft über den **Agent-Bus** (`:18799`), nicht über gemeinsame Dateisysteme (Vault `Migrationsplan` §2). Zeratul (Hermes, omarchy) kennt alle Hosts; Kerrigan/Nemesis kennen omarchy nicht.
- Vault `60_agents/NETZ-REGELN.md`: Tabelle Agent ↔ Host ↔ Arbeitsverzeichnis ↔ Schreibziel ↔ Verbote ↔ Backup. Das Feature liest sie für Seite „Agenten“ (nur Anzeige).
- Kein Modell-Download durch Agenten ohne Freigabe: **keine technische Sperre** in diesem Epic (P97-adjacent), aber der Traumzyklus meldet HF-/Ollama-Wachstum > 10 GB/Woche als Alarm.

### 3.6 Sicherheit
- Cockpit nur im Tailnet (Hub-Auth vorhanden), kein Funnel.
- Sammler ohne root; SMART: `smartd`-Export oder eine sudo-Regel nur `smartctl -a` (Jan entscheidet; bis dahin „keine Berechtigung“ als Wert).
- Agenten-Zugriff aufs NAS nur via Vermittler-Regeln; Repo-Passwörter nie im Hub-Prozess.
- Dream-Fixes sind destruktiv nur in der `/tmp`-Allowlist; alles andere Freigabe.

## 4. Aufgaben (Checkliste)

**M1 — Sichtbarkeit (2–3 Wochen; Start nach P101-M1 und P106-Landung für `hostmetrics`)**
- [x] **T110.1** P81-Punkte prüfen: `fs:`-Keys liefern Bytes → `used_pct` je Mount im `hostmetrics`-Feature ergänzen (Contract + Test). **K1** Umgesetzt; der Key heißt `fs:<mount>:used_percent` (`apps/hub/src/features/hostmetrics/application/filesystems.ts`), Tests in `collector.test.ts` und `ssh-host.test.ts`.
- [ ] **T110.2** ADR-0150 „Netz-Zustand: Schwellen, Soll/Ist, Ruhe“. **K2**
- [ ] **T110.3** Sammler „Dienste“: read-only `systemctl`/`docker ps`/`ss` je Host über vorhandene Proben; für NAS `command=`-Erweiterung nur, wenn ADR-0117 es erlaubt, sonst Textfile. **K3**
- [ ] **T110.4** Sammler „Backups“: Stempel-Dateien, Restic via Vermittler (P97-Regel), Dump-Daten. **K4**
- [ ] **T110.5** Sammler „Datenbanken“ und Prometheus-Targets hivemind/evox2/NAS; Grafana-Ordner „Netz“. **K5**
- [ ] **T110.6** `datenorte.yaml`-Format + Build aus Vault-SSOT; Soll für omarchy/hivemind/evox2/NAS im Repo. **K6**
- [ ] **T110.7** Feature `netz`: `state`, Alarmerzeugung, `approvals`-Anbindung; Routen mit Tests. **K7**
- [ ] **T110.8** PWA-Seite „Netz“: Übersicht, Hardware, Dienste, Backups, Datenorte (erste fünf), Filter nach P66, Verlinkung Vault. **K8**
- [ ] **T110.9** E2E `netz-cockpit.spec.ts`: vier synthetic Hosts, ein voller Disk, ein toter Backup-Stempel → Ampel rot, Filter, Link. **K9**

**M2 — Traumzyklus (3–4 Wochen)**
- [ ] **T110.10** Prüfreihen 1–5 (Disk, tote Dateien, Dienste, Logs, Backups) als lesende Skripte; Report-Format. **K10**
- [ ] **T110.11** Fix-Allowlist + Ausführungsrahmen (nice, Timeout, Protokoll, Snapshot); Fixes versioniert. **K11**
- [ ] **T110.12** `approvals`-Freigaben mit Plan (Befehl, Rückweg, Risiko); Push nur bei `crit`. **K12**
- [ ] **T110.13** Report → Vault `50_journal/traeume/` über den Server-Weg (Commit-Regel). **K13**
- [ ] **T110.14** Seiten „Agenten“, „Workflows“, „Datenbanken“, „Sicherheit“, „Träume“. **K14**
- [ ] **T110.15** Historien-Test: Inventur-Funde vom 01.12. zurückgerechnet (AC-P110-6). **K15**

**M3 — Drift und Robustheit (2–3 Wochen)**
- [ ] **T110.16** Prüfreihe Konfig-Drift (Ports ↔ Soll, fstab, Unit-Pfade, Cron → Skript). **K16**
- [ ] **T110.17** Prüfreihe Fehlkonfiguration (Timer ohne ExecStart, Unit-Referenzen auf fehlende Pfade). **K17**
- [ ] **T110.18** `docs/netz-cockpit.md` (How-to: Host aufnehmen, Soll pflegen, Freigabe erteilen, Rückbau) + Guide-Eintrag. **K18**
- [ ] **T110.19** Roll-out: Home-Hub zuerst, ein Peer, NAS-Zeile; Nachtdurchlauf beobachten (3 Nächte). **K19**
- [ ] **T110.20** Abschluss-Gate: Nightly grün, alle E2E-Shards, AC-P110-1 bis -8 belegt. **K20**

## 5. Acceptance Criteria (AC-P110-k)

- **AC-P110-1:** Übersicht zeigt für omarchy, hivemind, evox2, NAS je Disk-Belegung, Swap, Backup-Letztstand; ein Mount ≥ 80 % ist gelb, ≥ 90 % rot, mit „seit wann“.
- **AC-P110-2:** `GET /api/netz/datenorte?klasse=kalt` liefert maschinenlesbar Pfad, Zugriffsweg, Backup-Pfad, letzten Erfolg — aus `datenorte.yaml` × Ist.
- **AC-P110-3:** Dienste-Seite listet je Host Units/Container mit Laufzeit, Beschreibung aus Soll, RAM/CPU; Soll-Ist-Abweichung ist ein Alarm.
- **AC-P110-4:** Backups-Seite zeigt für jeden Pfad den letzten Erfolg; ein Stempel älter als 2 × Takt ist rot. Die beiden Vault-Skripte erscheinen mit heutigem Stand.
- **AC-P110-5:** Ein Dream-Lauf schreibt `50_journal/traeume/<datum>.md` und legt für jeden nicht-allowlisteten Fund eine `approvals`-Freigabe mit Plan an; kein Fix außerhalb der Allowlist wurde ausgeführt (EventStore-Protokoll).
- **AC-P110-6:** Historien-Test: mit den Daten vom 01.12. meldet der Lauf leere tgz-Snapshots (128 B), rsync-23 (Snapshot-Stempel 02.09.), Root 96 %, `/srv/securesight.ai` ohne zweite Kopie.
- **AC-P110-7:** Kein Sammler braucht root; wo SMART nicht lesbar ist, steht „keine Berechtigung“ statt 0. Keine Eingabe aus der PWA erreicht eine Shell.
- **AC-P110-8:** Alertmanager und Hub alarmieren dieselbe Regel nicht doppelt (eine Quelle, in ADR-0150 festgehalten).

## 6. Premortem

| Failure-Modus | Mitigation |
|---|---|
| Drittes Cockpit entsteht doch (Team baut eigenen Scraper) | „In/Out“ hier festgeschrieben; ADR-0150; Grafana nur Archiv; Leitstand bleibt P103 |
| Sammler wird SSH-Scraping mit freiwilligen Kommandos | ADR-0117: `command=`/`restrict`, feste Kommandos, T110.3 prüft bestehende Keys |
| Traumzyklus löscht etwas Wichtiges | Allowlist nur `/tmp`-Muster ohne offene Handles; Snapshot vorher; Freigabe für alles andere; EventStore-Protokoll |
| Report flutet Jan | Push nur `crit`; Tagesbericht als Datei; Budget in ADR-0150 |
| Soll-Datei veraltet (Vault-SSOT ändert sich) | Build aus SSOT im Nightly, Abweichung „Soll veraltet“ als eigener Alarm; MR statt Handedit |
| Kollision mit P101/P106 (Feature wird vor dem Umzug gebaut) | M1 startet erst nach P106-Landung für `hostmetrics`; `netz` entsteht direkt in der Zielschicht |
| Zentrale Auswertung wird Flaschenhals | REST mit Obergrenze, Ruhe-Pause (ADR-0117 „Ruhe“), Peer-Zusammenführung wie P81 |
| evox2 wird verändert | Sammler read-only, Hinweis „securesight führt aus“, kein Fix-Skript für evox2 in M2/M3 |
| Backup-Passwort landet im Hub | Vermittler-Regel (P97), Hub bekommt nur URL des Vermittlers, nie das Passwort |

## 7. Definition of Done

Alle AC belegt (Nightly-Run-Link), E2E grün, ADR-0150 abgenommen, `docs/netz-cockpit.md` im Guide-Inventar, Roll-out auf Home-Hub + ein Peer + NAS, drei Nächte Traumzyklus mit Protokoll ohne Fehlalarm, Vault-SSOT und Root-.md der Hosts verweisen auf `#/netz`.
