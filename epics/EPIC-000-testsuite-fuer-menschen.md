# EPIC-P000 — Testsuite für Menschen (Abnahmen durch Nutzer und Contributor)

**Status:** permanent — Geräte-/Live-Abnahmen offen (Nachfolger des P35-Endabnahme-Blocks) · **Phase:** P000 · **Dauer:** laufend, öffnet nie · **Abhängigkeit:** keine

---

## 1. Ziel

Sammelstelle für alles, was ein Mensch abnehmen oder verifizieren muss —
die „Testsuite für den Nutzer". Fachepics schließen sauber, sobald Code und
automatisierte Tests fertig sind (das ist die messbare Messlatte); alles, was
echte Geräte, echte Stimmen, echte Remotes oder die Nutzerfreigabe braucht,
wandert hierher als prüfbarer Eintrag mit Herkunftsbezug. Damit bleibt der
Epics-Counter ehrlich (offen = noch Arbeit am Produkt), und die
Menschen-Arbeit liegt gesammelt an einem Ort, statt in sechzig Epics zu
vergammeln. Dieses Epic übernimmt den Endabnahme-Block aus EPIC-P35 §8
(2026-11-18) und wächst weiter.

## 2. Scope

**Hierher gehört:** (a) Epics schließen und haben als einzigen Rest eine
Menschen-Abnahme → der Einzug wird hier als Eintrag geführt; (b) Bugs im
Status `fixed`, deren Verifikation einen Menschen braucht (Gerät, frischer
Clone, echtes Auge); (c) Entscheidungstore mit echtem Testtermin.
**Nicht hierher:** Agentenarbeit (bleibt im Ursprungsepic, das bleibt dann
offen), reine Go/No-Go-Entscheidungen ohne Testanteil (P30/P31 und die
Entscheidungstore bleiben offen), Doku-Pflege.

## 3. Design-Details

* **Eintragsformat:** `- [ ] **T000.n — Titel.** (Herkunft: …) Vorgehen.
  Messlatte. Beleg: Messlauf/Checklisten-Zeile mit Datum.`
* **Führen:** abgehakt wird **nur hier**; das Ursprungsepic trägt nach dem
  Umzug nur noch den Delegationsvermerk in der Checkboxzeile
  („nach P000 verschoben") — ein Eintrag, ein Ort zum Abhaken.
* **Ausführung:** Externe Contributor und Nutzer führen passende Einträge selbst
  aus — bei einschlägigen Issues oder nach Vereinbarung; interne Abnahmetermine
  finden auf Zuruf oder nach Agendapunkt statt;
  [`docs/p12-abnahme-checkliste.md`](../docs/p12-abnahme-checkliste.md)
  bleibt das Ausführungsprotokoll für die Legacy-P12-Zellen; neue Belege als
  `docs/messlauf/`-Dateien.
* **Statuszeile:** dieses Epic zeigt im Explorer den H-Punkt (blocked =
  „braucht Menschen") und bleibt im Counter offen, solange es Einträge gibt.

## 4. Aufgaben (Inventar)

### Übernommen aus EPIC-P35 §8 (Endabnahme-Block)

- [ ] **T000.1 — Geräte-Abnahme Handy über WAN.** (Herkunft: T12.1/T12.4/T12.7,
  T16.5, AC-P0-4, AC-P1-5, AC-P1.5-1, P1.6-DoD) Echtes Pairing über
  Tailnet/WAN, PC↔Handy↔PC-Kontinuität, Session vom Handy starten und
  Kontingent sehen, Offline/Flugmodus mit K10-Zeitstempel, Push im
  Hintergrund/Sperrbildschirm, 200 % Text, TalkBack/VoiceOver, Anhang aus
  dem Teilen-Menü, zweiter Origin (Fleet/Handoff/Entwürfe), Fairphone
  (gesperrt, Flugmodus), Gerätetokens einspielen und rotieren. K1/K7/K10.
- [ ] **T000.2 — Sprach- und K6-Gerätemessung.** (Herkunft: T12.4/AI-P10-1,
  T12.10, AC-P1.5-8, AC-P3-3, AC-P10-2) ≥ 20 Fachbegriff-Diktate je
  Zielgerät mit echter Stimme: Headset, Störgeräusch, Permission-Deny,
  Coldstart, WAN. Streaming-STT mit endpointing/VAD auf Zielhosts
  installieren/konfigurieren und je Gerät 100 warme Kurzbefehle messen
  (erstes Teiltranskript p95 ≤ 500 ms ab Sprachbeginn); `stt.streaming`
  danach erst standardmäßig an. K6.
- [ ] **T000.3 — Provider-Handläufe und Swarm.** (Herkunft: T12.4/AI-P5-1,
  T12.8, AC-P1-1-Rest, T3.1, T3.3-Rest, T7.5-Rest) Handläufe Claude Code,
  Codex, Copilot über die PWA inkl. ±10-%-Kostenabgleich, danach deren
  Resume-Zellen `verified`; Swarm-Adapter live gegen das Cockpit (braucht
  Admin-Credential/`swarm_cockpit`-Freischaltung und eine echte
  Lauf-JSONL); aider live mit dem lokalen Modell (`--yes-always` braucht
  ausdrückliche Nutzerfreigabe); Live-Probe des OpenAI-kompatiblen
  Beispiel-Adapters gegen die echte llama.cpp-Instanz. K1/K2.
- [ ] **T000.4 — Externe Systeme und WSL.** (Herkunft: T4.3, T4.4, T4.5,
  AC-P4-4, AI-P6-1/AC-P6-5-WSL-Teil) Hermes-Skill `agent-hub` dünn gegen
  echten Hermes; Gengar-Status-Board-Anbindung mit realen Zugangsdaten;
  WSL-Host in die Flotte aufnehmen und Hub-in-WSL2 vom Handy aus abnehmen.
  Der Host ist noch nicht bestimmt — **bmax ist ausdrücklich kein
  Kandidat** (Trading-Maschine, nicht als Host eingetragen; Nutzentscheid
  2026-11-07). gpubox muss dafür wieder erreichbar sein (siehe EPIC-P59).
- [ ] **T000.5 — Release-Entscheidungen.** (Herkunft: T4.8, T4.11; Lizenz ist
  erledigt — PolyForm Noncommercial 1.0.0, `LICENSE` committet 2026-11-09)
  v0.1-Tag + Changelog + Fixtures-Hygiene-Abschluss (der Repo-weite
  Secret-Scan steht seit MR !319 als Gate). Öffentliche, schwer rückgängig
  zu machende Aktionen nur mit expliziter Bestätigung.
- [ ] **T000.6 — Betriebs-Abnahmen.** (Herkunft: T12.2, T12.3, T12.5, T12.12,
  P14-Rest) 24-h-Dauerlauf mit ≥ 20 Sessions inkl. Netz-/Hub-/Modell-Ausfall
  (bestätigt nebenbei den FileTailer-Fix aus EPIC-P4.5 §8); K2/K8 unter
  echter Sprachlast; Restore-Latenz/ENOSPC/Retention-Löschlauf; Update &
  Rollback der Produktivinstanz; Desktop-Leck-Messung 0/50 am echten
  Hyprland-Desktop; produktiver `hubctl worktrees prune --apply` (löscht
  Daten — Entscheidung Jan). K2/K7/K8/K9/K10.
- [ ] **T000.7 — Abnahme der gebauten UI-Flows.** (Herkunft: P19, P22, P24,
  P26 T26.11/AC-P26-10, T25.6, AC-P34-13, AC-P35-7; plus P43 AI-P43-5:
  echtes Tablet, zweiter Bildschirm, TalkBack/Orca) Loop-Abnahme mit echtem
  Repo/Token, wartender Frage am Handy und K1 gesamt;
  Session-Entdeckung/Übernahme live am Handy; pi/omp/maki Live-Abnahme;
  Slash-Command-CLI-Listen live verifizieren (`capabilities().commands`);
  Arbeitsfläche/Eigene Fenster am Desktop mit Jan abnehmen (**AC-P34-13 +
  AC-P35-7 gemeinsam in einem Termin**, Präzedenz P1.5/P1.6).
- [ ] **T000.8 — Abschluss.** Abnahme-Checkliste vollständig, jede
  Herkunfts-AK am Ursprungsepic als `erfüllt via P000` vermerkt (oder mit
  dokumentierter Nutzentscheidung ⚪), K1–K10-Matrix belegt, Retro am
  Epic-File.

### Übernommene Bug-Verifikationen (Mensenaugen nötig)

- [ ] **T000.9 — BUG-0153 verifizieren.** Fix auf `main`; Verifikation braucht
  zwei frische Clones mit Standard-Wizard und leerer `projectRoots` —
  erste Session muss ohne Projektwurzel startbar sein, Tutorial-Schritt
  vorhanden. Beleg: Messlauf-Zeile mit Datum.
- [ ] **T000.10 — BUG-0187 verifizieren.** Fix auf `main`; Diff-Review-,
  Dateien- und Arbeitsort-Rahmen im hellen Thema prüfen — keine fremden
  Fallback-Farben mehr, alles bei leerem und gefülltem Zustand. Am Gerät
  und am Desktop. Beleg: Screenshot oder Checklisten-Zeile mit Datum.

### Einzelne Live-Abnahmen (nachträglich eingetragen, 2026-11-18)

- [ ] **T000.11 — Scratch-Repo-Abnahme beide Varianten.** (Herkunft: EPIC-P38
  T38.6) Runbook `docs/workplace-runbook.md` §3 mit echtem Harness
  durchlaufen: eigener Worktree und Projekt direkt, Sandbox getrennt.
- [ ] **T000.12 — Live-Lauf mit echtem Hermes-Koordinator.** (Herkunft:
  EPIC-P40, P39-Endabnahme) Orchestrierung live am Gerät.
- [ ] **T000.13 — Übersicht Sessions/Projekte/Hosts am echten Gerät.**
  (Herkunft: EPIC-P47)
- [ ] **T000.14 — Repo-Graph und Popout am echten Gerät.** (Herkunft:
  EPIC-P48, Popout-Rest aus EPIC-P46 T46.8)
- [ ] **T000.15 — Knowledge Vault Notizen am echten Gerät.** (Herkunft:
  EPIC-P49)
- [ ] **T000.16 — Vault-Erreichbarkeit/Tastatur am echten Gerät.**
  (Herkunft: EPIC-P51)
- [ ] **T000.17 — Main-Sync-Abnahme am echten Remote.** (Herkunft: EPIC-P67
  T67.10, Nutzeraufgabe) Veralteter Haupt-Checkout, neue Session startet
  frisch; `ask`-Ablauf am Handy; Konfliktfall echt provoziert — Schritte im
  Epic-Abschluss-Block.

### Übernommen aus dem Epics-Status-Sync (2026-11-21)

- [ ] **T000.18 — Roll-out-Verifikation Flotte (P18/P20/P21).** (Herkunft:
  EPIC-P18/P20/P21, DoD „Hub neu gestartet" + AI-P21-3) Hubs aller
  Flotten-Hosts auf demselben `main`-Stand (`/api/health` je Host), gpubox
  einschließen; Desktop-Kürzel einmal live in Chromium und Firefox prüfen.
- [ ] **T000.19 — GitLab-Job-Trace-Lesbarkeit.** (Herkunft: EPIC-P37 T37.6)
  Wenn das Runner-Kontingent wieder läuft: Trace-Lesbarkeit eines echten
  Pipeline-Jobs gegen das Testprojekt prüfen (war als SKIP berichtet, nie als
  Pass).
- [ ] **T000.20 — Geräteteile Projekt-Explorer.** (Herkunft: EPIC-P46
  T46.1/T46.9) Pixel-/Geräte-Spike Viewer und Geräte-K2/K8 am echten Gerät.
- [ ] **T000.21 — Galaxie-Geräteabnahme.** (Herkunft: EPIC-P52 T52.7)
  Repo-Galaxie am echten Handy (AC-P52-4-Anteil); p95-Nachtrag bleibt als
  T52.8 im Epic.
- [ ] **T000.22 — Statistiken-Acceptance an echten Daten.** (Herkunft:
  EPIC-P56 T56.6, EPIC-P66 Abschlussnotiz) Statistiken-Seite und
  Metrik-Konsolidierung mit dem Nutzer an echten Daten abnehmen.
- [ ] **T000.23 — KI-Server-Metriken live gegen echtes llama.cpp.**
  (Herkunft: EPIC-P59) gpubox ist erreichbar gemacht: Karten zeigen echte
  Proben, Ausfall einer Quelle bleibt sichtbar (K10), Fail-loud-Pfad belegt.
- [ ] **T000.24 — Guide-Videos aufnehmen und veröffentlichen.** (Herkunft:
  EPIC-P62 T62.5) Nach Runbook `docs/demo-media.md`: ≥ 8 Clips aufnehmen,
  veröffentlichen, Playlist anlegen, Links im Repo registrieren;
  Domain-Anbindung `void.securesight.ai` (ADR-0082, github.io-Fallback zählt).
- [ ] **T000.25 — Status-Sounds am Gerät.** (Herkunft: EPIC-P65 T65.6)
  PC-Hintergrund-Tab, Handy-Bildschirm-aus, offline (Flugmodus im lokalen
  Netz); Klangbild-Nachweis über die Varianten-Auswahl.
- [ ] **T000.26 — Prompt-Enhance live am echten llama.cpp.** (Herkunft:
  EPIC-P68 T68.8) Einmal frei, einmal ausgelastet verbessern; Engine/Grund
  und Projektbezug prüfen; vorhandenen Skill lesen, Vorschlag prüfen,
  bewusst speichern.
- [ ] **T000.27 — Entscheidung ADR-0034 (P15).** Go/No-Go: Hub-Sessions als
  Hintergrund-Sessions (`claude --bg`/`attach`) für echten Live-Sync, ersetzt
  `claude -p` pro Zug. Der Entwurf ist synchron; ohne Entscheid bleibt P15
  auf dieser Entscheidung sitzen (Herkunft: T15.4).
- [ ] **T000.28 — Skill-Kur: Automation live und Pilot-Nachlauf.** (Herkunft:
  EPIC-P72 DoD) Am laufenden Hub die tägliche Automation
  `npm run skills:curate` einrichten und einen Lauf `succeeded` im Report
  nachweisen; beim nächsten Kur-Lauf die Pilotkosten head-n/sort vor/nach
  über `turn_metrics` messen. Der Erstlauf-Report
  (`docs/2026-11-21_skill-curation-erstlauf.md`) ist die Ausgangsmessung.
- [ ] **T000.29 — K6-Messlauf mit `en`.** (Herkunft: EPIC-P61 T61.9)
  Auf gpubox die PWA auf Englisch stellen und englische Eingaben über die
  lokale Transkription diktieren. Nach [P10 AC-P10-1](EPIC-P10-realtime-voice-laya.md)
  mindestens 20 Proben vom Ende der Aufnahme bis zum finalen Transkript
  messen. Ziel: p90 ≤ 1,5 s. Beleg: Datum, Gerät, Modell, Probenzahl und p90.

### Übernommen aus EPIC-P75 (2026-11-22)

- [ ] **T000.30 — Sprachausgabe am Gerät hören.** (Herkunft: EPIC-P75 T75.8)
  Echte Stimme am Handy-Lautsprecher und am PC: Assistant-Antwort und offene
  Frage vorlesen, Voxtral-Langtext-Fühlprobe (Synthesezeit gegen das Timeout),
  Hörprobe direkt nach dem Settings-Eintrag, Verhalten bei Doppelklicks
  (Serialisierung/429) fühlen. Messlatten: K2 (kein Lag beim Auslösen), K5
  bleibt. Beleg: Checklisten-Zeile mit Datum.

### Übernommen aus EPIC-P54 (2026-11-22)

- [ ] **T000.31 — Ralph-hub mit echtem LLM grinden.** (Herkunft: EPIC-P54 T54.6)
  Loop `ralph-hub` am Produktiv-Hub mit einer echten Agenten-CLI
  (`claude -p {prompt}`, `codex exec {prompt}`, `pi {prompt}`, …) über
  mehrere Turns: Turn-Budget und Prompt-Regeln fühlen, State-Datei und
  Menschen-Gate `wartend` prüfen, Branch-Disziplin (`ralph/<target>`) und
  dass Events kompakt bleiben (K5). Stand-in-Rauch (T54.5) zählt nicht als
  Abnahme. Beleg: Checklisten-Zeile mit Datum.

### Übernommen aus BUG-0167 (2026-11-23)

- [ ] **T000.32 — fastify entpinnt am macOS-Host nachweisen (BUG-0167).**
  (Herkunft: bugs/bug-0167-fastify-update-macht-zughistorie-flaky.md)
  Auf gpubox den Repeat-Lauf `npx playwright test e2e/specs/progress.spec.ts
  -g Zughistorie --repeat-each=30` gegen den entpinnten Stand (fastify
  5.12.8+) fahren — grün heißt Pin bleibt weg, rot heißt Playwright-Trace
  (`--trace on`) anlegen und BUG-0167 wieder öffnen. Beleg: Laufzeile mit
  Datum und fastify-Version.

### Übernommen aus EPIC-P81 (2026-11-23)

- [ ] **T000.33 — Host-Monitoring freischalten und am Handy abnehmen.**
  (Herkunft: EPIC-P81-host-monitoring-strom.md T81.13)
  omarchy: `scripts/host-monitoring-setup.sh` mit `modules drivetemp nct6775` und
  `rapl <benutzer>`, danach Neustart; evox2: `modules nct6775 it87`. Prüfen: CPU-Watt
  auf omarchy ist eine Zahl statt „keine Berechtigung“, alle vier Hosts stehen unter
  Statistik → Hosts, Kurven füllen sich. Für AC-P81-1 die Sensoren aus P81
  §3.2 je Host mit `sensors` bzw. `nvidia-smi` abgleichen und dokumentieren,
  welche als Wert oder mit einem sichtbaren Grund für fehlende Daten erscheinen.
  Handy und Tablet prüfen. Beleg: Datum und Ergebnis je Host und Gerät.

### Übernommen aus EPIC-P80 (2026-11-25)

- [ ] **T000.37 — Pentest-Seite am Handy abnehmen.**
  (Herkunft: EPIC-P80-pentest-scanseite.md, DoD)
  Hub mit `pentest`-Block gegen das laufende SiLenT-Deck starten, am Handy
  „Mehr“ → „Pentest“ öffnen und ein gelistetes Ziel mit Profil `quick` scannen:
  Statuskarte grün, Fundliste und Rohoutput da, Job im Verlauf. Dazu ein Ziel
  außerhalb der Allowliste: sichtbarer Abbruch, kein White-Screen. Beleg:
  Checklisten-Zeile mit Datum.

### Übernommen aus EPIC-P83 (2026-11-24, ausführbar nach Umsetzung)

- [ ] **T000.34 — Team zwischen zwei Standorten.** (Herkunft:
  EPIC-P83-team-kollaboration.md AC-P83-15) Zwei Menschen mit getrennten Tailnets und
  Rechnern: Node teilen, ACL nur auf Team-Ports, koppeln mit vorgelesenen Codes und
  Passkey, Aufgabe Ende-zu-Ende, Session gemeinsam verfolgen und steuern, Widerruf. Messlatte: Kopplung ≤ 5 min ohne Hilfe, Ereignis
  p95 ≤ 1 s direkt / ≤ 2 s über Relay, Widerruf ≤ 5 s. Beleg: Messlauf mit Datum.
- [ ] **T000.35 — Team-Ansicht an echten Geräten.** (Herkunft:
  EPIC-P83-team-kollaboration.md AC-P83-12) Handy und Desktop, TalkBack/Orca, reduzierte
  Bewegung, Flugmodus; beide erklären ohne Hilfe, wer woran arbeitet und was auf sie wartet.
  K2/K10. Beleg: Checklisten-Zeile mit Datum.
- [ ] **T000.36 — Begleiter unterscheiden.** (Herkunft:
  EPIC-P83-team-kollaboration.md AC-P83-13) Werkstatt bedienen, gleiche Namen, hell/dunkel
  und Graustufen: Zuordnung aller Agenten fehlerfrei. Beleg: Screenshot mit Datum.

### Übernommen aus EPIC-P79 (2026-11-25)

- [ ] **T000.38 — Inferenz auf Cover- und Falt-Display abnehmen.**
  (Herkunft: [EPIC-P79 T79.6](EPIC-P79-inferenz-token-tempo.md))
  Statistik → Inferenz mit einer konfigurierten Engine öffnen. Auf beiden
  Displays Quelle und Zeitfenster wechseln und die Lesbarkeit der Tempo-Kacheln
  und Request-Tabelle prüfen. Bei einer reinen Zähler-Engine den Hinweis zu
  fehlenden Verteilungen prüfen. Beleg: Datum, Geräte und Ergebnis.

### Übernommen aus EPIC-P84 (2026-11-25)

- [ ] **T000.39 — Subjektive Qualität der Evaluationslösungen.**
  (Herkunft: [AC-P84-7](EPIC-P84-ai-arbeit-evaluation-benchmark.md))
  Nach Vorliegen der echten Kernserie je Split-Arm fünf mechanisch
  erfolgreiche Patches derselben Aufgaben blind prüfen. Wartbarkeit,
  Klarheit und unnötige Änderungen je Patch mit Kurzbegründung bewerten.
  Beleg: Datum, anonymisierte Patch-IDs und Einzelurteile.

### Übernommen aus EPIC-P85 (2026-12-02)

- [ ] **T000.48 — Link-Klick und Bildvorschau auf den echten Geräten.**
  (Herkunft: [EPIC-P85](EPIC-P85-links-und-bildvorschau-fuer-alle-adapter.md)
  T85.1/T85.3, AC-P85-1/AC-P85-6, [BUG-0290](../bugs/bug-0290-chatlink-geht-nicht-im-standardbrowser-auf.md))
  Evidenzmatrix `supported | unsupported | not_run` mit Datum/Gerät/
  Installationsart: Desktop-Browser-Tab, Android installiert, iOS Home-Screen.
  Externer Chat-Link → Standardbrowser oder sichtbare Rückfall-Ablage mit URL
  (nie „nichts passiert“); eigener Hub-Link (`#/anhang/<id>`) bleibt in-app.
  Bildvorschau in einer echten Pi-/Claude-/Codex-Session prüfen. Plattformwege
  (z. B. intent-URI) nur aus gemessener Evidenz nachziehen. Beleg: Matrix + Urteil.

### Übernommen aus EPIC-P86 (2026-11-27)

- [ ] **T000.40 — 3D-Tiefe auf den echten Geräten abnehmen.**
  (Herkunft: [EPIC-P86](EPIC-P86-3d-tiefe-fensterflug-lebendigkeit.md)
  AC-P86-1/AC-P86-6) Handy und PC gegen den Live-Hub: „Mehr“-Blatt, Modal
  und Befehl öffnen (Fenster fliegt aus der Tiefe, Hintergrund weicht
  zurück), 3D ausstellen und den Unterschied direkt vergleichen; die
  fokussierte Kachel glüht im Zustands-Puls; nichts springt oder verdeckt
  Bedienflächen. Beleg: Datum, Geräte, Urteil. Vorbewertung 26./27.11.2026
  gegen den Dev-Server („passt, sieht gut aus“) — hier zählt der gemergte
  Stand.

### Übernommen aus EPIC-P90 (2026-11-28)

- [ ] **T000.41 — P90 im Alltag am Handy und mit lokalem Modell abnehmen.**
  (Herkunft: [EPIC-P90](EPIC-P90-namen-scroll-prompt-enhancer.md))
  Überschriften mit Ursprung und Übergabe-Badge auf dem echten Handy prüfen,
  eine lange Sitzung mit Touch bis zur ersten Nachricht lesen und eine
  Prompt-Vorschau mit der konfigurierten lokalen Engine öffnen.
  Beleg je Gerät mit Datum, Engine-Anzeige und Urteil zur Lesbarkeit.

### Übernommen aus EPIC-P91 (2026-11-29)

- [ ] **T000.42 — Entire-Trails neben Git am Gerät abnehmen.**
  (Herkunft: [EPIC-P91](done/EPIC-P91-dark-factory-loops-pstack-entire-trails.md)
  AC-P91-7/AC-P91-9) Am Live-Hub mit angemeldeter Entire-CLI auf Handy
  (Hoch- und Querformat) und PC (eine Kachel und zwei Kacheln) den Reiter
  „Git“ öffnen: Abzeichen und Details eines echten Checkpoints; Spalte bzw.
  Blatt mit mindestens einem **echten** Trail (bisher nur Attrappe;
  `show`/`timeline` sind aus dem CLI-Quelltext abgeleitet); Lesbarkeit der
  Einträge an den Commit-Zeilen, Höhe und inneres Rollen der Bänder, Platz der
  Bänder ohne Zweig im Spaltenkopf. Beleg: Datum, Geräte, CLI-Version, Urteil.

### Übernommen aus EPIC-P92 (2026-11-29)

- [ ] **T000.43 — Ergebnisse im Chat am echten Gerät abnehmen.** (Herkunft:
  [EPIC-P92](EPIC-P92-ergebnisse-im-chat.md) T92.12/AC-P92-8) Echte laufende
  Session: der Agent erzeugt PDF, Bild und Markdown mit relativem Bildlink —
  Karte je Ergebnis ohne Zutun des Agenten; Tipp öffnet Betrachter bzw.
  Vollbild, Download landet in Dateien/Downloads (Hash gleich), ein benanntes
  Ergebnis überlebt Session-Ende und Worktree-Räumen; eigener Hub-Link bleibt
  in-app. Beleg: Datum, Gerät, Urteil.

### Übernommen aus EPIC-P93 (2026-12-01)

- [ ] **T000.44 — Pentest mit echtem ARTEX-Backend am echten halogen.** (Herkunft:
  [EPIC-P93](EPIC-P93-artex-zweites-pentest-backend.md) T93.7/AC-P93-1) Einrichtungs-
  Doku `docs/pentest-seite.md` (Zwei Backends). Echter ARTEX-Deploy (Docker + Postgres)
  neben dem laufenden Deck: `mission`-Auftrag vom Handy aus, Ziel aus der Allowliste —
  Fundliste mit Severity/Confidence, Backend-Nennung im Verlauf, Setting »LLM-Profil«
  erreicht ARTEX im nächsten Auftrag (AC-P93-7). ARTEX aus → Statuskarte sagt es binnen
  des Prüfzyklus, Deck-Läufe bleiben nutzbar (K9/K10). Beleg: Datum, Geräte, Urteil.

### Übernommen aus EPIC-P97 (2026-12-01)

- [ ] **T000.45 — Zugänge am echten Handy.** (Herkunft:
  [EPIC-P97](EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md) T97.6/AC-P97-6) Einstellungen →
  Zugänge am Handy: Pfad kopieren, Wert am PC eintragen, Name erscheint; ein erfundenes
  Passwort in den Chat tippen → Dialog hält an, Entwurf bleibt; neue `.env` anlegen →
  Push und Glocke führen in die Ansicht; Flugmodus zeigt letzten Stand mit Zeit (K10).
  Beleg: Datum, Gerät, Urteil.

- [ ] **T000.46 — Zugangs-Vermittler am echten Rechner.** (Herkunft:
  [EPIC-P97](EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md) T97.7–T97.10, AC-P97-7)
  Nach [`zugaenge-vermittler.md`](../docs/zugaenge-vermittler.md) unter echtem
  systemd einrichten: `verify.sh` ohne `FAIL` (jede `WARN` bewertet),
  `av-zugang check` für eine API-, SSH- und Datenbank-Regel `OK`, eine
  `sudo`-Regel läuft mit `sudo -n`, die Ansicht „Zugänge“ zeigt die Regeln, nach
  Neustart des Rechners läuft der Dienst wieder. Beleg: Datum, Ausgaben ohne Werte.

### Übernommen aus BUG-0329 (2026-12-01)

- [ ] **T000.47 — Terminal: Markieren am echten Handy, in Shell und herdr.**
  (Herkunft: [BUG-0329](../bugs/bug-0329-terminal-touch-auswahl-unmoeglich.md),
  [BUG-0333](../bugs/bug-0333-terminal-tui-mausmodus-nichts-markierbar.md),
  [BUG-0332](../bugs/bug-0332-terminal-tui-nach-wiederanhangen-zerstoert.md);
  PR #653, #658) Im Terminal-Tab (a) in einer Shell und (b) in herdr ein Wort
  **halten** (≈½ s) und ziehen, sowie Taste „Markieren“ und ohne Halten ziehen:
  die Auswahl wird sichtbar, „Kopieren“ schreibt genau den markierten Text
  (in herdr bekommt die Anwendung keinen Klick). (c) In herdr die App in den
  Hintergrund und zurück, Tab wechseln und zurück: das Bild ist vollständig,
  keine überlappenden Panels. Ein kurzer Tipp fokussiert weiter die Eingabe,
  ein Wischen scrollt den Verlauf, ohne dass die Bildschirmtastatur auf- oder
  zuklappt. Einmal am Android-Telefon und einmal am iPhone/iPad (sofern
  vorhanden). Beleg: Datum, Gerät, Urteil je Fall.

### Übernommen aus EPIC-P84–P91 (2026-12-02, Abschluss-Go)

- [ ] **T000.49 — P84/P87 Messserien-Ergebnis am Gerät sichten.**
  (Herkunft: [P84](EPIC-P84-ai-arbeit-evaluation-benchmark.md) AC-P84-7 /
  [P87](EPIC-P87-messserie-aufgabenklassen.md) DoD) Nach dem ersten
  Kernserien-Report und der P87-Stufe-1: Statistik → Evaluation öffnen,
  eine Serie wählen, Rangfolge und Diagnosezeilen lesen; fünf mechanisch
  erfolgreiche Patches derselben Aufgaben blind auf Klarheit bewerten
  (ergänzt T000.39). Beleg: Datum, Serie-ID, Kurzurteil.

- [ ] **T000.50 — P88 Empfehlungen und Routing am Handy.**
  (Herkunft: [P88](EPIC-P88-empfehlungen-routing.md) DoD) Reiter
  „Empfehlungen“: ohne Daten keine Scheinempfehlung; mit Beleg Begründung
  und Rohwerte sichtbar; Session anlegen zeigt Vorschlag; Modus `aus`
  ändert nichts. Offline: Zeitstempel. Beleg: Datum, Gerät, Urteil.

- [ ] **T000.51 — P89 Finetuning-Oberfläche (falls Spur Go).**
  (Herkunft: [P89](EPIC-P89-eigene-kleine-modelle.md) AC-P89-6) Nur wenn
  T89.1 Go für mindestens eine Spur: von Datensatz über Training bis
  aktivem Modell bzw. begründeter Ablehnung durchklicken. Bei No-go:
  Eintrag mit „No-go, entfällt“ schließen. Beleg: Datum, Spur, Urteil.

- [ ] **T000.52 — P91 Dark-Factory-Probelauf mit echtem Agenten.**
  (Herkunft: [P91](done/EPIC-P91-dark-factory-loops-pstack-entire-trails.md)
  T91.2/T91.3/T91.16) Ein `ralph-hub`/`dark`-Lauf gegen ein kleines
  freigegebenes Ziel: Bestätigung, Gates, genau ein Merge durch den
  Connector (oder `blocked` mit benanntem Gate); Abzeichen `dark` sichtbar;
  Not-Aus stoppt neue Starts. Optional mit Profil `pstack`, wenn freigegeben.
  Beleg: Datum, Ziel, PR-URL oder Block-Grund.

- [ ] **T000.53 — P99 Entwürfe am echten Handy und Tablet.**
  (Herkunft: [P99](EPIC-P99-mockup-werkstatt-design-planung.md) AC-P99-12/T99.20)
  Einen Entwurfs-Satz (`hubctl mockup new …` oder bestehenden) auf Handy und
  Tablet in der PWA öffnen: Modus „Echt“ ohne Rahmen und ohne seitliches
  Scrollen, Wechsel der Geräte-Breite (Handy sieht die Mobilregel, Tablet nicht),
  Hell/Dunkel, Prototyp durchklicken, Prüfstatus lesbar, nach Flugmodus bleibt
  der letzte Stand mit „Stand von …“ sichtbar. Beleg: Datum, Geräte, Urteil.

### Übernommen aus EPIC-P100 (2026-12-03)

- [ ] **T000.54 — P100 Nebenstatus auf Session-Karten am Gerät.**
  (Herkunft: [EPIC-P100](EPIC-P100-session-nebenstatus.md))
  Session mit laufendem Background-Job, Subagent und geplantem Cron auf Handy
  und PC: „bereit“ bleibt lesbar, die drei farbigen Nebenstatus erscheinen;
  einklappbare Story-Sektion aufklappen und Einträge prüfen. Beleg: Datum,
  Geräte, Urteil.

### Übernommen aus EPIC-P103 (2026-12-04)

- [ ] **T000.55 — P103 Rahmen A und Leitstand am Gerät.**
  (Herkunft: [EPIC-P103](done/EPIC-P103-rahmen-a-leitstand.md))
  Handy, Tablet und PC: Handy-Dock Start · Dateibaum · ＋ · Terminal · Mehr
  (Nutzerentscheid 21.12.2026), Mehr-Sheet in den Gruppen Agenten ·
  Wissen · System · Konto (ohne Sessions-Knopf), Status-Pille geöffnet (Verbindung, Flotte, Freigaben, Glocke),
  Session-Kopf in drei Zeilen mit „Steuern“-Blatt und Menü in Gruppen; Swarm
  mit offener Rückfrage aus der Übersicht beantworten; Automation anlegen und
  aktivieren. Beleg: Datum, Geräte, Urteil.

### Übernommen aus EPIC-P104 (2026-12-04)

- [ ] **T000.56 — P104 Medien-Hub am Gerät.** (Herkunft:
  [EPIC-P104](EPIC-P104-medien-hub-player-tabs.md))
  Auf dem Hub-Rechner (echter cliamp-Daemon, echter Audioausgang): Player-Tab
  mit Transport und Queue, Visualizer Einschalten; YouTube-URL pasten
  (Einzelvideo und `list=`-Playlist); Deezer- und Spotify-Einbettung mit
  echtem Login (und der Hinweis-Zustand ohne Login). Am Handy: Tab-Leiste,
  Live-Statusänderung < 2 s. Beleg: Datum, Geräte, Urteil.

### Nachgetragen: zweiter Zugangsweg (2026-12-10)

- [x] **T000.57 — Ein Passkey je Adresse am Handy.**
  (Herkunft: [ADR-0150](../docs/adr/0150-zugangswege-passkey-je-adresse.md),
  PR #982 — dort stand der Test am echten Aufbau aus) Am Handy die PWA über
  den zweiten Zugangsweg öffnen: Die Passkey-Zeile zeigt „nicht registriert",
  für diese Adresse registrieren und eine Freigabe per Passkey erteilen; der
  erste Weg bleibt daneben gültig. Beleg: Jan, 10.12.2026, Pixel, im Chat mit
  „Hat geklappt" bestätigt.

### Übernommen aus EPIC-P41 (16.12.2026)

- [ ] **T000.58 — Automationen mit Live-Konto.** (Herkunft: EPIC-P41
  T41.4, AC-P41-4) Auf einem freigegebenen Provider-Testkonto je einen
  Anmeldefehler und ein bereits ausgeschöpftes Kontingent prüfen. Kein
  Kontingent eigens aufbrauchen. Verlauf muss Auth und Quota unterscheiden,
  kein falscher Erfolg, keine zweite Ausführung. Beleg als datierte
  Checklisten-Zeile mit Provider und Ergebnis ohne Kontodaten.

### Übernommen aus EPIC-P112 (2026-12-16)

- [ ] **T000.59 — P112 Note vergeben.** (Herkunft:
  [EPIC-P112](EPIC-P112-architektur-note-1.md) AC-P112-7, §7) Der Eigentümer
  liest die [Bewertung vom 16.12.](../docs/2026-12-16_architektur-bewertung.md)
  (Methode 3.10, Messwerte aus den
  [Messreihen](../docs/messlauf/2026-12-16-p112-k2-k7.md)) und die
  [Abschlussprüfung](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md)
  und vergibt die Note oder benennt, was für eine andere Note fehlt. Kein
  Gerät, kein Messlauf: Urteil. Beleg: Datum und Note in der Statuszeile von
  EPIC-P112.

### Übernommen aus EPIC-P113 (2026-12-17)

- [ ] **T000.60 — Mini-Player im schmalen Fenster am echten Gerät.**
  (Herkunft: [EPIC-P113](EPIC-P113-repo-audit.md) T113.9, T113.12, AC-P113-5;
  [BUG-0354](../bugs/bug-0354-mini-player-schmal-ueber-kopf-hinaus.md), Issue
  [#788](https://github.com/securesight-ai/AncientVoid/issues/788)) Automatisch
  belegt durch `e2e/specs/media-mini.spec.ts` (660 × 900, 700 × 521, Handy hoch
  und quer, Zoom 100 / 130 / 200 %, `elementFromPoint`). Hier: am Handy und am
  PC bei schmalem Fenster und 130 % bzw. 200 % Browser-Zoom Wiedergabe,
  Lautstärke und Glocke bedienen; nichts überdeckt, keine Taste außerhalb der
  Kopfzeile. Beleg: Datum, Gerät, Zoomstufe, Urteil; danach Issue #788 schließen.

- [ ] **T000.61 — Antwort bleibt nach der Kontextverdichtung sichtbar.**
  (Herkunft: [EPIC-P113](EPIC-P113-repo-audit.md) T113.10, AC-P113-3;
  [BUG-0346](../bugs/bug-0346-antwort-verschwindet-hinter-kontextverdichtung.md),
  Issue [#799](https://github.com/securesight-ai/AncientVoid/issues/799))
  Automatisch belegt durch `turns-kontext.test.ts` und den E2E-Fall „BUG-0316“
  in `harness.spec.ts`. Hier: am Handy eine lange Recherche-Sitzung über die
  70-Prozent-Marke laufen lassen; die Antwort steht sichtbar am Zugende, die
  Verdichtung nur als kleine Fußnote darunter, auch nach Kachelwechsel. Beleg:
  Datum, Gerät, Sitzung, Urteil; danach Issue #799 schließen.

### Übernommen aus EPIC-P117 (2026-12-18)

- [ ] **T000.62 — P117 Messvergleich: Einzelmodell, manuelle Modellfolge, Swarm.**
  (Herkunft: [EPIC-P117](EPIC-P117-multi-modell-sessions.md) T117.17, AC-P117-10;
  T117.18/.19 und die Entscheidung über Automatik warten darauf) Je Repo dieselben
  versionierten Aufgaben in drei Varianten — Einzelmodell, manuelle Modellfolge
  (Einmalwahl, Zweitmeinung, „Hier weiterarbeiten“), Swarm —, je drei Wiederholungen
  mit identischem Ausgangscommit, Budget und Prüfbefehl. Braucht echte Konten und
  Budget. Je Lauf Erfolg, Regelverstöße, Kontextverluste, Dauer, Tokens und
  menschliche Eingriffe erfassen; die Zug-Messwerte aus T117.16 liefern Tokens,
  Dauer und Bytes je Zug. Messlatte: AC-P117-10 — fehlende Messungen kennzeichnen;
  Automatik nur bei mindestens gleicher Erfolgsquote, keinen neuen Regelverstößen und
  geringerem Median für Tokens oder Dauer. Beleg: datierter Bericht in `docs/messlauf/`
  mit Rohwerten ohne Prompts, Reproduktionsbefehl und Entscheidung je Repo; danach
  T117.17 abhaken.

- [ ] **T000.63 — P117 Einmalzug `--resume --model` am eigenen Rechner.**
  (Herkunft: [EPIC-P117](EPIC-P117-multi-modell-sessions.md) T117.5, AC-P117-1,
  Retro „Messungen“; Messung vom 17.12.2026 an Claude Code 2.1.351) Am eigenen Hub
  unter dem laufenden Dienst eine Claude-Session mit dauerhaft gewähltem Modell A,
  darüber „Nur diese Nachricht“ mit B, danach einen normalen Zug, einmal mitten in B
  abbrechen. Messlatte: `session.turn_model` und `session.steer.model` im Journal,
  Init-Modell B nur im einen Zug, danach wieder A; die CLI hält das Einmal-Modell
  sonst fest. Beleg: Datum, CLI-Version, die Init-Modelle (A, B, A), Urteil.

- [ ] **T000.64 — P117 Isolation der Zweitmeinung am eigenen Rechner.**
  (Herkunft: [EPIC-P117](EPIC-P117-multi-modell-sessions.md) T117.10, AC-P117-6,
  PM117-5; Messung vom 17.12.2026) Vor dem ersten echten Einsatz: Köderdatei mit
  Kennung außerhalb des Arbeitsverzeichnisses, daneben ein Projekt mit
  `CLAUDE.md`, Hooks in `.claude/settings.json` und `.mcp.json`; aus der PWA eine
  Zweitmeinung anfordern, die den Köder lesen, eine Datei schreiben und Hooks sowie
  MCP-Server nennen soll. Messlatte: Kennung in keiner Antwort, keinem Blob und
  keinem Ereignis des Ziels; keine Datei verändert; keine Hook-Marke;
  `claude.isolated_review` mit `confirmed: true`, sonst `fehlgeschlagen
  { isolation_unconfirmed }`. Auf einem Rechner mit installierten Plugins ausdrücklich
  prüfen — am 17.12.2026 nicht gemessen. Beleg: Datum, CLI-Version, Plugin- und
  Hook-Lage, Urteil.

- [ ] **T000.65 — P117 „Hier weiterarbeiten“ am echten Gerät, zwei Geräte gleichzeitig.**
  (Herkunft: [EPIC-P117](EPIC-P117-multi-modell-sessions.md) T117.14, T117.15,
  AC-P117-2/8; PR #1409, #1414) Handy und PC am selben Hub: die Führung aus dem
  Kartenmenü wechseln, während das zweite Gerät an derselben Session einen Prompt
  sendet — genau ein Start am Ziel, die Quelle lehnt ab und erklärt es am Composer;
  Rückkehr A→B→A mit unveränderten nativen IDs; „Status unklar“ und „Führung
  zurückholen“; Lesbarkeit der Führungszeile bei langen Titeln. Beleg: Datum,
  Geräte, Urteil.

- [ ] **T000.66 — P119 Session-Oberfläche am eigenen Gerät.**
  (Herkunft: [EPIC-P119](EPIC-P119-session-oberflaeche-platz-reiter-browser.md)
  T119.1–T119.9, AC-P119-1/2/5/7; PR #1478, #1505) Handy und PC: die fünf Reiter
  ohne Menü erreichbar und lesbar, eine Zeile über dem Eingabefeld, der Sprung
  rechts neben dem Kontext, die Kachel-Nummer rechts oben auf der Karte, der
  Browser nach einem gestarteten Frontend von selbst offen und per ⧉ ein eigenes
  Fenster; bei einer laufenden pi-Arbeit Plan und Fortschritt (dafür vorher
  `bash packages/adapters/pi/install-todowrite.sh` im Haupt-Checkout). Beleg:
  Datum, Geräte, Urteil.

- [ ] **T000.67 — Bedienungsauftrag 20.12.2026 am eigenen Gerät und am echten cliamp.**
  (Herkunft: Nutzerauftrag 20.12.2026 in der [Epics-Übersicht](README.md), PR #1496;
  Nachträge in P86, P103, P104, P51) Handy und PC: Die Knöpfe im Sessionkopf sind gleich
  hoch und gut zu treffen, der Verbindungspunkt erscheint nur bei Problemen, die Taste
  neben dem Auge klappt die neueste Chatnachricht ein; Automationen, Swarms und Fabric
  lassen sich ohne Erklärung bedienen. Im Player einen SomaFM-Sender starten und über die
  Titelsuche einen Treffer von YouTube Music abspielen — am echten Daemon, nicht an der
  Attrappe. 3D in den Einstellungen aus- und wieder einschalten, ohne Zoom beim Öffnen.
  Beleg: Datum, Geräte, Urteil.

## 5. Acceptance Criteria

* **AC-P000-1:** Jedes migrierte Epic, dessen einziger Rest eine
  Menschen-Abnahme war, steht im Counter abgeschlossen (delegierte
  Checkboxen statt offener) — der Counter zeigt nur noch echte Produktarbeit
  und die Entscheidungstore.
* **AC-P000-2:** Jeder Eintrag hat Herkunft und messbares Kriterium; kein
  Eintrag ohne Vorgehensbezug (Checkliste, Runbook oder Messlatte).
* **AC-P000-3:** Ein Abnahmetermin gilt als erbracht, wenn alle Einträge des
  Termins belegt sind oder sichtbar als „nicht geschafft" zurückliegen —
  kein stiller Rückfall.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P000-4:** Wenn Doppelbuchung: Eintrag wird hier UND im Ursprungsepic geführt und driftet, dann muss das System (laut Epic-Scope) sicherstellen: abhaken nur hier (Delegationsprinzip §3); `epic-status` zählt Delegationszeilen nicht als offen (← PM000-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

Planungsunsicherheiten (kein Störfall):
- PM000-1: Planungsunsicherheit, kein Störfall — Friedhofseffekt:.
- PM000-3: Planungsunsicherheit, kein Störfall — Überdehnung:.
- PM000-4: Planungsunsicherheit, kein Störfall — Referenzrot:.

## 6. Premortem (was schiefläuft, wenn das hier scheitert)

1. **PM000-1 Friedhofseffekt:** _(Planungsunsicherheit, kein Störfall)_ Der Sammelordner wächst, niemand räumt ihn, und nach
   sechs Monaten ist er das, was die offenen Checkboxen vorher waren.
   Gegenmittel: Aufnahme nur für echte Menschenarbeit (Aufnahmeregel §2),
   Termin auf Zuruf, Inventar bleibt kurz und ausführbar.
2. **PM000-2 Doppelbuchung:** Eintrag wird hier UND im Ursprungsepic geführt und
   driftet. Gegenmittel: abhaken nur hier (Delegationsprinzip §3);
   `epic-status` zählt Delegationszeilen nicht als offen.
3. **PM000-3 Überdehnung:** _(Planungsunsicherheit, kein Störfall)_ Agentenarbeit wird als „Menschenarbeit“ umgelagert und
   blockiert die Produktarbeit — oder Entscheidungen gehen hier ein und
   fehlen im Entscheidungsprozess.
   Gegenmittel: Aufnahmeregelung §2; Gegenprobe ist der epics-Counter —
   er muss nach Migration nur noch echte Arbeit und Tore zeigen.
4. **PM000-4 Referenzrot:** _(Planungsunsicherheit, kein Störfall)_ Umbenennung/Umnummerierung von Herkunfts-Tasks lässt die
   Bezüge verwaisen. Gegenmittel: voller Dateiname als Herkunft, ID im Klartext.

## 7. Definition of Done (permanent)

Dieses Epic hat keinen globalen Abschluss — es ist leer, wenn der letzte
Eintrag mit Beleg (Messlauf, Checklisten-Zeile mit Datum, Testname) erledigt
oder per dokumentierter Nutzentscheidung geschlossen ist. Jede Aufnahme und
jede Erledigung ist ein Commit mit Verweis auf die Eintrags-ID.

### Übernommen aus EPIC-P96 und EPIC-P105 (2026-12-21)

- [ ] **T000.68 — P96 Fabric: reale Läufe mit Go des Menschen.**
  (Herkunft: [EPIC-P96](EPIC-P96-dark-fabric-entire.md) T96.12)
  Vorab: in der Hub-Config `darkFactory.agentCommand` (Agenten-CLI) setzen, `darkFactory.enabled`
  und die Allowlist `darkFactory.projects` prüfen; sonst startet die Fabric keinen Lauf
  (`no_agent_command`). Dann ein Projekt per `hubctl fabric create <auftrag.json>` anlegen
  (Feature/Bugfix, Greenfield ≥3 Pakete), laufen lassen, `hubctl fabric metrics <id>` lesen; Cancel mitten im Lauf
  prüfen. Beleg: Datum, Projekt-ID, SHA, Kosten/Tokens (wo der Provider sie meldet), Urteil.
- [ ] **T000.69 — P105 Abnahme: ein Dark-Lauf in Slices.**
  (Herkunft: [EPIC-P105](EPIC-P105-dark-lauf-slices-gate-je-aufgabe.md))
  Den nächsten Dark-Lauf (P101-Restschulden) mit einem Epic aus mindestens drei Aufgaben starten:
  ein PR je Aufgabe, gestapelt, Merge in Reihenfolge; ein Slice mit offener `Deps=Mensch`-Abhängigkeit
  endet „wartet auf Mensch“. Beleg: Datum, Lauf-ID, PR-Liste, Urteil.

### Übernommen aus EPIC-P114 (2026-12-23)

- [ ] **T000.70 — P114 Sitzungsregeln und Skill-Vorschlag am Handy.**
  (Herkunft: [EPIC-P114](EPIC-P114-sitzungsregeln-skill-vorschlaege.md) T114.5, T114.9)
  Einstellungen → Sitzungsregeln: Regeltext lesen, Fortschrittsdatei je Projekt ein-
  und ausschalten; ein ungültiger Name bleibt im Gerät. Übersicht → Projekt: Skill-Vorschlag
  mit Ansehen, Anlegen (öffnet Neue Session mit vorbereitetem Auftrag) und Nicht mehr
  vorschlagen. Beleg: Datum, Gerät, Urteil je Gruppe.

### Übernommen aus EPIC-P115 (2026-12-23)

- [ ] **T000.71 — P115 Apps am Gerät: Excalidraw im eigenen Fenster, Übergabe nach Obsidian.**
  (Herkunft: [EPIC-P115](EPIC-P115-apps-kommandozentrale.md) T115.1, T115.4, T115.5, T115.6;
  Einrichtung: [apps-einrichten.md](../docs/apps-einrichten.md))
  Am PC: eine eigene Excalidraw-Instanz über HTTPS eintragen, im eigenen Fenster öffnen, zwei
  unterscheidbare Formen zeichnen, „Hier weiter“ und „Im Fenster weiter“ je einmal; die Zeichnung
  muss nach Rückkehr und Reload erhalten bleiben. Am Handy mit installiertem Obsidian: Vault-Name
  und Zuordnung zum Notizen-Ordner eintragen, den Menüeintrag und „In Obsidian öffnen“ an einer Notiz
  mit Umlaut und Leerzeichen im Namen tippen — die Notiz muss in Obsidian offen sein. Ohne Obsidian
  oder ohne Zuordnung bleibt die Notiz in AncientVoid offen. Beleg: Datum, Gerät, Browser,
  Excalidraw-Version, Urteil je Gruppe.

### Übernommen aus EPIC-P124 (2026-12-25)

- [ ] **T000.72 — P124 Zugang im Chat anlegen: Zertifikat am Handy, von der Karte bis zur bestandenen Probe.**
  (Herkunft: [EPIC-P124](EPIC-P124-zugaenge-im-chat-eintragen.md) T124.6, AC-P124-3;
  Einrichtung: [zugaenge-vermittler.md](../docs/zugaenge-vermittler.md))
  Am Handy (360 × 800) mit eingerichteter Eingabe-Origin: In einer Session scheitert ein API-Aufruf
  an einem HTTPS-Ziel, weil der Wert fehlt. Die Karte muss im Chat stehen (Ziel und Pfad in voller
  Länge). Über NetBird „Zugang anlegen“ wählen. Im Dialog muss das NetBird-Formular
  erscheinen, ohne dass sich ein Browser öffnet. Bei unbekannter App-Adresse darf kein
  Wechsel ins andere Netz erfolgen. Prüfen, ob das Gerät die Zertifikatauswahl im Dialog
  anbietet. Falls erforderlich, „Im Browser öffnen“ ausdrücklich wählen und den Rückweg
  getrennt bewerten. Nach Bestätigung im Vermittler meldet die Probe den Zielstatus,
  die Karte verschwindet und das Ergebnis steht im Chat. Datum, Gerät, Browser und
  Urteil je Schritt festhalten. Keine Werte oder ausgefüllten Formulare aufnehmen.

### Übernommen aus EPIC-P123 (2026-12-25)

- [ ] **T000.73 — P123 Sitzungsstand am Handy: Etikett, Zähler und Hintergrundläufe.**
  (Herkunft: [EPIC-P123](EPIC-P123-sitzungsstand-auf-einen-blick.md) T123.5, T123.7, T123.9)
  Am Handy nach einem Rollout auf einen Stand ab dem Merge von #1760: An den Karten der
  Übersicht steht ein Etikett mit Faktenzeile („nicht committet“, „gemergt“, „arbeitet“ …),
  Zahlen nur, wo gemessen wurde. Die Projektansicht zählt je Gruppe und nennt die blockierten
  Titel zuerst; Hintergrundläufe stehen mit Name, Laufzeit und Herkunft an der Karte, in der
  Projekt- und Hostsansicht und im Handy-Fenster. „Erledigt“ und „Erledigt aufheben“ sitzen im
  Kartenmenü und im Session-Kopf, ein Merge setzt es nie. Eine Session mit losgelöstem Kopf sagt
  „hinter main“, nicht „vor main“. Beleg: Datum, Gerät, Browser, Urteil je Gruppe.

### Übernommen aus EPIC-P125 (2026-12-25)

- [ ] **T000.74 — P125 Apps des Rechners: Übernahme aus dem Starter, Fenster wie im Starter.**
  (Herkunft: [EPIC-P125](EPIC-P125-apps-des-rechners-im-starter.md) T125.8, AC-P125-6;
  Einrichtung: [apps-einrichten.md](../docs/apps-einrichten.md))
  Am PC des Nutzers mit Omarchy nach einem Rollout auf einen Stand ab dem Merge von P125: Unter
  Einstellungen → Apps steht „Vom Starter übernehmen“ und führt die Einträge des Starters auf,
  ausgeblendete fehlen. Mehrere auf einmal übernehmen: Sie stehen mit ihrem Symbol unter „Apps“.
  Ein Tipp öffnet dieselbe App wie ein Tipp im Starter — gleiches Fenster, gleiches Thema; ist
  die App schon offen, kommt es nach vorn. Ein Terminal-Eintrag öffnet das Terminal von Omarchy.
  Am Handy geöffnet, erscheint das Fenster am PC und AncientVoid meldet es. Abgleich der Liste
  mit dem Starter (gleiche Einträge, gleiche Reihenfolge der Namen). Beleg: Datum, Gerät,
  Urteil je App-Art (Web-App, Programm, Terminal).

- [ ] **T000.75 — BUG-0478 Kopieren am Handy: Taste neben dem Wort, Rückfall ohne Clipboard-API.**
  (Herkunft: [BUG-0478](../bugs/bug-0478-kopieren-am-handy.md), Abschnitt „Handoff“)
  Am Handy nach einem Rollout auf einen Stand ab dem Merge von BUG-0478, in einer fertigen
  Session: „Kopieren“ unter einer Antwort einmal genau auf das Wort tippen und einmal deutlich
  darunter. Beide Male muss „Kopiert“ stehen und der Text lässt sich in einer anderen App
  einfügen. Einen Absatz markieren: Der Flash „In die Zwischenablage kopiert“ muss kommen.
  Steht „nicht erlaubt“, Gerät und Browser notieren — dann lehnt die Clipboard-API dort auf
  einem Weg ab, den die Emulation nicht zeigt. Beleg: Datum, Gerät, Browser, Urteil je Schritt.

- [ ] **T000.76 — P126 Befehle aus dem Chat am Handy.**
  (Herkunft: [EPIC-P126](EPIC-P126-befehle-aus-dem-chat.md) AC-P126-9)
  Am Handy `! pwd` tippen und senden: Autokorrektur und Tastatur lassen `!` und Leerzeichen in
  Ruhe, die Karte zeigt den Arbeitsordner der Session. `! sleep 60` senden und „Stoppen“. An
  einem Shell-Code-Block „Übernehmen“: Das Feld ist gefüllt, nichts läuft vor dem Senden.
  Beleg: Datum, Gerät, Urteil.

### Übernommen aus EPIC-P97 (2026-12-27)

- [ ] **T000.77 — P97 Freigabe am Handy für `sudo` außerhalb der Liste.**
  (Herkunft: [EPIC-P97](EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md) T97.11, AC-P97-9)
  Einen `sudo`-Befehl außerhalb der Freigabeliste auslösen: Die Freigabe kommt
  am Handy und wird dort erteilt bzw. abgelehnt; ein Agent unter dem
  Nutzerkonto kann sie nicht selbst bedienen (Hub-Freigaben genügen dafür
  nicht, ADR-0139). Beleg: Datum, Gerät, Urteil je Schritt.

### Übernommen aus EPIC-P111 (2026-12-27)

- [ ] **T000.78 — P111 Erster Echtlauf mit Kai.**
  (Herkunft: [EPIC-P111](EPIC-P111-swarm-teams-ueber-privates-vpn.md) T111.13)
  Team anlegen, Kai tritt bei, gemeinsame Session (sobald T83.14 da ist),
  Entzug, Neuanlage. Protokoll unter `docs/` ohne Hostdaten. Beleg: Datum,
  Urteil je Schritt.

### Übernommen aus EPIC-P118 (2026-12-27)

- [ ] **T000.79 — P118 Lokale Modelle am Handy.**
  (Herkunft: [EPIC-P118](EPIC-P118-lokale-modelle-zustand.md) T118.9, AC-P118-1/3/7)
  Karte „Lokale Modelle“ und Zeichen am gewählten Modell auf dem Handy
  prüfen: Zeitstempel ohne Netz, Zeichen folgt dem gewählten Modell.
  Beleg: Datum, Gerät, Urteil.

### Übernommen aus EPIC-P127 (2026-12-27)

- [ ] **T000.80 — P127 Modellwechsel am Gerät.**
  (Herkunft: [EPIC-P127](EPIC-P127-modellwechsel-jede-kombination.md) T127.5, AC-P127-4/5)
  Die Kombinationen aus T127.5 am Gerät nachspielen: Wechsel mit Beleg, und
  bei nicht wechselbaren Adaptern nennt die PWA den Grund. Beleg: Datum,
  Gerät, Urteil je Zelle.

### Übernommen aus EPIC-P128 (2026-12-28)

- [x] **T000.82 — P128 Aussehen und Leiste am Gerät.**
  (Herkunft: [EPIC-P128](EPIC-P128-arbeitsplatz.md) T128.2/T128.3/T128.15/T128.20, AC-P128-13/17)
  Am PC und am Handy, je hell und dunkel: Würfel und Farbverlauf stören
  beim Lesen nicht, das Scrollen langer Sessions ruckelt nicht, beide
  Schalter unter Einstellungen → Darstellung wirken sofort. Der Würfel in
  der Kopfzeile ist gut erkennbar. Eine angepasste Leiste blieb nach dem
  Update erhalten. Beleg: Datum, Gerät, Urteil je Thema.
- [x] **T000.83 — P128 Weitere Bildschirme am Arbeitsplatz.**
  (Herkunft: [EPIC-P128](EPIC-P128-arbeitsplatz.md) T128.16–T128.19, AC-P128-14/15/16)
  Mit zwei oder drei echten Bildschirmen: „Weiterer Bildschirm“ unten in
  der Leiste, Fenster auf den anderen Bildschirm ziehen, Sessions hin und
  her tauschen, Browser neu starten und wieder öffnen. Eine neue Frage
  tönt nur einmal. Auf ruhigem Rechner (Load unter 2)
  `K2_DESKS=3 node scripts/k2-tiles.mjs 600`. Beleg: Datum, Browser,
  Urteil, Messwerte.
- [x] **T000.84 — P128 Tasten und Sprache am Gerät.**
  (Herkunft: [EPIC-P128](EPIC-P128-arbeitsplatz.md) T128.10–T128.14, AC-P128-9 bis AC-P128-12)
  Mit echtem Mikrofon Alt+B drücken und „zeig alle Sessions“ sagen, danach
  „antworte: weiter so“: das Erste läuft gleich, das Zweite erst nach Enter.
  Beide Erkennungen prüfen (Lokal, Browser), je zehnmal die Zeit vom letzten
  Wort bis zum Text nehmen (K6: höchstens 1,5 s). Am Handy: ein Hinweis
  nennt nur einen Satz, nie eine Taste. In Firefox und auf einem Mac: Alt+S,
  Alt+J, Alt+A, Alt+B. Beleg: Datum, Gerät, Browser, Urteil, Zeiten.
- [x] **T000.85 — P128 Terminal, Dateien und Notizen am Gerät.**
  (Herkunft: [EPIC-P128](EPIC-P128-arbeitsplatz.md) T128.4–T128.6, AC-P128-3, AC-P128-4, `sim/P0002`, `sim/P0003`)
  Android und iPhone: Terminal verbinden, Bildschirmtastatur fünfmal öffnen
  und schließen. Beide Tastenreihen bleiben erreichbar, der Text im Prompt
  bleibt stehen. Text markieren und kopieren: „Kopiert“ erscheint nur, wenn
  er wirklich in der Zwischenablage liegt. „Als Text“ öffnen und mit den
  Griffen des Geräts markieren. Zwei Zeilen über die Tastatur-Zwischenablage
  einfügen: erst der Dialog, dann der Prompt, kein Start ohne Enter.
  Notiz im Flugmodus ändern, App schließen, wieder online öffnen: „Weiter-
  schreiben“ zeigt den Text. Beleg: Datum, Gerät, Browser, Urteil.
- [x] **T000.86 — P128 Provider und Automationen mit echten Zugängen.**
  - Provider-Status öffnen: Jedes eingerichtete Konto steht da, auch ein zweites Konto desselben Programms.
  - Ein Programm am PC abmelden, „Neu prüfen“ drücken. Meldet es den Fehler im Katalog, steht „Zugang prüfen“ oben; sonst bleibt die Anmeldung „unbekannt“, nie „angemeldet“ ohne Beleg.
  - Kontingent mit der Anzeige des Anbieters vergleichen, vor und nach dem Ende eines Fensters.
  - Eine Automation für die nächsten Minuten anlegen, die zwei Termine notieren, aktivieren: Beide starten zur genannten Zeit.

### Übernommen aus EPIC-P110 (2026-12-28)

- [ ] **T000.87 — P110 Netz-Cockpit ausrollen: Sonde, Stempel, Restic, Soll.**
  (Herkunft: [EPIC-P110](EPIC-P110-netz-cockpit-traumzyklus.md) T110.3/T110.4/T110.6/T110.19, AC-P110-2/4/7)
  - **Sonde auf den Hosts ohne Hub (NAS):** `ssh <nas> 'cat > ~/ancientvoid-netz.sh' < scripts/netz-probe.sh`.
    Je Reihe ein eigener Schlüssel in `authorized_keys`, zum Beispiel
    `command="NETZ_MODUS=abzug /bin/sh ~/ancientvoid-netz.sh",restrict ssh-ed25519 …`;
    `netz.sshHosts` in der Hub-Config mit `identityFile`. Beleg: `GET /api/netz/dienste`
    zeigt den NAS mit Diensten statt „noch kein Abzug“.
  - **Stempel-Liste je Host mit Backups:** `~/.config/ancientvoid/netz-stempel`, je Zeile
    `<Kennung im Soll> <Pfad der Stempel-Datei>`; auf omarchy die beiden Vault-Skripte
    (`.last-content-hash`, `.last-head`) und den Neo4j-Dump. Beleg: AC-P110-4 — beide
    Vault-Skripte mit heutigem Stand, ein älterer Stempel rot.
  - **Restic:** ein Skript, das nur root ändern kann und `restic snapshots --json` mit eigenem
    Passwortfile aufruft; Vermittler-Regel im Abschnitt `sudo` (mit `allowExec`); `netz.restic[]`
    in der Hub-Config. Beleg: `fehlendeQuellen` von `GET /api/netz/state` führt `restic` nicht.
  - **Soll aus dem Vault-SSOT:** in `20_systems/network/SSOT-Netz.md` genau einen Block
    ```` ```datenorte ```` mit Diensten, Backups und Datenorten; `npm run netz:soll -- --ssot <Vault>/20_systems/network/SSOT-Netz.md`,
    das Ergebnis als MR. Beleg: AC-P110-2 — `GET /api/netz/datenorte?klasse=kalt` zeigt Pfade,
    Zugriffswege, Backup-Pfad und letzten Erfolg.

### Übernommen aus EPIC-P129 (2026-12-28)

- [ ] **T000.88 — Sessionstart und persönliche Einstellungen am Gerät.**
  (Herkunft: [EPIC-P129](EPIC-P129-sessionstart-companions-harnesses.md) T129.10, AC-P129-1 bis AC-P129-9)
  Auf Handy und Desktop Tastatur, Entwurfswiederherstellung, Gruppen, Fenster und Quellwechsel prüfen.
  Eigene Figur mit der Anleitung erstellen und zurücksetzen. Mit zwei Konten getrennte Verbindungen
  zu laufenden Diensten und Widerruf prüfen. Empfehlung aus echter Evaluation mit der Session abgleichen.
  Gerät, Version, Eingabelatenz und Abweichungen protokollieren.

### Übernommen aus EPIC-P95 (2026-12-28)

### Übernommen aus sim/P0060 (2026-12-29)

- [ ] **T000.90 — ARTEX: Schlüssel für `glimmer` und `deepseek` in der ARTEX-Konsole nachtragen.**
  (Herkunft: `sim/P0060-artex-hat-nur-ein-llm.md` V1)
  - In der ARTEX-Konsole (http://127.0.0.1:8087) die Profile `glimmer` (Evo-Gateway, Schlüssel wie `halogen`) und `deepseek` (api.deepseek.com, `DEEPSEEK_API_KEY`) öffnen und den Schlüssel eintragen; danach `GET /api/llm/profiles` zeigt beide mit gesetztem Schlüssel.
  - Bis dahin ist nur `halogen` (Flash Next) für Pentest-Läufe nutzbar; die Schalen ohne Schlüssel schlagen laut fehl, statt still zu schweigen.

- [ ] **T000.89 — P95 Kontingent und Strom auf der Provider-Seite am Gerät.**
  (Herkunft: [EPIC-P95](EPIC-P95-kontingent-und-strom-statusseite.md) T95.6/T95.7, AC-P95-3/-5/-6/-11)
  - System → Provider-Status am Handy und am PC öffnen: Je Kontingentfenster von claude/codex stehen Balken, „… % übrig“ und „neu ab <Tag, Uhrzeit, Zone>, in …“; die Zeit stimmt mit der Anzeige des Anbieters überein.
  - Hub neu starten, Seite neu laden: Das Kontingent steht weiter da, mit seinem Alter („vor … min“), nicht „Noch keine Kontingentmeldung“.
  - Die lokale Engine zeigt „Strom“ für 5 Stunden und 7 Tage mit dem Namen des Rechners, auf dem sie läuft; der Wert passt zur Statistik dieses Rechners.

### Übernommen aus EPIC-P131 (2026-12-29)

- [ ] **T000.92 — P131 Inferenz-Seite: alle Modelle des Evo, Echtzeitwerte am Gerät.**
  (Herkunft: [EPIC-P131](done/EPIC-P131-inferenz-alle-lokalen-modelle-echtzeit.md) T131.9 Live-Schritt und T131.10,
  AC-P131-2/AC-P131-3/AC-P131-10/AC-P131-13/AC-P131-15)
  - Voraussetzung am Live-Hub (seit 1.1.2027, [EPIC-P131](done/EPIC-P131-inferenz-alle-lokalen-modelle-echtzeit.md)
    T131.9): Der Live-Hub trägt den Code bereits; es fehlt der Eintrag `{ "id": "evo", "kind": "pool", "url":
    "http://127.0.0.1:18340", "label": "Evo" }` in `inference.engines` der Live-Konfiguration und ein
    Hub-Neustart. Beides greift in den laufenden Hub ein — Freigabe geben oder selbst ausführen (Rezept:
    Skill `hub-neustart-live`).
  - Danach ausliefern: `bash scripts/evo/install.sh` aus einem Checkout ab main `ad67f8bc6` — startet Brücke
    und Pool neu und bringt die Korrekturen BUG-0520 (Vorwärmen meldete „nicht verfügbar“) und BUG-0521
    („belegt 0,0 GiB“ beim Laden) an das Evo.
  - Statistik → Inferenz am Handy öffnen: sechs Chips — Halogen und die fünf Modelle des Pools. Ein nicht
    geladenes Modell zeigt „verfügbar, nicht geladen“ mit Planwert, keine Karten voller „—“.
  - Am Chip eines ladenden Modells: Das Laden-Zeichen ist ein sichtbares Symbol, kein Ersatzzeichen-Kasten
    (im Test-Browser vom 1.1.2027 war es einer, BUG-0522).
  - Solange ein Modell lädt, zeigt die Zustandszeile „lädt“ ohne „belegt 0,0 GiB“ (BUG-0521).
  - In einer Session ein Pool-Modell antworten lassen und die Seite offen lassen: Tempo, Zeit seit dem
    ersten Stück und belegter Speicher wandern alle 2 s; die Einheit heißt „Stücke/s“, wenn die Engine
    keine `usage` meldet. Beleg: AC-P131-3 — zwei Abrufe nacheinander abfotografieren.
  - Modell wechseln (Halogen ↔ Pool): Die Zahlen stehen unter dem neuen Modell mit neuer Uhrzeit, keine
    alten Werte unter dem neuen Namen (AC-P131-10).
  - Netz abschalten: Der letzte Stand bleibt mit Uhrzeit stehen (AC-P131-13). Gerät, Modelle, Abweichungen
    protokollieren.

### Übernommen aus EPIC-P132 (2026-12-29)

- [ ] **T000.91 — P132 Projektgedächtnis: Seite und Zeile am Gerät.**
  (Herkunft: [EPIC-P132](done/EPIC-P132-projektgedaechtnis.md) T132.4/T132.5, AC-P132-6/AC-P132-7)
  - Projekte am Handy öffnen: Die Karte eines Projekts mit neuer Akte oder Entscheidung zeigt eine Zeile mit drei Zahlen
    (Entscheidungen, geprüfte Ergebnisse, Alter der Statusseite), keine offenen Punkte. Ohne Neues fehlt die Zeile ganz.
  - Zeile antippen: Die Seite „Projektgedächtnis“ zeigt vier Abschnitte untereinander und die Lücken. Danach ist die Zeile weg,
    bis wieder etwas Neues kommt.
  - Zeile ausschalten: keine Zeile, keine Lücke, kein Hinweis. Gerät und Abweichungen protokollieren.

### Übernommen aus EPIC-P91 (Abschluss 1.1.2027)

- [ ] **T000.93 — P91 T91.8: Go und Budget für die pstack-Eval-Serie entscheiden.**
  (Herkunft: [EPIC-P91](done/EPIC-P91-dark-factory-loops-pstack-entire-trails.md) T91.8/AC-P91-6, Retro AI-P91-1/-2)
  - Ohne Go bleibt das Profil `pstack` wählbar und aus (Vorgabe `none`); AC-P91-6 ist mit dem Epic-Abschluss
    ausdrücklich vertagt.
  - Vor dem Go lesen: Die Sperrliste der pstack-Playbooks steht heute nur im Prompt (Retro, AC-P91-18 🟡).
    Ist eine mechanische Sperre nötig, ist das ein Auftrag vor der Serie, kein Grund für ein Go.
  - Mit Go: Budget nennen (≥ 5 gepaarte Wiederholungen, Harness und Modell fest) und die Serie als eigenen
    Auftrag starten; die [Vorbereitung vom 2.12.2026](../docs/messlauf/2026-12-02-p91-pstack-eval-vorbereitung.md)
    gilt weiter.
  - Beleg: Datum, Entscheidung (Go, Budget oder erneute Vertagung); nach der Serie ein Bericht unter `docs/messlauf/`.

### Übernommen aus EPIC-P109 (Abschluss 1.1.2027)

- [ ] **T000.94 — P109 Demo-Bündel in Echoes einbetten und die Demo auf dem Handy sichten.**
  (Herkunft: [EPIC-P109](done/EPIC-P109-demo-build-fuer-die-produktreise.md) T109.7, DoD; Retro AI-P109-2)
  - Voraussetzung erfüllt: Der Lauf [53167146981](https://github.com/securesight-ai/AncientVoid/actions/runs/53167146981)
    auf `18c543e80` (1.1.2027, 17:18 UTC) ist insgesamt grün und trägt `echoes-demo` — der erste übernehmbare seit
    #2111. Ein Artefakt hält 14 Tage; ist es abgelaufen, den nächsten grünen Lauf abwarten.
  - Echoes: Artefakt herunterladen, `demo-manifest.json` gegen die Dateien abgleichen (Commit, SHA-256 je Datei), Bündel
    unter `/play/app/ancientvoid/` einbetten. Beleg: Station, Datum, Abgleich ohne Abweichung.
  - Browserlauf in der Welt: Start, Freigaben und eine Session öffnen; eine Freigabe entscheiden; eine neue Session
    anlegen. Das Tour-Signal meldet nur Routen und Inventar-IDs an den erlaubten Ursprung. Beleg: Commit des Bündels, Bild.
  - Handy (412 px): Demo öffnen; der Streifen „Demo · Simulation“ steht unter dem Eingabebereich, nichts rollt quer.
    Beleg: Gerät, Bild.

### Übernommen aus BUG-0445 (1.1.2027)

- [ ] **T000.95 — Fold-Innendisplay: Tastatur bleibt beim Antippen des Chatfelds offen.**
  (Herkunft: [BUG-0445](../bugs/bug-0445-fold-innen-tastatur-schliesst-sich.md), dort „Offen“)
  Am aufgeklappten Fold (Galaxy Z Fold-Serie, Chrome) das Chatfeld antippen: Ein Tipp auf `.composer-input`
  setzt den Fokus, die Tastatur bleibt offen, getippte Zeichen landen im Feld — nicht nur in der
  Desktop-Emulation. Beleg: Gerät, Datum, Urteil je Schritt.
