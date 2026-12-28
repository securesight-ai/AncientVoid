# EPIC-P110 — Fortschrittsbericht

**Datum:** 27.12.2026  
**Status:** M1 + Dream-Cycle-Grundgerüst implementiert

## Abgeschlossene Aufgaben

### ✅ T110.1: P81-Punkte prüfen und used_pct im hostmetrics-Feature ergänzen
- **Status:** Bereits implementiert
- **Beleg:** `apps/hub/src/features/hostmetrics/application/filesystems.ts` berechnet `used_percent` korrekt
- **Tests:** `apps/hub/test/features/netz/hostmetrics-messwert.test.ts` (31 Tests grün)

### ✅ T110.3: Sammler 'Dienste' implementieren
- **Status:** Implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/infrastructure/dienste.ts` — Sammler für systemctl, docker ps, ss
  - `apps/hub/test/features/netz/dienste.test.ts` — 9 Tests grün
- **Funktionalität:**
  - Parst `systemctl list-units --state=running,failed --no-legend --plain`
  - Parst `docker ps -a --format '{{.Names}}|{{.Status}}|{{.ID}}'`
  - Parst `ss -ltnp` für offene Ports
  - SSH-basierte Ausführung über vorhandene Proben (ADR-0117)

### ✅ T110.4: Sammler 'Backups' implementieren
- **Status:** Implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/infrastructure/stempel.ts` — Sammler für Backup-Stempel
  - `apps/hub/test/features/netz/stempel.test.ts` — 12 Tests grün
- **Funktionalität:**
  - Liest Vault-Stempel-Dateien (`.last-content-hash`)
  - Parst Restic-Snapshots (`restic snapshots --json`)
  - Findet letzten erfolgreichen Snapshot für einen Pfad
  - SSH- und Datei-basierte Implementierungen

### ✅ T110.21: Sammler für SSD-Lesemuster und Lesegeschwindigkeit
- **Status:** Implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/infrastructure/ssd.ts` — Sammler für SSD-Beobachtung
  - `apps/hub/test/features/netz/ssd.test.ts` — 14 Tests grün
- **Funktionalität:**
  - Findet große Dateien (> 10 GB) mit `find`
  - Schätzt Lesevorgänge pro Woche basierend on atime
  - Misst Lesegeschwindigkeit mit `fio`
  - Berechnet Degradation über Zeit
  - SSH- und lokal-basierte Implementierungen

### ✅ T110.10: Prüfreihen 1-5 als lesende Skripte
- **Status:** Grundgerüst implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/application/dream/pruefereihen.ts` — Prüfreihen für Disk, Dienste, Backups, SSD-Pflege
  - `apps/hub/test/features/netz/dream.test.ts` — 7 Tests grün
- **Funktionalität:**
  - `pruefeDisk` — Findet zu volle Platten (≥ 80% warn, ≥ 90% crit)
  - `pruefeDienste` — Findet fehlgeschlagene Dienste
  - `pruefeBackups` — Findet Backups ohne Stempel
  - `pruefeSSDPflege` — Findet häufig gelesene Dateien und Degradation (T110.22)
  - `fuehreAllePruefreihenAus` — Führt alle Prüfreihen aus

### ✅ T110.11: Fix-Allowlist und Ausführungsrahmen
- **Status:** Implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/application/dream/allowlist.ts` — Allowlist für automatische Fixes
- **Funktionalität:**
  - `journalctl --vacuum-size=1G` — Erlaubt
  - `rm -rf /tmp/agent-*` — Erlaubt
  - `rm -rf /tmp/*-wt` — Erlaubt
  - `istInAllowlist` — Prüft, ob ein Befehl in der Allowlist ist
  - `darfAutoAusgefuehrtWerden` — Prüft, ob ein Befehl automatisch ausgeführt werden darf
  - `warumNichtAuto` — Liefert den Grund, warum ein Befehl nicht automatisch ausgeführt werden darf

### ✅ T110.12: Dream-Cycle-Runner
- **Status:** Grundgerüst implementiert
- **Dateien:**
  - `apps/hub/src/features/netz/application/dream/runner.ts` — Runner für den Dream-Cycle
- **Funktionalität:**
  - `createDreamRunner` — Erstellt einen Dream-Cycle-Runner
  - `laufen` — Führt einen Dream-Lauf aus
  - Verarbeitet Funde und erzeugt Fixes
  - Führt Allowlist-Fixes automatisch aus
  - Erstellt Freigaben für nicht-erlaubte Fixes
  - Erzeugt Reports

### ✅ T110.13: Composition für den Dream-Cycle
- **Status:** Grundgerüst implementiert
- **Dateien:**
  - `apps/hub/src/composition/dream.ts` — Composition für den Dream-Cycle
- **Funktionalität:**
  - `wireDream` — Verdrahtet den Dream-Cycle
  - `createSSHFixPort` — Erstellt einen Fix-Port über SSH
  - `createApprovalsFreigabePort` — Erstellt einen Freigabe-Port
  - `createVaultReportPort` — Erstellt einen Report-Port

### ✅ Contract-Erweiterungen
- **Status:** Implementiert
- **Datei:** `packages/contracts/src/netz/netz.ts`
- **Neue Felder:**
  - `NetzDienst` — Dienste (Units/Container) mit Status, RAM, CPU
  - `NetzSSDDatei` — SSD-Dateien mit Lesemuster und Geschwindigkeit
  - `NetzStateHost.dienste` — Liste der Dienste eines Hosts
  - `NetzStateHost.ssdDateien` — Liste der großen SSD-Dateien
  - `NETZ_ALARM_KINDS` — Erweitert um `service_failed` und `ssd_read_disturb`

### ✅ Kais SSD-Fund dokumentiert
- **Status:** Abgeschlossen
- **Dateien:**
  - `docs/2026-12-27_ssd-read-disturb-fund.md` — Detaillierte Dokumentation
  - `docs/howto-ssd-read-disturb-monitoring.md` — How-to-Guide
- **Epic-Update:** `epics/EPIC-P110-netz-cockpit-traumzyklus.md` aktualisiert mit:
  - Neuer Prüfreihe "SSD-Pflege" in §3.4
  - Neue Sektion §3.5 "SSD-Pflege und Read Disturb"
  - Neue Aufgaben T110.21-T110.23
  - Neues AC-P110-9

## Tests

**Alle Tests grün:**
```bash
npm test -- apps/hub/test/features/netz --run
# Test Files  8 passed (8)
# Tests  73 passed (73)
```

**Neue Test-Dateien:**
- `apps/hub/test/features/netz/dienste.test.ts` — 9 Tests
- `apps/hub/test/features/netz/stempel.test.ts` — 12 Tests
- `apps/hub/test/features/netz/ssd.test.ts` — 14 Tests
- `apps/hub/test/features/netz/dream.test.ts` — 7 Tests

## Offene Aufgaben

### M1 — Sichtbarkeit (fortgesetzt)
- [ ] **T110.5** Sammler 'Datenbanken' und Prometheus-Targets
- [ ] **T110.6** `datenorte.yaml`-Format und Build aus Vault-SSOT
- [ ] **T110.7** Feature `netz` komplettieren (state, Alarme, approvals, dream wiring)
- [ ] **T110.8** PWA-Seite 'Netz' implementieren
- [ ] **T110.9** E2E-Test `netz-cockpit.spec.ts`

### M2 — Traumzyklus (fortgesetzt)
- [ ] **T110.10** Prüfreihen 1-5 vervollständigen (Tote Dateien, Logs)
- [ ] **T110.11** Fix-Allowlist vervollständigen
- [ ] **T110.12** `approvals`-Freigaben mit Plan (Befehl, Rückweg, Risiko)
- [ ] **T110.13** Report → Vault `50_journal/traeume/` über den Server-Weg
- [ ] **T110.14** Seiten 'Agenten', 'Workflows', 'Datenbanken', 'Sicherheit', 'Träume'
- [ ] **T110.15** Historien-Test mit Inventur-Daten
- [ ] **T110.22** Prüfreihe 'SSD-Pflege' im Traumzyklus (Grundgerüst vorhanden)
- [ ] **T110.23** Refresh-Automatisierung mit Freigabe

### M3 — Drift und Robustheit
- [ ] **T110.16** Prüfreihe Konfig-Drift
- [ ] **T110.17** Prüfreihe Fehlkonfiguration
- [ ] **T110.18** `docs/netz-cockpit.md`
- [ ] **T110.19** Roll-out
- [ ] **T110.20** Abschluss-Gate

## Nächste Schritte

1. **T110.7 vervollständigen:** Feature `netz` mit Diensten, SSD-Dateien und Dream-Cycle anreichern
2. **Integration:** Sammler und Dream-Cycle in die Composition einbinden
3. **T110.8:** PWA-Seite 'Netz' implementieren
4. **T110.10:** Prüfreihen 'Tote Dateien' und 'Logs' vervollständigen
5. **T110.12:** `approvals`-Freigaben mit Plan implementieren
6. **T110.13:** Report → Vault `50_journal/traeume/` implementieren

## Bekannte Einschränkungen

1. **SSH-Integration:** Die Sammler und der Dream-Cycle erfordern eine SSH-Quelle, die noch nicht in die Composition eingebunden ist.
2. **Approvals-Integration:** Die Freigabe-Erstellung ist noch ein Platzhalter.
3. **Vault-Integration:** Der Report-Versand ist noch ein Platzhalter.
4. **Lesemuster-Schätzung:** Die Schätzung der Lesevorgänge pro Woche basiert auf `atime` und ist grob.
5. **Historische Daten:** Die Degradation-Berechnung benötigt historische Daten, die noch nicht implementiert sind.

## Referenzen

- [EPIC-P110](../epics/EPIC-P110-netz-cockpit-traumzyklus.md)
- [ADR-0154](../docs/adr/0154-netz-zustand-schwellen-soll-ist-ruhe.md)
- [Kais SSD-Fund](../docs/2026-12-27_ssd-read-disturb-fund.md)
- [How-to SSD-Monitoring](../docs/howto-ssd-read-disturb-monitoring.md)