# EPIC-P121: Host-Grenz-Wächter (Alerting für Limit- und Überlast-Erkennung an allen angebundenen Geräten)

**Status:** Planungsentwurf · Umsetzung: gesperrt (wartet auf Nutzer-Review, beauftragt 2026-12-22) · **Phase:** P121 · **Dauer:** 2 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** keine harte; nutzt P81 (Host-Monitoring) und die Hub-Health-API. ADR-0117 („kein SSH-Scraping") bleibt verbindlich — siehe §3.5. · **Tracker:** [#2141](https://github.com/securesight-ai/AncientVoid/issues/2141)

## 1. Ziel

Der Hub ist der einzige Verbundpunkt von Jans Geräten und Servern (omarchy, evox2, bmax, hivemind/server, NAS, Tablets). Heute merkt man Überlastung erst, wenn Dienste hängen (Vorfall 21.12.2026: gpu-screen-recorder fraß 3 h ~90 % CPU, Load 24–40, AncientVoid-Hing — niemand bekam es mit). 

**Ziel:** Der Hub erkennt pro angebenem Host, wenn dieser in Limits läuft (RAM, Load, Disk, Swap, PSI) oder einzelne gebundene Dienste überlastet sind, und meldet proaktiv an den Nutzer (Telegram/Push), **bevor** Dienste sterben. Kein automatischer Eingriff (Nutzer-Regel: „jeder Nutzer muss das selbst wissen") — nur Beobachten, Bewerten, Melden.

## 2. Scope (In / Out)

**In:**
- Definition von Schwellenwerten pro Host (siehe §3.2, konfigurierbar, keine Null-Defaults — Regel „unbekannt ≠ 0")
- Ausbau der bestehenden P81-Host-Metrik-Pipeline (60-s-Takt) um Grenzwert-Auswertung
- Eskalationsstufen (Info / Warnung / Kritisch) mit Entprellung (Hysterese + Mindestdauer, §3.3)
- Zustellung: Hub-Notification-Kanal (Push/PWA) + Telegram (an Jans definierte Ziel-Gruppe/DM)
- Dashboard-Reiter (Netz-Cockpit-Anschluss, P110-Referenz) für aktuelle Grenzwert-Verletzungen je Host
- Incident-Journal (`data/incidents/`) mit Zeitstempel, Host, Metrik, Stufe, Dauer

**Out:**
- Automatische Remediation (Prozesse killen, Dienste neu starten) — bewusst außer Scope
- Business-Metriken (Trading-Signale, Modell-Kosten) — dafür existiert der ancient-fx-watchdog im Trading-Stack separat
- Agenten-Self-Limits (Sessions pro Hub) — Nutzer-Entscheidung 22.12.: bewusst NICHT gebaut

## 3. Design-Details

### 3.1 Metrik-Quellen
P81 liefert bereits `hostmetrics.db` pro Hub-Host. Der Alerting-Evaluator liest als Read-Model (kein zweites Erfassen — Regel: abgeleitete Daten bleiben Read-Model über den Quellen). Für Hosts ohne Hub-Agent bleibt der bestehende SSH-Probe-Anschluss (NAS-Pattern) unverändert.

### 3.2 Schwellenwerte (Defaults, pro Host überschreibbar)
- Load5 > 1.5 × CPU-Kerne, anhaltend > 2 min → Warnung; > 2.5 × Kerne → Kritisch
- RAM verfügbar < 1 GB (omarchy: 31 GB total) → Warnung; < 512 MB → Kritisch
- Swap benutzt > 60 % des zram-Gesamts → Warnung
- Root-Disk > 92 % → Warnung; > 97 % → Kritisch (Vorfall root 98 % Nov/Dez 2026)
- Memory-PSI some avg60 > 20 % anhaltend → Warnung
- Dienst-Health (bekannte Ports aus der Hub-Konfiguration) failed 2× hintereinander → Kritisch (gleiche 2-Fehler-Entprellung wie av-watchdog — bewährtes Muster)

### 3.3 Eskalations-Logik
- Hysterese: Warnung gelöst erst, wenn Metrik 10 % unter Schwellwert zurückfällt
- Mindestdauer 2 min, damit App-Neustarts keine Fehlalarme erzeugen (Lessons aus av-watchdog-Vorfall 13.11.2026)
- Kritische Stufe wiederholt max. 1× pro 30 min (kein Alarm-Spam); Warnungen 1× pro 2 h
- Alle Zustellungen mit Host, Metrik, aktuellem Wert, Schwellwert, Dauer

### 3.4 Zustellkanäle
Erster Kanal: Hub-Notification (bestehende Push/PWA-Infrastruktur). Zweiter Kanal: Telegram (der Hub hat Internet; Nachricht an die von Jan hinterlegte Chat-ID, Konfiguration in hub.config.json, Secret aus `~/.config/ancientvoid/`-Key-Files — niemals Klartext im Repo).

### 3.5 ADR-0117-Konformität
Kein neues SSH-Scraping, keine neuen Zugriffe — nur Auswertung bestehender Metrik-Quellen und bestehender Health-Endpunkte. Andernfalls greift die „sicher aber autonom"-Allowlist-Regel aus P110.

## 4. Aufgaben (Checkliste)

- [ ] T121.1 Schwellwert-Schema in hub.config.json (pro Host, mit obigen Defaults) + Validierung
- [ ] T121.2 Evaluator-Modul (liest hostmetrics.db als Read-Model, 60-s-Takt, Hysterese/Entprellung)
- [ ] T121.3 Incident-EventStore (`data/incidents/` append-only) + Read-Modell für Dashboard
- [ ] T121.4 Zustellung Hub-Notification + Telegram (Key-File, Chat-ID konfigurierbar)
- [ ] T121.5 Netz-Cockpit-Reiter „Grenzwerte" (P110-Dashboard-Erweiterung)
- [ ] T121.6 E2E-Tests: Schwellwert-Überschreitung simuliert, Entprellung, Eskalations-Stufen, Telegram-Mock
- [ ] T121.7 Runbook `docs/runbooks/host-grenzwerte.md` (Schwellwerte anpassen, Alarme stummlegen)
- [ ] T121.8 Dokumentation in `AGENTS.md`-Netzübersicht + Vault-SSOT-Verweis

## 5. Acceptance Criteria

- AC-P121-1: Simulierte Load-/RAM-Überschreitung erzeugt Telegram-Nachricht innerhalb 90 s (E2E-Tunnel-Vorfall reproduzierbar)
- AC-P121-2: App-Neustart (< 2 min) erzeugt KEINE Warnung (Entprellung nachgewiesen im Test)
- AC-P121-3: Alle Schwellwerte pro Host konfigurierbar; kein Zero-Default („unbekannt bleibt unbekannt")
- AC-P121-4: Incident-Journal zeigt Vorfall mit Host/Metrik/Wert/Schwellwert/Dauer (E2E verifiziert)
- AC-P121-5: Kein SSH-Scraping, keine neuen Zugriffsrechte (ADR-0117-Review im PR)

- AC-P121-6: Wenn eine Meldung das Limit aus §3.3 überschreiten würde, dann entfällt der Versand (← PM121-1). Test mit wiederholtem Alarm bis über die Grenze.
- AC-P121-7: Wenn zwei Hosts verschiedene Schwellen haben, dann gilt für jeden nur sein eigener Wert (← PM121-2). Evaluator-Test mit identischen Messdaten.
- AC-P121-8: Wenn die Zustellung vorübergehend scheitert, dann muss die Warteschlange die Meldung erneut versuchen (← PM121-3). Versandtest mit simuliertem Ausfall.
- AC-P121-9: Wenn ein Schlüssel konfiguriert ist, dann enthält die versionierte Konfiguration nur den Dateiverweis (← PM121-4). Prüfung mit einem Testschlüssel und Secret-Scan.

## 6. Premortem (Failure-Modi + Mitigation)

- **PM121-1 Alarm-Ermüdung** (zu viele Meldungen → Nutzer ignoriert) → harte Limits §3.3, stummschaltbar im Runbook
- **PM121-2 Falsche Schwellen auf heterogener Hardware** (NAS vs. omarchy) → pro-Host-Overrides zwingend, Defaults nur Startwert
- **PM121-3 Hub selbst überlastet, kann nicht mehr melden** → Evaluator läuft im 60-s-Tick des ohnehin laufenden Hostmetrics-Pfads, minimaler Overhead; Telegram-Versand mit Retry-Queue
- **PM121-4 Secrets im Repo** → Key-File-Pattern wie bestehende Vision/GLM-Keys
- **PM121-5 Konflikt mit P110 Netz-Cockpit** (Planungsunsicherheit, kein Störfall) → Dashboard-Teil als P110-Reiter, kein paralleles UI

## 7. Definition of Done

Alle AC erfüllt, Runbook existiert, E2E grün, in `AGENTS.md`/Vault dokumentiert, von Jan abgenommen.
