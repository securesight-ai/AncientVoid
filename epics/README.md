# AncientVoid — Epic-Paket (P0–P4.5 und Planungsentwürfe bis P100; P96 Dark Fabric)

**On hold seit 15.11.2026 (Nutzerentscheid): P30 und P31.** Beide bleiben im Inventar, sind aber aus Empfehlungen für die nächste Arbeit ausgeschlossen.
Keine automatische Wiederaufnahme nach grünen Vorgängern; nur auf ausdrücklichen Nutzerauftrag. Davon abhängige Arbeit bleibt bis zur erfüllten Voraussetzung blockiert; diese Zurückstellung hebt kein anderes Epic-Gating auf.

**Dauerhafte Menschen-Abnahmen (seit 18.11.2026): [EPIC-P000](EPIC-000-testsuite-fuer-menschen.md).**
Epics schließen, sobald Code und automatisierte Tests fertig sind; die verbleibende Menschen-Abnahme (Gerät, echte Stimmen/Remotes,
Nutzer-Verifikation) ist dorthin delegiert (Delegationsvermerk „nach P000 verschoben“) und wird nur dort abgehakt. Epics mit reinem
Agentenrest oder offenen Entscheidungen bleiben offen. Die Statusspalten unten sind Stand der Migration; aktuell zeigt `npm run epics:status`.

**Erstellt:** 12.09.2026 · **Basis:** PRD AncientVoid v1.0 (2026-09-12-PRD-Unified-AI-Agent-Command-Center.md)
**Workflow:** Vault-Standard — jedes Epic enthält Premortem, Messlatten-Bezug (K1–K10), Definition of Done.

**Bestandsaufnahme 2026-09-21:** [Audit mit Code-Evidenz, UI-Sichtung und
Laya-Bewertung](../docs/remote-control-audit-2026-09-21.md). „Implementiert“
ist nicht gleich „Exit-Kriterien grün“: P0/P1/P1.5/P1.6 haben offene reale
Abnahmen; P2/P3 dokumentierte Teillücken; P4 externe und Release-Restarbeit.
Der Offline-Reload-Fehler [BUG-0015](../bugs/bug-0015-offline-reload-token-gate.md)
blockiert K10. Historische grüne Überschriften sind keine Vollumfang-Freigabe.

## Enthaltene Epics

| Datei | Phase | Titel | Dauer (Agenten-Wochen) |
|---|---|---|---|
| [P000 — Testsuite für Menschen (Abnahmen durch Nutzer und Contributor)](EPIC-000-testsuite-fuer-menschen.md) | Dauerhaft offenes Sammel-Epic (Nachfolger des P35-Endabnahme-Blocks): alle Menschen-Testabnahmen mit Herkunftsbezug — Gerätetermine, echte Stimmen/Remotes, Nutzer-Verifikation fester Bugs; Epics schließen ohne ihre Menschen-Abnahme mitzunehmen | permanent, öffnet nie; Aufnahme nach Aufnahmeregel §2 | laufend |
| done/EPIC-P0-hub-kern.md | P0 | Hub-Kern: Sessions, EventStore, tmux-Worker, Tailscale-serve, PWA-Gerüst | 1 |
| done/EPIC-P1-claude-codex-monitor.md | P1 | Adapter claude + codex, Monitor-Dashboard, Chat-Tail mit Filtern | 1–1,5 |
| done/EPIC-P1.5-control-center-ux.md | P1.5 | Kontingent statt Budget, Projekt-Autoerkennung, Sprach-Composer, Skill-Overlay | 1–1,5 |
| done/EPIC-P1.6-futuristic-ui-system.md | P1.6 | Futuristisches UI-System: Bottom-Dock, Bericht-Ansicht, Design-System-Referenz | 1 |
| done/EPIC-P2-diff-approvals-budgets.md | P2 | Diff-Ansicht, Approval-Gates, Budgets, Messlatten im CI | 1 |
| done/EPIC-P3-adapter-flotte-sprachsuche.md | P3 | swarm/zai/local-llm-Adapter, cursor-clip, Sprachsuche + Prompt-Composer | 1,5 |
| done/EPIC-P4-brain-windows-mcp-oss.md | P4 | Brain-Digest-Skill, gpubox/Windows, MCP-Gateway, Veröffentlichungs-Aufbereitung (source-available) | 1–2 |
| [EPIC-P4.5-testing-observability.md](done/EPIC-P4.5-testing-observability.md) | P4.5 | Testpyramide, write-tests-Skill, strukturiertes Logging, Health/Ready/Metrics | 0,5–1 |

## Vollständige Fernsteuerung — Planungsentwürfe vom 2026-09-21

Alle folgenden Epics sind **offen / Umsetzung blockiert**. Der ausdrückliche
Auftrag, für sämtliche Lücken Epics zu schreiben, erlaubt ihre Planung vor
Abschluss der Vorgänger; er hebt kein Umsetzungs-Gate auf. Bestehende Restarbeit
bleibt unter ihren ursprünglichen Task-/AC-IDs (Zuordnung: Audit §7, Gate G0).
Kein zweites Häkchen für bereits umgesetzte Funktionen, keine neue Architektur
ohne ADR bei späterer Implementierung. Schätzungen ohne G0-Restarbeit.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P5 — Session-Discovery, Handoff, Recovery](done/EPIC-P5-session-discovery-handoff-recovery.md) | dieselbe Session PC↔Handy, auch nach Neustart — **abgeschlossen 2026-09-23** (Retro) | P4.5 grün; P4-externe Restpunkte bleiben offen | 2–4 |
| [P6 — Multi-Host-Flotte](done/EPIC-P6-multi-host-fleet.md) | alle eigenen Rechner in einer Oberfläche — **abgeschlossen 2026-09-23** (Retro) | P5 grün | 1–2 |
| [P7 — Harness-/Tool-Parität](done/EPIC-P7-harness-tool-parity.md) | echte Rückfragen/Freigaben, Anhänge und Tools — **abgeschlossen 2026-09-24** (Retro; aider/Swarm → P12) | P6 grün | 2–4 |
| [P8 — Mobiler Arbeitsplatz](done/EPIC-P8-mobile-workspace-ux.md) | einfache UI, Inbox, Entwürfe, Push/Offline — **abgeschlossen 2026-09-24** (Retro; Gerätetests → P12) | P7 grün | 1–2 |
| [P9 — AI-Steuerung und Eingaben](done/EPIC-P9-ai-command-input.md) | jeder Hub-Flow per natürlicher Sprache/Text — **abgeschlossen 2026-09-24** (Retro) | P8 grün | 1–2 |
| [P10 — Echtzeit-Sprache und Laya](done/EPIC-P10-realtime-voice-laya.md) | lokale Streaming-STT, gemessene Laya-Entscheidung | P9 grün | 1–3 |
| [P10.5 — Medien- und Video-Analyse](done/EPIC-P10.5-media-video-analysis.md) | YouTube/Videos: Transkript, Schlüsselbilder, Kapitel, Zusammenfassung als Session-Material | P7 T7.10 + P10 grün | 1–3 |
| [P11 — Desktop-Companion](done/EPIC-P11-desktop-companion.md) | systemweite Eingabe und definierte GUI-Flows | P10 grün | 2–4 |
| [P12 — Betriebsreife](done/EPIC-P12-operational-readiness.md) | Verschlüsseltes Produktivbackup + isolierter Restore belegt; Code und Doku gemergt (!112–!115); **offen: externe Geräte-/Provider-Abnahmen** (T12.1–T12.5, T12.7, T12.8, T12.10, T12.12) | P11 abgeschlossen mit Restnachweisen | 1–2 |
| [P13 — Hermes-Adapter](done/EPIC-P13-hermes-adapter.md) | Hermes Agent als CLI-Adapter (Spawn/Resume/Events, live verifiziert 03.10.2026) — **abgeschlossen 2026-10-03** (Ralph-Loop) | P3-Adaptermuster | 1 |
| [P14 — Session-Worktree-Hygiene](done/EPIC-P14-session-worktree-hygiene.md) | Archivieren räumt saubere Worktrees auf, `hubctl worktrees [prune]` — **abgeschlossen 2026-10-08** (produktiver `prune --apply` steht aus) | keine fachliche (BUG-0027 behoben) | 0,5 |
| [P15 — Session-Steuerung](done/EPIC-P15-session-steuerung.md) | Modus/Modell wählen, Pause, Queue, Sync Handy↔PC, klare Titel — **abgeschlossen — Entscheidung nach P000 verschoben (ADR-0034)** (ADR-0033/0034/0035; Live-Sync am PC offen, Entscheidung bei Jan) | keine offene | 1–2 |
| [P16 — Handy-Abnahme](done/EPIC-P16-handy-abnahme.md) | E2E auf dem Pixel 9 Pro XL: Token-Seite, DevTools-Abbruch, Code-Suche; Querformat-Lauf nicht als Produktbefund — **abgeschlossen mit Restabnahmen in P35 (T35.10)** | P15-Code liegt; P12-Geräteabnahme bleibt offen | 0,5–1 |
| [P17 — Laufzeit-Robustheit](done/EPIC-P17-laufzeit-robuheit.md) | Resume-Referenzen im Adapter-Contract, Wait-Pinning/-Idempotenz, stabile `ANCIENTVOID_*`-Pane-Marker (Herdr-Ideen, Option C der [Evaluation 2026-10-26](../docs/herdr-evaluation-2026-10-26.md)) — **abgeschlossen 2026-10-26** (ADR-0036/0037; AC-P17-1: 100 % Marker-Zuordnung in 282 ms) | keine fachliche (P13/P14-Präzedenz, läuft neben P12) | 1–1,5 |
| [P18 — Desktop-Workspace](done/EPIC-P18-desktop-workspace.md) | Widescreen ohne 1680-px-Deckel, bis zu vier Sessions als Kacheln (Layouts 1/2/1+2/2×2), Tastatur nach Hyprland-Art, Persistenz pro Gerät, K2 mit vier Kacheln — **abgeschlossen 2026-10-27 (Roll-out nach P000 verschoben)** | keine fachliche (baut auf P8-Split, AC-P8-6) | 1–1,5 |
| [P19 — Loop / Dark Factory](done/EPIC-P19-loop-dark-factory.md) | Auswahldimension „Loop“: `securesight-factory` (vormals Entwurfsname securesight-harnez; Orchestrator `self`/Hermes) und `aSPARK-Factory` (MQTT-Leitstand, Modus dark) als austauschbare `LoopConnector`-Pakete ([ADR-0038](../docs/adr/0038-loop-dark-factory.md), [Analyse](../docs/loop-analyse-2026-10-27.md)) — **gebaut seit 2026-10-28 (T19.1–T19.8: Contract, `loopAsAdapter`, beide Connectors, Auswahl, Abzeichen, Panel); Messlauf und Retro 2026-10-28 (3 🟢 / 5 🟡), manuelle Handy-Abnahme offen** | keine fachliche (P13/P14/P17-Präzedenz); P18 noch offen, Gating-Frage im ADR | 2–3 |
| [P20 — Oberflächen-Feinschliff](done/EPIC-P20-oberflaeche-feinschliff.md) | Vollbreite-Diff, Zoom, Einstellungen-Zugang, schimmernde Kontextleiste — **abgeschlossen 2026-10-27 (Rest Roll-out je Host nach P000 verschoben)** | fachlich keine | 3–4 |
| [P24 — pi, omp, maki](done/EPIC-P24-pi-omp-maki.md) | Erkennung und Übernahme von pi-, oh-my-pi- und maki-Sessions — **Code abgeschlossen, Live-Abnahme offen** | P5, P22 | 0,5 |
| [P23 — Desktop-Navigation, Reste](done/EPIC-P23-desktop-navigation-reste.md) | „AncientVoid“ führt in die Übersicht (letzte Session markiert), einheitliche Statusleiste am Desktop — **abgeschlossen 2026-10-28 (Roll-out nach P000 verschoben)** | P18, P20, P21 | 0,5 |
| [P22 — Session-Entdeckung](done/EPIC-P22-session-entdeckung.md) | Titel/Vorschau/„läuft woanders“, Suche vor dem Paging, Übernahme ohne Prompt und als Kopie — **Code abgeschlossen, Live-Abnahme offen** | P5, P21 | 0,5 |
| [P21 — Icon-Leisten, Übergabe, Metriken, Fragen](done/EPIC-P21-icon-leiste-uebergabe-metriken-fragen.md) | Desktop-Icon-Leisten und klickbare Kürzel (fertig), Provider-Ausfall erkennen und übergeben, Lauf-Metriken mit Restzeit-Schätzung, Fragen-Dialog — **Code abgeschlossen** | keine fachliche | 1–2 |
| [P25 — Slash-Commands](done/EPIC-P25-slash-commands.md) | Harness-Commands (/clear, /compact …) steuerbar im Composer: `capabilities().commands` ([ADR-0042](../docs/adr/0042-slash-commands-im-adapter-contract.md), [Analyse](../docs/slash-commands-analyse-2026-10-29.md)), Autocomplete scope-gefiltert, Fail-loud-Hinweis statt stiller Fehlleitung — **Mechanik abgeschlossen 2026-10-29; Live-Verifikation der CLI-Listen offen (T25.6-Rest)** | keine fachliche | ~1 |
| [P26 — Factory-Integration](done/EPIC-P26-factory-integration.md) | `securesight-factory` Ende-zu-Ende aus AncientVoid: Projekt anlegen (PRD → `factory init`), Lauf auslösen (Treiber-Session `/factory` + Beobachter-Loop), beobachten, Rückfragen beantworten, human-only steuern; Connector-Modus `project` (Zielprojekte ohne `betrieb.py`), Namensbereinigung — **Code abgeschlossen 2026-11-09 (T26.1–T26.10, AC-P26-1…9 belegt); manuelle Abnahme mit echter Factory `not_run`** | keine fachliche offene (P19 gebaut, manuelle Abnahme offen; P7, P25) | 2–3 |
| [P27 — Unterbrochene Sessions](done/EPIC-P27-interrupted-sessions.md) | Unterbrechungen (Worker-Kill, Hub-Restart, Adapter-Down) als Status `interrupted` mit Grund sichtbar machen, offene Züge ordentlich per `session.turn_end(interrupted)` abschließen (Endreport stimmt), im Chat Weitermachen (ADR-0036-Resume, Mensch-ja/Agent-nein) oder Archivieren anbieten; Auto-Resume nur deklarativ sicher (`resume.auto`) — **abgeschlossen (05.11.2026, [MR !293](https://gitlab.com/SiLenT_Tz/AncientVoid/-/merge_requests/293), 1181 Tests / 295 E2E-Pässe, K8 grün); CI-Quota-Befund an P28 übergeben** | keine fachliche offene (P5/P15/P17 als Basis; parallel zu P26, Präzedenz P13/P14/P17) | ~1 |

„Alle / 100 %“ bezieht sich auf die Pflichtmatrix aus Audit §4. Eine unbekannte
oder technisch blockierte Fähigkeit verhindert diesen Claim; Monitor-only und
Kontext-Fork zählen nicht als native 1:1-Steuerung. Mac ist bisher Demo-Kontext,
kein bestätigter zusätzlicher Zielhost.

## Paseo-Impulse — Planungsentwürfe vom 2026-11-05

Ausdrücklicher Planungsauftrag auf Basis der
[Vergleichsanalyse](../docs/2026-11-05_paseo-vs-ancientvoid.md).
[Bestandskorrekturen, Quellen und Entscheidungsregister](../docs/2026-11-05_paseo-umsetzungsplanung.md)
erläutern den Umfang. **Alle sechs Epics sind Planungsentwürfe, Umsetzung gesperrt.**
Die Planung hebt keine Vorgänger-Abnahme auf; P27 und dessen wirksame
Vorgänger-Exits müssen vor Start von P28 nachweislich grün sein. Historische
Statuszeilen gelten nicht als aktueller Abschlussnachweis.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P28 — Reproduzierbare CI](done/EPIC-P28-reproduzierbare-ci.md) | Diagnose, isolierter Runner, vollständige Gate-/K8-Evidenz — **abgeschlossen (06.11.2026)**: selbstverwalteter Docker-Runner `av-docker` ([ADR-0049](../docs/adr/0049-selbstverwalteter-ci-runner.md)), Gate-Parität inkl. K8 20×30 in `verify`, Skip-Bericht in `e2e`, zwei Negativproben rot, drei SHA-gebundene grüne Gesamtläufe (8895473), 5 CI-Funde als BUG-0092–0096 | P27 samt Vorgänger-Exits grün | 1–2 |
| [P29 — Worktree-Workspace-Runtime](done/EPIC-P29-worktree-workspace-runtime.md) | Manifest, Dateiübernahme, Setup/Teardown, Services/Ports, mobiler Zugang — **abgeschlossen 07.11.2026 (T29.1–T29.7, AK-Matrix 6× 🟢, Retro angehängt; Doku-Nachzüge als AI-P29-1/2 eingestellt)** | P28 grün; P2/P14/P26 geprüft | 3–5 |
| [P30 — Adapter-/Sink-Plugins](on-hold/EPIC-P30-adapter-sink-plugins.md) | Manifest, lokale/Git-Installation, Testkit, sicherer Lifecycle — **On hold seit 15.11.2026; nicht einplanen** | P29 und P34 grün | 2–3 |
| [P31 — ACP-Provider-Katalog](on-hold/EPIC-P31-acp-provider-katalog.md) | kuratierte Provider, explizite Probe, getrennte Fähigkeitsnachweise — **On hold seit 15.11.2026; nicht einplanen** | P30 grün | 2–3 |
| [P32 — Mobile-Client-Entscheidung](on-hold/EPIC-P32-mobile-client-entscheidung.md) | Gerätebefund + Go/No-go; optional interne Android-Shell — **Evaluations-Exit „vertagt" 2026-11-08** ([Dokument](../docs/2026-11-08_p32-evaluations-exit.md)); T32.3–T32.6 gesperrt bis neues Go | P12/P16 geprüft (P31 per Umpriorisierung 08.11.2026 nach P36) | 0,5–1; optional +2–4 |
| [P33 — Englischer Einstieg](on-hold/EPIC-P33-englische-einstiegsdokumentation.md) | Bedarfsentscheid, README/Contracts/Quickstart; keine Publikation — Evaluations-Exit „vertagt" 2026-11-08; **Doku-Kern per GO durch P62 T62.4 eingelöst** (16.11.2026: englischer Guide `docs/guide/README.md` mit Screenshots); Rest von T33.2–T33.4 (Übersetzung weiterer Einstiegsflächen) bleibt bis zu einem neuen Go gesperrt | P32-Evaluations-Exit „vertagt" abgenommen (08.11.2026) | 0,5–1,5 |

Neue Kette: **P27 → P28 → P29 → P34 → P35 → P30 → P31 → P32 → P33** (P34 auf Entscheidung vom 2026-11-07 eingeschoben, P35 auf Auftrag vom 2026-11-07, siehe unten; P30 wartet damit zusätzlich auf P34 und P35).
Bei P32/P33 ist ein dokumentierter Evaluations-Exit (No-go/vertagt) vom
Implementierungsabschluss getrennt. Keine Antwort ist kein Go. Bei P32-Go
wartet P33 auch auf den Implementierungs-Exit; bei Vertagung muss der gültige
Evaluations-Exit ausdrücklich festgehalten werden. Keine automatische App-/OSS-Freigabe.

## Arbeitsfläche — eingeplant am 2026-11-07

UI-Epic auf Wunsch von Jan, in die Kette zwischen P29 und P30 geschoben. Es
startet, sobald P29 abgeschlossen ist; P30 wartet auf P34.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P34 — Arbeitsfläche und eigene Fenster](done/EPIC-P34-arbeitsflaeche-und-fenster.md) | Navigation bereinigt, Einstellungen neu mit Farbwähler und Schriftwahl, Session-Erkennung mit echten Projekten plus Codex/Hermes und neuem Design, Kacheln und Werkzeuge als eigene Fenster — **umgesetzt, Gate grün; Live-Abnahme AC-P34-13 (Jan) offen** | P29 grün (P18/P20/P22/P23 als Basis) | 2–3 |

## Harness-Parität — eingeplant am 2026-11-07

Auftrag von Jan nach Nutzermeldung (Resume-Probleme, Popout-Ränder,
gewählter Harness startete nicht, Inventar-Zellen unbelegt). P35 schließt an
die P34-Implementierung an; die offene Live-Abnahme AC-P34-13 wird gemeinsam
mit der P35-Abnahme gemacht. P30/P31 bauen auf dem P35-Contract-Muster auf.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P35 — Harness-Parität: Fortsetzen, Erkennung, Provider-Modularität](done/EPIC-P35-harness-paritaet-fortsetzen-provider.md) | „Weitermachen“ live belegt für claude/opencode/pi/maki/omp/copilot/hermes, Discovery-Lücken belegt oder begründet (copilot-Scanner neu, dsh zstd-begründet), Popout-Vollfläche, gewählter Harness startet tatsächlich, Modell-/Custom-Provider-Muster als Config-Standard (ADR-0054, Fundament für P30/P31) — **umgesetzt 07.11.2026, Gate grün; Live-Abnahme AC-P35-7 (Jan, gemeinsam mit AC-P34-13) offen** | P34-Implementierung grün (Live-Abnahme gemeinsam) | 2–3 |

## Orca-Impulse — Planungsauftrag vom 08.11.2026

[Vergleich](../docs/2026-11-08_orca-vs-ancientvoid.md) und
[Planungsgrundlage mit Codeübernahmeregister](../docs/2026-11-08_orca-epic-planung.md)
halten Nutzerentscheidungen, Bestand und gepinnte Orca-Quellen fest.
**Alle folgenden Epics sind Planungsentwürfe, Umsetzung gesperrt.**
Der ausdrückliche Auftrag erlaubt Planung vor grünen Vorgängern, keine
Implementierung oder Aufhebung offener Abnahmen. PWA bleibt primärer Client;
Voidwarden bleibt separat. Zugang ohne Tailscale ist nur Evaluation, kein
Account-/Relay-/Veröffentlichungsauftrag. Plugin-Basis bleibt P30,
Provider-Katalog P31; P32 erhält die aktuelle PWA-Präferenz.

| Epic | Ergebnis | Vorgänger-Exit | Agenten-Wochen |
|---|---|---|---|
| [P36 — Diff-Review](done/EPIC-P36-diff-review-feedback.md) | Notizen und gesammeltes Agenten-Feedback; vorhandene Zustellung auditieren — **umgesetzt 08.11.2026** (ADR-0055, T36.1–T36.6, Gate grün; Live-Journey am Gerät → Endabnahme-Block T35.16) | P33 grün (Evaluations-Exit vertagt 08.11.2026) | 1–2 |
| [P37 — GitLab-Kontext](done/EPIC-P37-gitlab-review-ci.md) | Issues, MRs, CI und Review-Rückgabe | P36 grün | 2–3 |
| [P38 — Session-Arbeitsort](done/EPIC-P38-session-arbeitsort.md) | Eigener Worktree oder Projekt direkt; Sandbox getrennt — **umgesetzt 09.11.2026** (ADR-0057, T38.1–T38.5, Gate siehe Epic; echte Scratch-Repo-Abnahme mit Harness offen → Endabnahme-Block) | P37 grün | 1–2 |
| [P46 — Projekt-Explorer/Dateiansicht](done/EPIC-P46-projekt-explorer-dateiansicht.md) | Rechte Sidebar, vollständige Datei-/Formatansichten und Sprachdiagnosen — **umgesetzt 01.12.2026** (ADR-0058: Baum, Text-/Bytezugriff, Viewer inkl. Markdown/JSON/CSV/Notebook/Office/ZIP, Syntaxfarben, Diagnosen, Datei-Feedback, Projekt-Root-Hash-Route/Popout, Offline-Bereichsstatus, Remote-Projektliste; Geräte-/Pixel-Abnahme → P000) | P38 grün | 3–5 |
| [P39 — Browser-Testarbeitsplatz](done/EPIC-P39-browser-testarbeitsplatz.md) | Host-Chromium in der PWA: Navigation, Tests, Design-Auswahl — **umgesetzt 09.11.2026, Geräte-/Tailscale-Abnahme ausstehend** (ADR-0059) | P46 (Abnahme ausstehend, Start auf Nutzeranweisung) | 3–5 |
| [P40 — Hermes-Orchestrierung](done/EPIC-P40-hermes-orchestrierung.md) | Gemischte Harnesses/Provider mit Tasks, Dispatches, Fragen | P39 grün | 3–5 |
| [P41 — Automationen](done/EPIC-P41-automationen.md) | Zeitpläne, Vorprüfungen, Verlauf und Recovery. **Abgeschlossen 16.12.2026**, Live-Konto nach P000 verschoben (T000.58). | P40 grün | 2–3 |
| [P42 — Android-Testgeräte](done/EPIC-P42-android-testgeraete.md) | AVD-/Host-Spike, Bild/Input und Android-Tests — **abgeschlossen 12.11.2026** (echter AVD belegt) | P41 grün | 0,5–1 + 2–4 |
| [P43 — UX Next Level](done/EPIC-P43-ux-next-level.md) | Start als Warteschlange, Session in Zügen, Zustands- und Bewegungssprache, Tablet/PC, Herauslösen überall, Nyx-Blatt; Funktionsinventar als Gate — **Exit grün 11.11.2026** (Closeout: 11 AC grün; Geräte-Reste AI-P43-5 → T35.16, Inventar-Schnellsuche → P51 T51.11, Breiten → P50 T50.6, BUG-0120/0121 offen) | P42 grün | 4–6 |
| [P43.5 — Quellenchips/Presets/Layouts](done/EPIC-P43.5-darstellungs-presets-quellenchips.md) | Quellenübergabe in den Prompt, Darstellungs-Presets, benannte Layouts (aus dem bisherigen P43 abgetrennt) — **abgeschlossen 14.11.2026** (T43.5-1–6, sechs AC, Gate/Build/Abnahme/Retro grün) | P43 grün | 1,5–2 |
| [P44 — UI-Plugins](active/EPIC-P44-plugin-panels-themes.md) | Panels/Themes als Erweiterung des P30-Lifecycles | P43.5 grün | 2–3 |
| [P45 — Zugangsevaluation](done/EPIC-P45-zugang-ohne-tailnet-evaluation.md) | Transport/Account-Optionen; expliziter Go/No-go/vertagt-Entscheid — **fertiggestellt 10.11.2026, Exit „No-go“ (kein öffentlicher Zugang; Tailnet bleibt) — [Bericht](../docs/2026-11-10_p45-zugangs-entscheidungsbericht.md)** | P44 grün (Start vorgezogen auf Nutzeranweisung) | 0,5–1 |

Erweiterte Kette: **P27 → P28 → P29 → P34 → P35 → P32 (Evaluations-Exit) → P33 → P36 → P30 → P31 → P37 → P38 → P46 → P39 → P40 → P41 → P42 → P43 → P43.5 → P44 → P45**.
P32/P33 brauchen weiterhin einen ausdrücklich gültigen Evaluations-/Umsetzungs-Exit;
PWA-Präferenz allein schließt sie nicht. AC-P34-13/AC-P35-7 bleiben offen.

**Umpriorisierung 2026-11-08 (Nutzerentscheid Jan):** P32 ist mit dem gültigen
Evaluations-Exit „vertagt" abgeschlossen
([Entscheidungsdokument](../docs/2026-11-08_p32-evaluations-exit.md));
T32.3–T32.6 bleiben bis zu einem neuen ausdrücklichen Go gesperrt. P30 und
P31 waren danach eingeordnet; seit 15.11.2026 sind beide ausdrücklich
**On hold**, ohne automatische Folgearbeit nach P36. P44 baut weiterhin auf
P30 auf. Live-Abnahmen bleiben gebündelt im Endabnahme-Block (EPIC-P35 §8).
P46 wurde auf den Folgeauftrag vom 08.11.2026 zwischen P38 und P39 eingefügt:
rechte Projekt-Sidebar, komplette Dateiansicht und echte Sprachdiagnosen
waren in P43 nicht abgedeckt. Bestehende Epic-Nummern bleiben stabil.
P45 endet mit Evaluation und erfasst den ausdrücklichen Nutzerentscheid getrennt;
ohne Antwort bleibt der Entscheid offen. Eine spätere Implementierung benötigt
einen eigenen Auftrag und Umfang. Zahlen sind grobe Größenordnungen, keine
Terminzusage. Browser/Emulator-Spikes sind kein fertiger Feature-Exit.

## Nutzerauftrag vom 10.11.2026 — Übersicht, Repo-Graph, Knowledge Vault

Ausdrücklicher Implementierungsauftrag von Jan (gleiche Form wie P36-Präzedenz:
Auftrag erlaubt Umsetzung, hebt keine offenen Abnahmen auf). Offene
Live-Abnahmen (Endabnahme-Block T35.16, P46-Reste T46.1/T46.9) bleiben
unberührt; der offene Popout-Rest aus T46.8 wird in P48 mitgebaut und bei
Abschluss in EPIC-P46 nachgetragen.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P47 — Übersicht: Sessions/Projekte/Hosts](done/EPIC-P47-uebersicht-sessions-projekte-hosts.md) | Ansichtsumschalter in der Übersicht, Projekt-/Host-Ansichten, Host-Chips und duplizierte Einstellungen-Schaltfläche weg | keine fachliche offene (P6/P34/P35/P46-Basis) | 0,5 |
| [P48 — Repo-Graph](done/EPIC-P48-repo-graph-pulsierendes-netz.md) | Pulsierendes Datei-Netz im Chat-Fenster (Import-/Verweiskanten, Farbgruppen, tote Dateien, Diagnosen rot), Datei-Tab, Popout-Ziele `graph`/`file` | P47; P46-Dateizugriff/Diagnosen; ADR-0053-Fenster | 2–3 |
| [P49 — Knowledge Vault](done/EPIC-P49-knowledge-vault-notizen.md) | Notizen-Tab mit Ordnerwahl (SettingsStore), Markdown-Editor mit Revision-Guard, Vault-Popout | P47; P48 (Popout-/Datei-Tab-Muster) | 1–2 |


## Zoom-Robustheit — eingeplant am 10.11.2026

Quer-Epic (Bugfix-Klasse) aus der Nutzermeldung „doppelte Scrollbars im
Chat-Fenster" und dem Repo-Scan vom 10.11.2026: Das UI-Zoom-Teilungs-Muster
wurde nach jedem Zoom-Bug einzeln nachgetragen; P50 macht es zur geprüften
Invariante. Läuft parallel zur P47-Kette.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P50 — Zoom-robuste Flächen](done/EPIC-P50-zoom-robuste-flaechen.md) | Fenster füllen bei jedem UI-Zoom exakt, html/body und eigene Fenster scrollen nie, Zoom-Matrix-E2E — **abgeschlossen 11.11.2026** (BUG-0113/0122 done, T50.1–T50.6) | keine fachliche offene (Bugfix-Klasse, Präzedenz P13/P14/P17) | ~1 |

Reihenfolge: **P47 → P48 → P49** (jeweils eigener Feature-Branch/MR nach main); P50 quer als Bugfix-Klasse, P51 quer als Nutzerauftrag.

## Nutzerauftrag vom 11.11.2026 — Vault-Erreichbarkeit, Glocke, Tastatur-first

Ausdrücklicher Planungsauftrag von Jan nach Nutzermeldungen (Vault-Ordner im
Picker unsichtbar/nicht erreichbar + Wunsch nach manueller Pfad-Eingabe;
Benachrichtigungsglocke am PC ins Fenstereck; komplette Tastaturbedienung mit
Hinweis-Overlay, Settings-Schalter und Omarchy-Super-Key-Koexistenz).
Abgestimmte Entscheidungen: Jeder Ordner mit Guards (ADR-0063-Ergänzung), ein
Epic, „?“-Übersicht aus T43.6 hierher gezogen, Alt-Schema +
Hyprland-`pass`-Snippet-Doku statt Grab-Override, Overlay nur bei
existierendem Shortcut. Läuft quer zur Kette (Präzedenz P47–P50).

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P51 — Vault-Erreichbarkeit & Tastatur-first](done/EPIC-P51-vault-erreichbarkeit-tastatur.md) | Jeder Ordner als Vault wählbar (Symlink-sicher, Pfad-Eingabe, ehrliche Fehler, ADR-0063-Ergänzung); Glocke am PC im Fenstereck; zentrale Shortcut-Registry, fehlende Kürzel (Esc/Fokus, View-Wechsel, Listen-Navigation), `?`-Cheat-Sheet, Hinweis-Overlay mit Setting, Omarchy-/Firefox-Kollisions-Doku — **Code abgeschlossen 14.11.2026** (T51.1–T51.9/T51.11; Eck-Glocke löst T8.5-Spaltenposition ab, Split schrumpft unter Toasts statt zu scrollen); Live-Abnahme am Gerät offen | keine fachliche offene (P49/P18/P34 als Basis; Nutzerauftrag) | 2–3 |

Reihenfolge: P51 quer wie P50 (je Aufgabe eigener Branch/MR nach main; ADR-0063-Ergänzung vor dem ersten Verhaltens-Merge).

## Nutzerauftrag vom 12.11.2026 — Repo-Graph als Galaxie

Nutzermeldung: Die Graph-Ansicht wirkt wie ein Kasten; gewünscht ist eine Galaxie nach dem
Vorbild `brain-galaxy`, simpel, mit Suche, genauer Sicht auf Zusammenhänge und Vollbild am
Handy. Läuft quer zur Kette (Präzedenz P47–P51), baut auf P48 auf.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P52 — Repo-Galaxie](done/EPIC-P52-repo-galaxie.md) | Bereiche als Spiralsysteme, Fokus, Suche, Vollbild — **abgeschlossen 01.12.2026 (Bildzeit-Messlauf 23.11., PC-Kachel-Reload grün); Handy nach P000 T000.21** | keine fachliche offene (P48, ADR-0062, ADR-0053) | 1,5–2,5 |

Reihenfolge: P52 quer wie P50/P51 (je Aufgabe eigener Branch/MR nach main).

## Projektdoku und One-Command-Setup — Nutzerauftrag vom 11.11.2026

Ausdrücklicher Auftrag von Jan: README und Screenshots auf echten Stand bringen,
One-Command-Setup (Wizard, **erster Schritt: ersten Provider anbinden**, dazu ein
dedizierter Wizard-Agent), beides als Epic dokumentiert. Quer-Epic ohne fachliche
Abhängigkeit (Präzedenz P50–P52); nur Doku, Setup-Skript und Agenten-Skills — keine
Laufzeit-Architektur. Schwester-Epic: VoidWarden P14 (gemeinsame
Installations-Kaskade, in beiden Epics beschrieben).

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P53 — Projektdoku und One-Command-Setup](done/EPIC-P53-projektdoku-setup-wizard.md) | README mit Ist-/Plan-Stand und Screenshots, wiederholbares Screenshot-Skript (Demo-Hub, secret-frei), `setup.sh`-Wizard + `npm run setup` (Provider zuerst, idempotent, fail loud), Wizard-Skill `setup-wizard`, Zusammenspiel-Abschnitt AncientVoid ↔ VoidWarden — **abgeschlossen 11.11.2026** (MR !379/!380; Retro im Epic; VoidWarden P14 gegengelesen) | keine fachliche offene (Quer-Epic) | 1,5–2,5 |
| [P54 — Ralph-Loop für alle Adapter und LLMs](done/EPIC-P54-ralph-fuer-alle-adapter.md) | Hub-getriebener Ralph-Connector `@ancientvoid/loop-ralph-hub` ([ADR-0110](../docs/adr/0110-ralph-im-hub.md)): Ziel + beliebige promptbare CLI + Turn-Budget im Start-Formular; Saat aus Epic, Grind bis `wartend`; Hermes-Beobachter `ralph` bleibt zweiter Weg — **abgeschlossen 2026-11-22** (PR #281; T54.5 Produktiv-Rauch; T54.6 → T000.31) | keine fachliche offene (Quer-Epic; P19/ADR-0038) | ~0,5 |
| [P55 — Plugin-Toggles in den Einstellungen mit Token-Ersparnis-Nachweis](planned/EPIC-P55-plugin-toggles-token-ersparnis.md) | Plugin-Toggles in den Einstellungen mit belegtem Token-Ersparnis-Nachweis — **Planungsentwurf, Umsetzung gesperrt** (wartet auf Nutzer-Review; P55-Compression bleibt gesperrt) | wartet auf Nutzer-Review | — |
| [P57 — Doku und Onboarding](done/EPIC-P57-doku-onboarding.md) | Diátaxis-Ordnung, Tutorial „Erste 15 Minuten“, generierte Referenz + Drift-Regeln in `check:context`, PWA-Erststart, TTFS-Messlauf (M5-Median 0,5 min automatisch; manuelle Handy-Messung offen), Abgrenzung zu VoidWarden — **abgeschlossen 13.11.2026** ([Recherche](../docs/2026-11-13_doku-onboarding-recherche.md), [TTFS-Bericht](../docs/messlauf/2026-11-13-ttfs.md)) | P53 abgeschlossen (Quer-Epic); P33 bleibt vertagt | 2–3 |

Reihenfolge: P53 quer wie P50–P52 (Epic-Planung als eigener Branch/MR vor der
Umsetzung, damit andere Agenten das Epic sehen; dann Umsetzung je Aufgabe).

## Nutzerauftrag vom 14.11.2026 — Feinschliff, Typewriter, KI-Server-Metriken

Ausdrücklicher Planungsauftrag von Jan (vier Punkte). Recherche mit
Code-Evidenz und Zuordnung: [2026-11-14](../docs/2026-11-14_recherche_verfeinerungen_typewriter_metriken.md).
Zum Zeitpunkt des Planungsauftrags gingen zwei Punkte in die damals offenen
Epics P47 und P43.5 (neue Tasks/AC); andere laufende Epics wurden nicht
angefasst. Die P47-Ergänzung und P43.5 sind inzwischen umgesetzt (14.11.2026).

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P47 — Ergänzung](done/EPIC-P47-uebersicht-sessions-projekte-hosts.md) | Discovery als vierter Umschalt-State der Übersicht, eigener Menüpunkt entfällt (Design-Entscheidung §3.4; Deeplink/Chip bleiben; umgesetzt 2026-11-14); T47.5/T47.6, AC-P47-5/6 | wie bisher (keine fachliche offene) | +0,25 |
| [P43.5 — Ergänzung](done/EPIC-P43.5-darstellungs-presets-quellenchips.md) | Composer-Maximieren-Button als Icon-Button statt Fullscreen-Fläche; T43.5-6, AC-P43.5-6 — **abgeschlossen 14.11.2026, MR !470** | P43 grün (erfüllt) | +0,1 |
| [P58 — Typewriter-Effekt](done/EPIC-P58-typewriter-effekt.md) | Chat und Thinking/Reasoning werden bei Live-Zuwachs getippt; Settings-Schalter; History sofort; K2-Messlauf — **umgesetzt 2026-11-14** (T58.1–T58.6, Gate grün, K2-Messlauf mit Animation PASS; Live-Abnahme am Gerät → Jan) | keine fachliche offene (Quer-Epic; P57 abgeschlossen) | ~1 |
| [P59 — KI-Server-Metriken](done/EPIC-P59-ki-server-metriken.md) | Neue Metrik-Seite: CPU, GPU, Tokens/s, Prefill, Decode, KV-Cache des lokalen KI-Servers; ADR vor Contract-Änderung; Abgrenzung zu P56 | keine fachliche offene (Quer-Epic; P57 abgeschlossen) | 1–2 |

Reihenfolge: P58/P59 quer wie P50–P53 (je Aufgabe eigener Branch/MR nach
main); P47/P43.5-Extras sind mit ihren jeweiligen Abnahmen umgesetzt. Kein Start vor
grünen Exit-Kriterien der wirksamen Vorgänger; P56 bleibt der einzige
Aggregationsort (P59 liefert nur direkte Proben).

## P56 — unabhängiger Statistik-Grundlagenstart (15.11.2026)

Nutzerauftrag: sinnvollsten Start aus P44/P55/P56 wählen. P56 beginnt mit
vorhandenen Zug-/Session-Fakten; T56.1a ist abgeschlossen (24 neue Tests,
vollständiges lokales Gate grün). [Metrikdefinitionen](../docs/statistik-metriken.md)
und [Epic](done/EPIC-P56-statistiken-page-metrik-suite.md). P30/P31 bleiben On hold;
T56.5, Katalognormalisierung/EUR-Preise und P55-Compression bleiben gesperrt.
P56 ist auf dem eigenen Scope **abgeschlossen (01.12.2026, Nutzentscheid;**
Abschluss im Epic §10); die gesperrten Anbindungen werden bei Tor-Freigabe
von P55/P31 aus gezogen, die Nutzerabnahme liegt als P000 T000.22 bereit.
Die Grundlage ist keine Freigabe des gesamten Epics und keine fertige PWA-Seite.

## Nutzerauftrag vom 14.11.2026 — Agenten-Teams (ehemals Runs)

Nutzermeldung nach erster Nutzung der P40-Fläche: Run-Seite visuell
unbefriedigend, Begriff „Run" nicht selbsterklärend; gewünscht: Übersicht
mit Karten je parallel laufendem Agenten (wie Session-Übersicht),
tatsächliche Parallelisierung unabhängiger Aufgaben durch den Koordinator,
vorab wählbare Adapter/Modelle. Entscheidungen (Jan, 14.11.2026): Name
wird **Team** („Factory"/„Orchestrator" kollidieren mit Loop-Factory P19/P26
bzw. Core-Klasse/Hermes-Rolle), Umbenennung überall sauber definiert — auch
Contracts. Quer-Epic auf P40-Basis (Präzedenz P47–P53); der offene P41-Exit
bleibt unberührt, die Automationen-Kopplung wird mitmigriert.
Nummernhinweis: Die Planung lief parallel zum Vier-Punkte-Auftrag auf
veraltetem main-Stand als „P58"; da P58 bereits an das Typewriter-Epic
vergeben war, führt das Epic die Nummer **P60** weiter (Repo-Regel
„Bestehende Epic-Nummern bleiben stabil", Präzedenz P46).

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P60 — Agenten-Teams: Umbenennung, Kartenübersicht, Parallelität, Modellwahl](done/EPIC-P60-agenten-teams.md) | Run→Team vollständig umbenannt (Contracts, `/api/teams`, Policy `team.*`, Journal-Migration, `#/teams`-Redirects), Team-Detail mit Karten je Worker, breite DAGs + belegte Gleichzeitigkeit, Modell-Allowlist mit Formularauswahl (schließt ungeprüfte `task.model`-Lücke) — **umgesetzt 14.11.2026** (ADR-0077, MR !467/!468 + Abschluss-MR; Geräte-Abnahme → Endabnahme-Block) | keine fachliche offene (P40 umgesetzt, Gate grün; Live-Lauf-Block P39 unberührt) | 2–3 |

Reihenfolge: P60 quer wie P50–P53 (je Aufgabe eigener Branch/MR nach main; ADR vor der ersten Contract-Änderung).

## Nutzerauftrag vom 15.11.2026 — Mehrsprachigkeit (Veröffentlichung)

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P61 — Mehrsprachigkeit: Englisch/Spracheinstellung](done/EPIC-P61-mehrsprachigkeit-englisch.md) | Eigen-i18n der PWA (typisierte Kataloge `de`/`en`, `t()`, Sprachwahl pro Gerät, **Default Browsersprache** mit Fallback Englisch, manuell wählbar+persistiert — entschieden 17.11.2026, Sprachliste modular für weitere Sprachen), Nachrichtenschlüssel für Notifications/Push/API-Fehler (ADR vor Contract), `hubctl --lang`, STT-Sprache, Ratchet-Gate gegen hart codierte Strings; gemessen ~2.660 Text-Kandidaten in 134 PWA-Dateien — **abgeschlossen (K2-Nachweis §8, 01.12.2026; Aussetzer nach BUG-0328); K6 en nach P000 T000.29** | keine fachliche offene (Quer-Epic; P60 umgesetzt) | 4–6 |

## Nutzerauftrag vom 16.11.2026 — Öffentliche Anleitung, Videos, Promo-Seite (nach GitHub-Umzug)

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P62 — Öffentliche Anleitung (EN), Feature-Videos und Promo-Seite void.securesight.ai](done/EPIC-P62-public-guide-videos-promo.md) | Feature-Inventar als Contract (`docs/guide/inventory.md` + Drift-Test, AC-P62-1); englischer Guide mit per Playwright reproduzierbaren Demo-Seed-Screenshots (`npm run demo:seed`, `npm run guide:shots`, Hash-Abgleich in CI); deterministischer Leak-Guard (`check:media` + OCR in CI, neuer `pre-commit`, `avt_`-Token-Präfix, Aufnahme-Regeln `docs/demo-media.md`); Video-Pipeline: 8 Skripte mit Sprechtext fertig — **Aufnahme/Publish (YouTube) und Playlist sind Nutzeraufgaben**; statische Promo-Seite `apps/site` (`content.json`, youtube-nocookie, Smoke-Spec) mit Lighthouse-Gates (lokal belegt: Perf 100/A11y 100); Deployment per [ADR-0082](../docs/adr/0082-promo-seite-github-pages.md) (GitHub Pages, github.io-Fallback; CNAME = Nutzeraufgabe); löst P33s Doku-Kern per GO ein — **abgeschlossen 2026-11-21 — Aufnahme/Publish/Playlist und Live-DNS nach P000 verschoben** | keine fachliche offene (Quer-Epic wie P58–P61; P57 abgeschlossen, P60 umgesetzt); P61 unberührt; P30/P31 bleiben On hold | 3–4 |
| [P63 — UI-Konsolidierung: standardisiertes Design-System, Token-Treue, CSS-Hygiene](done/EPIC-P63-ui-konsolidierung.md) | Token-Architektur in drei Schichten (`00-tokens.css`), Leitern, Bausteine `Button`/`Chip`/`Card`/`Sheet`/`EmptyState`, BUG-0187 geschlossen, Ratchets auf 0, `design-system.md` als Vertrag (generierte Token-Tabelle + `design-tokens-fresh`), Probe `e2e/fixtures/ds-probe/`; T63.11 SessionTail-Zerlegung bewusst übersprungen (Premortem 3); Live-Geräte-Abnahme Nutzeraufgabe — **abgeschlossen 17.11.2026** | keine fachliche offene (Quer-Epic; P43 grün) | 1 |
| [P64 — Benachrichtigungs-Glocke: fester Platz im Listenkopf, Glow nach Dringlichkeit](done/EPIC-P64-glocke-listenkopf-dringlichkeits-glow.md) | Glocke am PC aus dem `position: fixed`-Overlay in den Kopf der Übersichtsliste (Flow, symmetrische Insets, 44 px — größer als umliegende Icons), pulsierender Glow nach höchster offener Dringlichkeit aus Semantik-Tokens (rot Fehler/`--err`, gelb offene Frage/`--warn`, grün Lauf beendet/`--ok`), statischer Ring bei `prefers-reduced-motion`, Dringlichkeits-Ableitung rein+getestet, Read-Marks löschen den Glow; Panel-Anker = Glocken-Anker in jedem Layoutzustand (Lücke im 700–1279-px-Bereich geschlossen — nie mittig im Bild), Handy/zugeklappte Liste unverändert in der Fensterecke — **abgeschlossen 2026-11-17** | keine fachliche offene (Quer-Epic); Koordinierung mit P63 (gleiche CSS-Dateien, vor T63.5) | ≤1 |
| [P65 — Status-Sounds: akustische Rückmeldung ohne VoidWarden](done/EPIC-P65-status-sounds.md) | `shared/audio.ts` (WebAudio-Synthese, kein Asset, Autoplay-Unlock, Rate-Limit je Kategorie 10 s), je Status ein eigener Sound aus 3–4 wählbaren Varianten bei neu ankommenden Notifications (Fehler/offene Frage/Lauf beendet/Info, gleiche Taxonomie wie P64-Glow, kein Replay beim Laden), Settings-Abschnitt „Töne“ (Master; je Kategorie an/aus, Varianten-Auswahl mit Vorschau, Lautstärke), Lautsprecher-Stumm-Knopf im Benachrichtigungs-Panel, Vibration am Handy, offline (K10), VoidWarden-Nutzer schalten einfach ab — **abgeschlossen 2026-11-17 (Geräteabnahme nach P000)** | keine fachliche offene (Quer-Epic); nach P64 empfohlen (beide berühren `Notifications.tsx`) | ≤1 |
| [P66 — Metrik-Konsolidierung: alles an einem Ort, aufgeräumt und klappbar](done/EPIC-P66-metrik-konsolidierung-refinement.md) | `#/statistik` wird die eine Metrik-Zentrale: System- und KI-Server-Sektionen aus dem unveränderten `GET /api/aimetrics`-Report (keine zweite Wahrheit), klappbare Sektionen mit Reload-stabilem Zustand, Filter-Dauerhaftigkeit + Zurücksetzen, Design-System-Ratchets grün; EUR (P31)/Compression (P55)/Input-Output-Token-Split (unbelegt) bleiben draußen — **abgeschlossen 2026-11-17 (Nutzerabnahme nach P000)** | EPIC-P56 grün (T56.1a–T56.4, PR #123; T56.6-Abnahme parallel); EPIC-P59 grün | 0,5–1 |
| [P67 — Main-Sync: frischer Main beim Start, laufende Synchronisation, einstellbar](done/EPIC-P67-main-sync.md) | Stufe 1: neue Session startet auf `origin/<Hauptbranch>` (Fetch mit Timeout, Fallback + sichtbares Event, nur auf dem Hauptbranch); Stufe 2: Sync-Engine (hinter/vor, Probelauf per `merge-tree`, Merge mit Abbruch, nur bei wartender Session) und Scheduler (ein Fetch je Projekt) mit Modi `notify`/`ask`/`auto`; Stufe 3: Einstellungen global + je Projekt (Takt, autonom/mit Bestätigung, Auto-Merge), PWA-Indikator „N hinter main“, `hubctl main-sync`; Hub-Checkout selbst aktualisieren bleibt Out — **abgeschlossen 2026-11-18 (T67.1–T67.9, PRs #149–#158); T67.10 Menschen-Abnahme nach P000 verschoben (T000.17)** | keine fachliche offene (Quer-Epic); P30/P31 On hold unberührt | 2–3 |
| [P68 — Prompt verbessern: lokales Modell zuerst, Projektkontext, Skill-Vorschläge pflegen](done/EPIC-P68-prompt-enhance-lokal-skill-pflege.md) | Engine-Kette lokal (`assistant.model`, Auslastung via `/slots`/503) → gewählter Adapter → OpenCode mit sichtbarem Grund je Stufe; gerahmter Projektkontext (Leitfaden, README, Manifest, Skills; ≤ 6 000 Zeichen); Skill-Empfehlung zeigt vorhandene Einträge (`mode: update`), Anpassen/Modell-Vorschlag/Speichern mit Hash-Sperre statt Dubletten (ADR-0089) — **abgeschlossen 2026-11-18 (Live-Abnahme nach P000 verschoben)** | keine fachliche offene (Quer-Epic); P30/P31 On hold unberührt | 1 |
| [P70 — Release-Notes: pro PR nachvollziehen, was geändert wurde und warum](done/EPIC-P70-release-notes-pr-nachvollziehbar.md) | Release-Notes-Seite `#/releasenotes` aus dem lokalen Git-Verlauf (kein Netzwerk, [ADR-0093](../docs/adr/0093-release-notes-aus-git-verlauf.md)): gemergte PRs chronologisch mit Kurzfassung aus der Commit-Notation (Risiko/Absicht/Bereich/Satz, PR-Nummer, ±Zeilen aus einem `git log --merges --shortstat`-Lauf), je PR aufklappbar Was (Branch-Commits `P1..P2` mit eigener Notation, Dateien) und Warum (PR-Beschreibung aus dem Merge-Body); zwei Routen Liste/Detail (K5-Geist, Caps + `truncated`), Subjects ohne Notation roh sichtbar statt gefiltert (fail loud), Session-Worktrees zeigen PRs bis zum Branch-Punkt — **abgeschlossen 2026-11-18 (PR #172, `verify` grün)** | keine blockierende (Quer-Epic; P67 abgeschlossen); P30/P31 On hold unberührt | 0,5–1 |
| [P71 — Issue-Lebenszyklus: Anlegen, Triage, Abarbeiten, Schließen](done/EPIC-P71-issue-lebenszyklus.md) | Standardisierter Lebenszyklus für GitHub-Issues Ende-zu-Ende: Anlage-Klassen normiert (Template/`bug-report`/`nightly-bugs.yml`), Pflicht-Zuordnung jeder Issue zu `BUG-NNNN`/`EPIC-Pn` + Triage-Schritt, `Fixes #`-Verknüpfungspflicht auch für Epic-Task-PRs, automatischer Evidenz-Close für CI-Bug-Issues bei grünem Nightly-Job (`ci-pipeline.mjs closeResolved`), Namespace-Migration der toten Tracker-Links (14 Dateien) und Einordnung/Migration der 11 offenen Issues (#84 geschlossen+Evidenz, #83→BUG-0217, #85→BUG-0218) — **abgeschlossen 2026-11-18 (Live-Auto-Close #100/#102/#103 am 23.11.2026)** | keine blockierende (Quer-Epic wie P58–P70; P70 abgeschlossen); P30/P31 On hold unberührt; P69 durch Umbenennung zu EPIC-000 belegt | 2–3 Agenten-Tage |
| [P72 — Skill-Pflege nach Runs: deterministisch, per Skript, wenig Tokens](done/EPIC-P72-skill-pflege-nach-runs-deterministisch.md) | Bestandsaufnahme 18.11. (232 Sessions, `turn_metrics`, Skill-Zuordnung nur in ≈ 30 Runs, ≈ 39 % Shell-Aufrufe ohne Befehl bei maki/opencode); Token-Diät beim Laden (keine Doppel-Injektion Kette + nativer `/skill`, Kette nur einmal bei `nativeResume`, Contract-Fähigkeit `nativeSkills`); `check:skills` im Gate (Budgets, Links, npm-Skripte, Anker, Regel ↔ Regressionsfall; Altlasten `factory`/`git-workflow`); Skript-Skill-Muster + ≤ 2 Piloten; Run-Extraktor, Regelkatalog mit `scope: project`, Sequenz-Mining → Skript-Kandidaten, Kurator `skills:curate` (≥ 2 Runs, max. 2 Lektionen, Revert bei Rot); Auslöser per Automation-Skriptziel (ADR-0080); kein LLM, kein Auto-Commit — **abgeschlossen 2026-11-21 (T72.1–T72.12; Automation/Pilot nach P000 T000.28)** | keine blockierende (Quer-Epic; P70 grün, P71 umgesetzt, keine gemeinsamen Codeflächen); P30/P31 On hold unberührt | 1,5 |
| [P73 — Issue-Session-Bridge und sichtbare Auto-Jobs](done/EPIC-P73-issue-session-bridge.md) | ADR-0094: Der Hub pollt outbound nach Issues mit Trigger-Label (Standard `session`) und startet je Issue eine eigene Session (Worktree, Datenblock-Prompt unter festen Aufträgen — PRD §8.5); Dedupe/Lebenstatus im Journal (JSONL+Snapshot, K7), Start-/Ergebnis-Kommentar auf der Issue, Schließen bleibt `Fixes #`-PR; `ExternalJobInfo` (flacher Contract, kein Automation-Target) für `GET /api/automations/external` — GitHub-Actions-Läufe (TTL-Cache, K10-staleError) + Bridge-Zustand; PWA-Sektion „Externe Automatismen" mit Offline-Kopie (Snapshot v2); Sync-Marker `labels:`+`forge:` in bug-report-Skill und `docs/issues.md` — **abgeschlossen 21.11.2026 (Status-Sync, Live-Beleg AC-P73-1)** | keine blockierende (Quer-Epic; P71 umgesetzt, liefert Anlage-Klassen/Label-Basis); P30/P31 On hold unberührt; CI-Bugs labelen nicht automatisch (Out) | ~1 |
| [P74 — Knowledge-Anbindung: MCP-Backends, modulare Quellen, teamübergreifender Brain](active/EPIC-P74-knowledge-mcp-brick.md) | [ADR-0096 + Nachtrag](../docs/adr/0096-knowledge-source-mcp-client.md): `KnowledgeSource`-Contract in `packages/contracts` (Quelle = Konfiguration, kein Fabrik-Modul — F5 entschieden); generischer MCP-Client (Streamable HTTP, Auth `none/bearer/header` write-only) verbindet den Hub an JEDEM MCP-Knowledge-Backend (§3.3.1-Tools `kb_overview/kb_search/kb_read` + optional `kb_graph/kb_add`, Fusion/minScore sichtbar, Caps+`truncated`); Wissen-Tab im Notizen-Bereich (`#/notizen/wissen`) mit Offline-Kopie (K10), Schreiben IMMER durchs Freigaben-Gate (auch für Menschen, AC-P74-4), Agenten erreichen die k-Tools über gateway-mcp (`knowledge.list/search/read/add`, Policy `knowledge.read`/`knowledge.add`, K4 < 300 Tokens/Lookup) — AV-Seite umgesetzt (T74.2/3/6/7/9); offen: T74.4 Librarian-MCP-Fassade, T74.5 Konnektor-SDK (Checkpoint, deterministische IDs, Piloten `filesystem-markdown`+`git-repo`), T74.8 Retrieval-Benchmark (EPIC-134) + AC-P74-2 Live-Interop — alles HiveMind-Seite (F8-Schnitt); Phase 3 A2A/Agenten-Teams bewusst Out — **Code steht (AncientVoid), Exit offen (HiveMind-Fassade/Interop/Benchmark; ADR-0096-Nutzerreview = Gate)** | keine blockierende (Quer-Epic; gateway-mcp-Meta-Tool-Muster + P49 Vault-Tab als Anknüpfung); Librarian-Deployment (Kerrigan/Nemesis) als externe Abhängigkeit benannt | 2–3 (+1–2 Librarian-Seite) |
| [P76 — Aktuelle, adapterspezifische Modellkataloge](on-hold/EPIC-P76-adapterspezifische-modellkataloge.md) | Native Quellen je Registrierung, Refresh/Invalidierung, sichtbare Fehler und Fallbacks; 6.2-Verfügbarkeit/Preise eingeordnet, „Kolex“ unbestätigt als Codex vermutet — **Planungsentwurf, Umsetzung gesperrt** | P75 Exit grün; P30/P31 bleiben On hold | 1–2 |
| [P77 — Separate mobile Session-Instanzen](on-hold/EPIC-P77-mobile-session-instanzen.md) | Plattform-Spike, stabile Session-Einstiege
| [P78 — Token-effiziente MCP-Anbindung: Progressive Disclosure statt Tool-Flut](active/EPIC-P78-token-effiziente-mcp-anbindung.md) | ADR-0098-Regel: fixer Contract / Dynamic Tool Search / Code Mode; getriggerter Prototyp erst ab >1 Backend mit >20 Tools |, belegte Session-App-Installation oder benannter Tab-Fallback; Lifecycle/Recovery ohne Hauptfenster — **Planungsentwurf, Umsetzung gesperrt** | P76 Exit grün; P32 bleibt vertagt, P30/P31 On hold | 0,5–1 Evaluation + 1–2 Umsetzung |
| [P79 — Token-Tempo lokaler Inferenz in der PWA](done/EPIC-P79-inferenz-token-tempo.md) | Request-bezogene Verteilungen (Perzentile, KV-Reuse, TTFT) unter Statistik → Inferenz; **abgeschlossen 25.11.2026**, Geräteabnahme in P000 T000.38 | — | — |
| [P80 — Pentest-Seite: Scan ausgewählter Projekte über die SiLenT-Deck-API](done/EPIC-P80-pentest-scanseite.md) | Neue PWA-Seite + Contract/Core-Modul/Hub-Routen; generische MCP-Anbindung (Muster ADR-0096: Backend = Konfiguration, Allowlist-Gate), SiLenT-Deck bleibt Execution-Backend und bekommt MCP-Fassade (SiLenT_Tz EPIC-04/4.9, Übergang HTTP-Adapter); K5 Blob-Grenzen, K7-Journal, K9/K10 Degeneration ohne Deck; LLM-Analyse bleibt im Deck (Injection-Grenze) — **abgeschlossen 25.11.2026, Menschen-Abnahme in P000 T000.37** | keine blockierende (Quer-Epic); P30/P31 On hold unberührt; externe Abhängigkeit: laufendes SiLenT-Deck | 1–2 Agenten-Tage |
| [P81 — Host-Monitoring und Strom: alle Werte aller Hosts](done/EPIC-P81-host-monitoring-strom.md) | Neuer Reiter „Hosts“ unter `#/statistik` (omarchy, evox2, Server, NAS; Watt/kWh ohne Euro), 90 Tage Verlauf, gemeinsame Chart-Bausteine für Statistik/Metriken/Inferenz; powermeter als Stilvorlage, nicht 1:1 — **abgeschlossen 25.11.2026; Live-Sensorabgleich und Geräteabnahme in P000 T000.33** | keine blockierende (Quer-Epic); ADR-0117 vor Contract | 3–4 |

## Nutzerauftrag vom 20.11.2026 — Sprachausgabe (TTS) im Chat

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P75 — Sprachausgabe: Chat-Nachrichten und Fragen vorlesen](done/EPIC-P75-sprachausgabe-chat-vorlesen.md) | Play-Button an Agent→User-Nachrichten (Assistant-Blasen, Frage-/Approval-Karten) synthetisiert über den Hub ([ADR-0097](../docs/adr/0097-sprachausgabe-tts-hub-proxy.md): `POST /api/tts` → derselbe Hivemind-/tts-Dienst wie VoidWardens Nyx-Ansagen, Policy `voice.speak` nur Menschen, Audio transient — K5, Serialisierung max 1 wegen geteilter Box, ehrliche Verfügbarkeitsprobe nach BUG-0214-Muster); TTS-Eintrag in den Einstellungen (SettingsStore, Hörprobe, ohne Restart); kein Auto-Vorlesen, kein Cloud-TTS, kein Ghost-Processing — **abgeschlossen 2026-11-17 (Geräteabnahme nach P000)** | keine fachliche offene (Quer-Epic; P65-Audiobasis) | ~0,5 |

## Nutzerauftrag vom 24.11.2026 — Audit-Räumen (Inventar, Monolith-Schnitt, Härtung)

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P82 — Audit-Räumen: Inventar, Monolith-Schnitt, Härtungsdetails](done/EPIC-P82-audit-raeumen-inventar-schnitt-haertung.md) | Knip-Inventar räumen und `check:knip` ins Gate; `session-manager.ts` entlang Modulnaht teilen (reines Verschieben); WS-Revocation-Recheck aus aufgelöstem Auth; Session-Tail-Tickets nach STT-/Terminal-Muster; SQL-Whitelist-Kommentare — **Abgeschlossen (25.11.2026)** | keine blockierende (Quer-Epic); P30/P31 On hold unberührt; Tracker #412 | 1–2 |
| [P83 — Team: gemeinsam arbeiten über mehrere Instanzen](active/EPIC-P83-team-kollaboration.md) | Nutzerauftrag 24.11.2026: gekoppelte Hubs mehrerer Menschen (mTLS im Overlay, kein öffentlicher Port), Aufgaben, Räume, Agentengrenze, geteilte Sessions, Chat mit animierten Begleitern; ADR-0118–0123 — **In Umsetzung (T83.0–T83.3 fertig, T83.4 S1/S2 angefangen; Zwischen-PR #438)** | P82 grün; P45-No-go bleibt; Tracker #421 | 13–18 |

## Nutzerauftrag vom 24.11.2026 — AI-Arbeit-Evaluation (Harness × Modell × Skills)

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P84 — AI-Arbeit-Evaluation: Harness × Modell × Skills messbar vergleichen](active/EPIC-P84-ai-arbeit-evaluation-benchmark.md) | Reproduzierbarer Evaluations-Messlauf im Messlauf-Muster: eingefrorenes Aufgabenkorpus aus diesem Repo, Arme gespleißt (Harness × Modell × Skills an/aus), Split-Szenarien Plan↔Bau inkl. Kontrollarm, Metriken Fehlerquote/Wandzeit/Tokens/Kosten (Preis-Snapshot; lokal via P81-Energie)/Qualität, n ≥ 5 je Arm; Trainingsdaten-Kontamination und Skill-Kausalität gegen externe Benchmark-Kritik abgesichert; Recherche-Snapshot: [docs/2026-11-24_ai-arbeit-evaluation-recherche.md](../docs/2026-11-24_ai-arbeit-evaluation-recherche.md) — **In Umsetzung (Stand 29.11.2026): Werkzeugbau fertig, PR #439 bis #474; offen nur die Messserien T84.6–T84.8 und der Rest von T84.10, bis Anbieterkontingent wieder da ist** | Quer-Epic, P81 liefert Energiedaten; Tracker #437 | 2–3 |

## Nutzerauftrag vom 25.11.2026 — Links im Standardbrowser, Bildvorschau modular

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P85 — Externe Links im Standardbrowser; Bildvorschau modular für alle Adapter](done/EPIC-P85-links-und-bildvorschau-fuer-alle-adapter.md) | Zentrale Link-Klick-Policy + Visualizer-Registry für Bildvorschau über alle Familien mit feingranularen Events (BUG-0290) — **abgeschlossen 02.12.2026** (PR #512); Geräteläufe → P000 T000.48; Tracker #441 | 1–2 |

## Nutzerauftrag vom 26.11.2026 — 3D-Tiefe und lebendige Oberfläche

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P86 — 3D-Tiefe: Fensterflug und lebendige Oberfläche (zuschaltbar)](done/EPIC-P86-3d-tiefe-fensterflug-lebendigkeit.md) | Stufe 1 + K2-Messung — **abgeschlossen 02.12.2026**; Live-Abnahme P000 T000.40 | Quer-Epic; K2/K10 | 1–2 |

## Nutzerauftrag vom 27.11.2026 — Messserie, Empfehlungen, eigene kleine Modelle

P87 T87.1–T87.4 in Umsetzung; P88/P89 und der P87-Messlauf brauchen weiter ein
eigenes Go.

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P87 — Wo kleine Modelle kippen](active/EPIC-P87-messserie-aufgabenklassen.md) | pi, maki, omp, aider, opencode mit lokalen Modellen und GLM — **T87.1–T87.4 in Umsetzung**; Messlauf auf Freigabe | P84-Werkzeuge; Startfreigabe | 2 + Messzeit |
| [P88 — Empfehlungen und Routing](active/EPIC-P88-empfehlungen-routing.md) | Empfehlungen mit Beleglage im UI; eine Auswahl für Sessions, Teams, Loops, Automationen — **T88.8a/T88.8b umgesetzt 02.12.2026** (Loops wählen Agent und Modell aus dem Katalog, ADR-0140; Ziele aus den Projekt-Dokumenten mit Suche, ADR-0142); Rest Entwurf | P84-Ergebnisvertrag; Automatik erst mit P87-Daten | 2–3 |
| [P89 — Eigene kleine Modelle](active/EPIC-P89-eigene-kleine-modelle.md) | Arbeitsmodelle und Router finetunen: Mitschnitt, Rechte je Quelle, zurückgehaltene Aufgaben, Nutzung nur bei belegtem Vorteil | P87-Daten (Spur A), P88 (Spur B); Daten-Spike mit Go/No-go | 4–6 |

## Nutzerauftrag vom 27.–28.11.2026 — Namen, Chat-Scroll und Repo-Evaluation

[P90](active/EPIC-P90-namen-scroll-prompt-enhancer.md) plant Session-Ursprung und Fokus, den Scroll-Fix, den konfigurierbaren Prompt-Verbesserer und einen belegten Repo-Scan. Die P84-Eval-Suite zeigt erfasste Repo-Vergleiche samt Qualitätsbefunden. **In Umsetzung**, vollständige Messserie und repoübergreifende Abnahme offen, Quer-Epic auf P68/P72 und P84, P74 optional. Geschätzt 3–4 Agenten-Wochen plus Messlaufzeit.

## Nutzerauftrag vom 29.11.2026 — Dark-Factory-Loops, pstack, Entire-Trails

[P91](active/EPIC-P91-dark-factory-loops-pstack-entire-trails.md) Dark-Modus für `ralph-hub` (Automation, Auto-Merge bei Grün, Not-Aus) und Entire-Trails neben Git — **Spur A+C und Spur B T91.5–T91.7 umgesetzt**; T91.8 (Eval pstack) wartet auf Go und Budget. Quer-Epic auf P19/P54/P41/P73/P90. Geschätzt 3–4 Agenten-Wochen plus Messzeit.
## Nutzerauftrag vom 29.11.2026 — Kontingent und Strom auf der Statusseite

| Epic | Ergebnis | Abhängigkeit | Agenten-Wochen |
|---|---|---|---|
| [P95 — Statusseite: Kontingent für alle Provider, Strom für lokale Modelle](done/EPIC-P95-kontingent-und-strom-statusseite.md) | Verbraucht/REST je Provider mit exakten Reset-Zeiten (5-h-/7-d-Fenster, Gerätezeitzone); GLM-Zeiten aus dem Host berechnet (API liefert falsche Werte, Korrektur nur auf Capture-Basis); PAYG-Konten belegbar einsehbar; lokale Modelle: Ø-Strom letzte 5 h und 7 Tage aus P81-Daten — **abgeschlossen 28.12.2026 (claude/codex, lokale Engines); GLM und DeepSeek seit 29.12.2026 (sim/P0041)** | keine blockierende (Quer-Epic wie P80–P90); ADR nötig; P30/P31 On hold unberührt | 1–2 |

## Nutzerauftrag vom 29.11.2026 — Ergebnisse im Chat anklicken, ansehen, herunterladen

[P92](done/EPIC-P92-ergebnisse-im-chat.md) plant, was ein Agent an Dateien erzeugt, als Karte unter der Antwort zu zeigen — Öffnen im Betrachter, Herunterladen, für jede Adapter-Familie und ohne Token. Gemessen fehlen heute der Eingang (Agenten-Upload ist `deny`), die Karte außerhalb der Zug-Faltung, ein Betrachter mit Download für Anhänge und der Halt über den Arbeitsordner hinaus. **abgeschlossen 29.11.2026** (Menschen-Abnahme über P000); berührt P85 (Link-Policy, Tool-Resolver). Geschätzt 3–4 Agenten-Wochen.

## Nutzerauftrag vom 30.11.2026 — Pentest-Backends: beide, je nach Stärke

[P93](done/EPIC-P93-artex-zweites-pentest-backend.md) setzt Entscheidung C um: das SiLenT-Deck bleibt Backend #1 für schnelle Scans (bestehender Vertrag, P80), ARTEX (AGPL, eigener Deploy, Pflichtmodell halogen) wird Backend #2 für zielgetriebene Missionen mit Evidence-Findings — Adapter auf ARTEXs HTTP-API, additiver Contract (ADR-0118-Nachtrag), Pentest-Modell in den Settings je Backend (Default halogen), Backend-Badge, Allowlisten und Approval-Gate unverändert, ARTEXs eigene UI bleibt die Tiefe. Analyse: [docs/2026-11-30_artex-vs-silent-deck.md](../docs/2026-11-30_artex-vs-silent-deck.md). **offen (beauftragt 30.11.2026)**; keine blockierende Abhängigkeit; P30/P31 On hold unberührt; externe Abhängigkeiten: laufender Deck + ARTEX-Deploy (Docker/Postgres). Geschätzt 2–3 Agenten-Wochen.

## Nutzerauftrag vom 30.11.2026 — Tracker im Gleichgang: roter Nightly, Drift, doppelte IDs

[P94](done/EPIC-P94-tracker-im-gleichgang.md) folgt der Tracker-Sichtung vom 30.11.2026: Der Nightly ist seit 26.11. in jedem Lauf rot (E2E: 40 fehlgeschlagene Tests in 17 Spec-Dateien), und `bugs/`/`epics/` und GitHub driften auseinander (#440 geschlossen bei Akte `in-progress`, `EPIC-P91` und `bug-0188` je doppelt). Das Epic gleicht die E2E-Suite an, macht rote Läufe im Ticket sichtbar (Spec-Liste, Zahl der Läufe in Folge), auditiert SSOT gegen Tracker, zieht doppelte IDs ins PR-Gate und entscheidet über E2E im PR-Gate. **abgeschlossen (14.12.2026)**; keine blockierende Abhängigkeit (Nutzerauftrag); P30/P31 On hold unberührt; Tracker [#545](https://github.com/securesight-ai/AncientVoid/issues/545) geschlossen. Geschätzt 2–3 Agenten-Wochen, real: 14 Tage.

## Nutzerauftrag vom 01.12.2026 — Dark Fabric (autonome Multi-Factory)

[P96](done/EPIC-P96-dark-fabric-entire.md) liefert Fabric-Admission, Contracts, DAG/Reconciler, Child-Broker, Evidence, Shadow, Fingerprints und Git+Entire-Provenance; Spur F (Orakel/0058) via Factory-Harness-Emission. Abarbeitung `ralph-hub` dark + Factory-Poll. Architekturanhang: [docs/2026-11-30_dark-fabric-konzept.md](../docs/2026-11-30_dark-fabric-konzept.md). **Umsetzung fertig (Dark-Lauf)**; Tasks T96.0–T96.13b + T96.12 + REPAIR-1…3 ([ADR-0143](../docs/adr/0143-dark-fabric.md) Accepted, [Bericht](../docs/2026-12-02_T96.12-qualification-bericht.md), Docs nachgezogen); T96.14–T96.17 über den echten Weg (API, Tick, Dispatch, Cancel, Messspur) umgesetzt, **abgeschlossen 21.12.2026**; reale Agenten-Läufe als Menschenabnahme in EPIC-000 (T000.68). Nummer wiederverwendet nach PR #572. Quer-Epic auf P91/P19/P26.

## Nutzerauftrag vom 01.12.2026 — Zugänge nutzen, ohne sie preiszugeben
[P97](done/EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md): ein fester Ort für `sudo`, SSH, API-Schlüssel und Datenbanken, dessen Pfad der Chat nennt; neue Zugänge werden erkannt und gemeldet (Stufe 1), danach ein Vermittler unter eigenem Konto, damit Agenten die Werte nicht lesen können (Stufe 2, nach Nutzerfreigabe).

## Nutzerauftrag vom 30.11.2026 — Störfall-Kriterien aus dem Premortem

[P98](active/EPIC-P98-ears-stoerfall-kriterien.md) ist ein Prozess-Epic ohne Produktcode: Zu jedem
Premortem-Punkt eines offenen Epics soll eine prüfbare Bedingung der Form „Wenn ⟨Störfall⟩,
dann muss ⟨System⟩ ⟨Reaktion⟩" stehen (EARS-Muster für unerwünschtes Verhalten) und den
Test nennen, der sie beweist. Gemessen ist die Paarung heute nicht da: 95 Epics mit
Premortem, aber nur 34 Störfall-Akzeptanzzeilen über alle 98 Dateien. Schreibkonvention
statt Werkzeug; Nutzen als Messhypothese über vier Wochen; abgeschlossene Epics bleiben
unberührt.

## Nutzerauftrag vom 02.12.2026 — Mockup-Werkstatt
[P99](done/EPIC-P99-mockup-werkstatt-design-planung.md): Seite „Entwürfe“ mit Wireframes in echter Handy-/Tablet-/PC-Breite, Skill-Workflow und `hubctl mockup`; Prüfung (Gates, Render, Review) in M2. **abgeschlossen am 02.12.2026** (Tracker #701; Abnahme am Gerät → P000/T000.53); 5–7 Agenten-Wochen.

## Nutzerauftrag vom 03.12.2026 — Session-Nebenstatus (Sub-Agents, Background, Cron)

[P100](done/EPIC-P100-session-nebenstatus.md) ergänzt Session-Karten um drei farbige
Nebenstatus (Sub-Agents, Background Task, Cron), wenn die Session „bereit“
wirkt, aber parallele Arbeit oder geplante Validierung hängt; plus einklappbare
Story-Sektion. **abgeschlossen 21.12.2026**; Quer-Epic auf P43/Activity
(ADR-0074/0076) und P41; Geräteabnahme → P000/T000.54. Geschätzt 1–2 Agenten-Wochen.

## Nutzerauftrag vom 03.12.2026 — Architektur: Features mit vier Schichten

[P101](done/EPIC-P101-architektur-feature-schichten.md) baut Frontend und Backend in Features mit presentation/application/domain/infrastructure um; Grenz-, Shared- und DI-Regeln brechen den Build (Editor, pre-push, CI). Grundlage: [Analyse](../docs/2026-12-03_architekturanalyse.md) (Note 5) und [Redesign](../docs/2026-12-03_architekturredesign.md). **abgeschlossen (15.12.2026: Backend über P106, Rest über [P112](done/EPIC-P112-architektur-note-1.md))**; verhaltensneutral, K1/K2/K7/K8 als Regressionsnetz. Geschätzt 5–7 Agenten-Wochen. Der Backend-Umzug aus `packages/core` läuft je Modul erzwungen als [P106](done/EPIC-P106-backend-umzug-aus-core.md): eingefrorenes Testinventar, Prüfbefehl je Modul, Pflicht-Review durch einen zweiten Menschen. **abgeschlossen (11.12.2026)**.

## Nutzerauftrag vom 04.12.2026 — Routing für Loops und Swarm
[P102](active/EPIC-P102-routing-loops-swarm-lokal-zuerst.md): jede Swarm- und ralph-Aufgabe bekommt das günstigste Modell, das sie sicher schafft. Die Stufen lokal (evox2), günstig und stark wählen nach Klasse, Risiko und Prüfbarkeit; die Lokal-Spur ist arbeitserhaltend; Kontingent-Schwellen wie in der Factory; Skill-Karten für schwächere Modelle; Eskalation nach Fehlschlag. Ein eigenes Router-Modell kommt erst nach einem Spike und nur hinter den Regeln. Abnahme: die AncientVoid-Homepage per Swarm bauen. Zieht P88 T88.7–T88.10 und P89 Spur B vor. **In Umsetzung (Go für Stufe 1 am 23.12.2026)**: T102.1–T102.3 Entscheidungskern mit [ADR-0159](../docs/adr/0159-modellwahl-nach-regeln-entscheidungsfunktion-fuer-aufgaben.md) umgesetzt (23.12.2026, [#1702](https://github.com/securesight-ai/AncientVoid/pull/1702)), T102.4–T102.9 offen; 3 Agenten-Wochen plus Spike.

## Nutzerauftrag vom 04.12.2026 — Rahmen A und Leitstand
[P103](done/EPIC-P103-rahmen-a-leitstand.md) setzt die entschieden Entwürfe in die PWA um: Icons Wabe/Pyramide, Rahmen A (fünf Bereiche aus einem Katalog, Kopf mit Status-Pille, Dock Start · Sessions · ＋ · Agenten · Mehr), Session-Kopf A mit Menü in Gruppen und der Leitstand für Swarms & Automationen. **offen (beauftragt 04.12.2026)**; startet nach Landung von P101, Swarms/Automationen nach `lo`-Freigabe (#739); E10 „keine Funktion geht verloren“ als Messlatte; Geräteabnahme → P000/T000.55. Geschätzt 2–3 Agenten-Wochen.

[P105](done/EPIC-P105-dark-lauf-slices-gate-je-aufgabe.md): Dark-Läufe liefern kleine, einzeln prüfbare Slices (ein PR je Aufgabe, gestapelt) mit vollem Gate je Aufgabe, Vorab-Abhängigkeiten (`Deps=Mensch`) und einem Behavior-Wächter für bestehende Tests. Anlass: der P101-Lauf mit 319.000 Zeilen in einem Stück. **Abgeschlossen 21.12.2026**; Abnahme-Dark-Lauf als Menschenabnahme in EPIC-000 (T000.69).

## Nutzerauftrag vom 04.12.2026 — Medien-Hub: cliamp-Player, Tabs, YouTube-Paste
[P104](done/EPIC-P104-medien-hub-player-tabs.md): Seite „Medien“ wird Tab-Hub (Registry) — Analyse (P10.5) bleibt; neu Player (der vorhandene cliamp v2.4.1 via `--daemon` + v2-IPC), YouTube-URL-Paste (`cliamp://play?url=…`) und Streaming (Deezer/Spotify-Embed, Spotify auch via cliamp-Provider); Games nur Anmeldpunkt. Start nach P101, ADR nötig. **in Umsetzung (04.12.2026, Zweig `feat/epic-p104-medien-hub`; Gate/CI ausstehend)**; 2–3 Agenten-Wochen; Geräteabnahme → P000 (T000.56).

## Nutzeraufträge vom 07.–09.12.2026 — Stimme vom Kiosk, Spracheingabe am PC, Netz-Cockpit, Swarm-Teams über VPN
[P107](active/EPIC-P107-sprachsteuerung-vom-kiosk.md): AncientVoid vom VoidWarden-Kiosk per Sprache steuern — feste Befehle in Deutsch und Englisch über den P9-Planer (ADR-0027), Plan-Vorschau und Bestätigung am Gerät, Akteur `companion:<name>` mit Allowlist, Lesebefehle mit Antwort. Der Modell-Spike (Laya feingetunt oder Qwen 0.8B) ist optional und liegt hinter der Schwelle von AC-P10-4; [ADR-0029](../docs/adr/0029-laya-no-go.md) gilt, bis ein ADR es fortschreibt. Schwester-Epic: VoidWarden P16. **offen (beauftragt 07.12.2026)**; startet nach P106, ADR-Akzeptanz durch den Menschen (T107.1); echte Stimme am Handy → P000. 3–5 Agenten-Wochen.
[P108](active/EPIC-P108-spracheingabe-vom-handy-am-pc.md): ein Tipp auf Nyx im Kiosk startet das Diktat in der am PC offenen PWA — Gerätekanal (Präsenz, server-initiierte Nachricht), Route „Spracheingabe anfordern“ (202/409 mit Grund), die PWA startet über dieselbe Stelle wie Alt+N (PR #862); eingefügt wird sichtbar, gesendet nichts. Schwester-Epic: VoidWarden P18. **offen (beauftragt 07.12.2026)**; startet nach P106, ADR-Akzeptanz (T108.1); Abnahme am echten Gerät → P000. 2–3 Agenten-Wochen. Der Mini-Medienplayer des Kiosks ist Geräte-Arbeit (VoidWarden P17) und hängt an P104 und dem Akteur aus P107.
[P109](active/EPIC-P109-demo-build-fuer-die-produktreise.md): die echte PWA als Demo im Browser für die Produktreise (Echoes of the Void): eigener Einstieg fängt `fetch`/WebSocket ab und antwortet aus dem Demo-Hub-Seed, Funktionsinventar-Gate auch gegen den Demo-Build, Tour-Signal nur IDs. Nichts in `shared/`, kein Hub-Eingriff. **offen (beauftragt 07.12.2026)**; parallel zu P106. 3–4 Agenten-Wochen.
[P110](active/EPIC-P110-netz-cockpit-traumzyklus.md): Netz-Cockpit und Traumzyklus: Werkzeugseite „Netz“ mit zehn Ebenen (Hardware, Dienste, Agenten, Workflows, Datenbanken, Datenorte, Backups, Sicherheit, Träume), Schwellen und Soll/Ist aus `datenorte.yaml` über den P81-Metriken, nächtlicher Traumzyklus (04:00) mit Prüfreihen, Fix-Allowlist nur für `/tmp`-Muster und `journalctl --vacuum`, alles andere als `approvals`-Freigabe mit Plan. Setzt auf P81, P101, P106; ergänzt den Leitstand P103. Kein dritter Scraper, kein Funnel, evox2 nur lesend. **offen (Planung freigegeben 09.12.2026, Tracker #970)**; M1 startet nach P106-Landung für `hostmetrics`. 7–10 Agenten-Wochen in drei Meilensteinen.
[P111](active/EPIC-P111-swarm-teams-ueber-privates-vpn.md): Team-Sessions über das selbst betriebene NetBird — eigenes Netz (alle eigenen Geräte, alles erlaubt) und je Team ein eigenes, automatisch angelegtes Partner-Netz (nur Team-Port, Teams getrennt, parallel). Bereitstellung nur über die enge Vermittler-Regel `netbird-team` (ADR-0152), A2A und Mitlesen über die P83-Team-Verbindung (kein zweiter Kanal), Netz-Identität je Zugangsweg (ADR-0151), Schritt „Team“ im Dialog „Neue Session“ und Seite „Team“. Betrieb des VPN im privaten Infra-Repo, keine Hostdaten hier. **offen (Planungsentwurf 09.12.2026, überarbeitet 13.12.2026)**; Start nach Infrastruktur-Gate V1–V9 (V10 für M2). 5–7 Agenten-Wochen in drei Meilensteinen.

## Nutzerauftrag vom 11.12.2026 — Architektur auf Note 1
[P112](done/EPIC-P112-architektur-note-1.md) · **Wieder offen seit 17.12.2026** ([#1081](https://github.com/securesight-ai/AncientVoid/issues/1081)). Note 2 auf `acacf772`. Nach der [Prüfung der Stufen A–D](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md) folgen strengere Regeln in verify, explizite Hub-Abhängigkeiten, SQL in Repositories und die SessionsApi. Parallel den Nightly stabilisieren und zwei grüne Läufe auf main belegen. Stufe F baut seit dem 21.12.2026 die vier Mängel der Nachprüfung ab (T112.129–.149).

[P113](done/EPIC-P113-repo-audit.md) · Zuverlässigkeit, mobile Bedienung und Sicherheit. **In Umsetzung**, am 16.12.2026 parallel zu P112 freigegeben. [#1265](https://github.com/securesight-ai/AncientVoid/issues/1265).

[P114](done/EPIC-P114-sitzungsregeln-skill-vorschlaege.md): Sitzungsregeln gegen falsche Erfolgsmeldungen für alle Anbieter, Skill-Vorschläge aus wiederkehrenden Abläufen, Fortschrittsdatei als freiwillige Projekteinstellung; `PROGRESS.md` in diesem Repo entfällt. **abgeschlossen 23.12.2026**, Menschen-Abnahme nach P000; Sitzungsregeln bleiben standardmäßig aus. Tracker [#1278](https://github.com/securesight-ai/AncientVoid/issues/1278).

[P115 — Apps in der Kommandozentrale](done/EPIC-P115-apps-kommandozentrale.md) · Web-Apps als Seiten und eigene Fenster, Obsidian pro Gerät. **abgeschlossen 24.12.2026**, Menschen-Abnahme nach P000; Klartext nur zu Schleife-Adressen. [Pilotbericht](../docs/2026-12-23_p115-excalidraw-pilot.md). Tracker [#1329](https://github.com/securesight-ai/AncientVoid/issues/1329).

[P116](done/EPIC-P116-release-und-versionierung.md): Release und Versionierung für AncientVoid, Echoes of the Void und VoidWarden aus einem Modell — `main` bleibt Entwicklung, `vX.Y.Z`-Tags entstehen aus Git (Basis-Tag, Commit-Notation, Wächter-Dateien), `preview`, `beta` und `stable` sind Zeiger, einmal gebaute Artefakte mit Digest, Release-Notes aus Merge-Commits, Kompatibilitätsmanifest und Rollback-Regel. Prüft und ergänzt den [Release-Vorschlag vom 16.12.](../docs/2026-12-16_epic-pruefung-release-vorschlag.md). **Planungsentwurf** (16.12.2026); Umsetzung braucht das Go des Eigentümers für jedes der drei Repos. Tracker wird bei Freigabe angelegt.

[P117 — Multi-Modell-Sessions](active/EPIC-P117-multi-modell-sessions.md) · Modellwahl pro Nachricht, lesende Zweitmeinung und bestätigte Übergabe. **In Umsetzung — 18 Karten umgesetzt (T117.1–T117.16, T117.20/.21, 17.–18.12.2026)**: Einmalwahl, Zweitmeinung und Führung mit [ADR-0155](../docs/adr/0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md) auf `main`, die drei Abläufe auch auf Tablet und Desktop, die Führung offline mit Zeitstempel und gesperrtem Versand; offen: T117.17 Messvergleich (Auftrag 23.12.2026: lokales Modell, GLM-5.3-Flash, DeepSeek-Flash), T117.18/.19 (P102 hat Go am 23.12.2026), T117.22 (Offline-Fall der geöffneten Fläche); Live-Abnahmen T000.63–T000.65 nach P000 verschoben. [#1342](https://github.com/securesight-ai/AncientVoid/issues/1342).

[P118 — Zustand der lokalen Modelle](active/EPIC-P118-lokale-modelle-zustand.md) · Der Modellpool des Evo in der App sichtbar: verfügbar, lädt, aktiv, wartet oder gesperrt, mit Grund und Uhrzeit, auf der Inferenz-Seite und am gewählten Modell im Dock. **Planungsentwurf** (19.12.2026, neun Karten): Pool-Dienst, Brücke und Inferenz-Tracker liefern den Zustand aus einer Quelle. Grundlage ist [#1475](https://github.com/securesight-ai/AncientVoid/pull/1475); Umsetzung beginnt mit dem Go der Entwicklerin.

## Nutzerauftrag vom 19.12.2026 — Session-Oberfläche: Platz, Reiter, Browser, Pläne

[P119 — Session-Oberfläche: Platz, Reiter, Browser und Pläne](done/EPIC-P119-session-oberflaeche-platz-reiter-browser.md) · Reiter Chat, Änderungen, Git, Suche und Befehle immer sichtbar („Datei“ und „Browser“ fallen als Menüeinträge weg), eine Zeile über dem Eingabefeld, der Sprung „neu seit deinem letzten Besuch“ rechts vom Kontext, die Kachel-Nummer rechts oben auf der Karte, der Browser öffnet von selbst bei dem Befehl, der einen Dienst startet, und wird am Handy ein eigenes Fenster; Führungsbanner nur bei „Hier weiterarbeiten“; Pläne auch für op-basierte ToDo-Werkzeuge (pi, omp) und eine pi-Extension `todowrite`. **abgeschlossen 20.12.2026** (zehn Karten, neun mit Code; Menschen-Abnahme in P000 T000.66): Vorarbeit [#1478](https://github.com/securesight-ai/AncientVoid/pull/1478) (BUG-0426). [#1480](https://github.com/securesight-ai/AncientVoid/issues/1480).

## Nutzerauftrag vom 20.12.2026 — Bedienung: Automationen, Medien, Sessionkopf, Tiefe, Kürzel
Ohne eigenes Epic, ein Auftrag in einem PR ([#1496](https://github.com/securesight-ai/AncientVoid/pull/1496)): das UI auf mehreren Seiten verbessern. Gleich hohe Knöpfe im Sessionkopf und dort kein grüner Live-Punkt mehr (nur noch Warnungen bei Verbindungsproblemen), eine zweite Icon-Taste neben dem Auge, die die neueste Chatnachricht automatisch einklappt, Zahnrad für die Einstellungen, Swarms, Fabric und Automationen neu gegliedert, im Player Titel und Warteschlange sowie Streamauswahl (zwei SomaFM-Sender) und Titelsuche über YouTube Music, 3D nur noch in den Einstellungen (standardmäßig an, ohne Fensterzoom), Kürzel-Hinweise nach und nach (1., 4., 10. Klick). Messlatten: K2 (`3d-tiefe.spec.ts`) und Tipp-Ziele ≥ 44 px am Handy (`layout.spec.ts`, `breiten.spec.ts`). Der Teil Videoquellen (TikTok, Instagram, Kontoverknüpfung) ist als [P120](active/EPIC-P120-videoquellen.md) entworfen (Tracker [#1495](https://github.com/securesight-ai/AncientVoid/issues/1495)). Welche Zusagen aus P86, P103, P104 und P51 dieser Auftrag ändert, sagen die Nachträge dort vom selben Tag; die Abnahme am eigenen Gerät und am echten cliamp liegt in [P000](EPIC-000-testsuite-fuer-menschen.md) (T000.67).
## Reihenfolge & Gating

Reihenfolge: **P0 → P1 → P1.5 → P1.6 → P2 → P3 → P4 → P4.5 → P5 → P6 → P7 → P8 → P9 → P10 → P10.5 → P11 → P12 → P13 → P14 → P15 → P16 → P17 → P18 → P19 → P21 → P22 → P23 → P24 → P26** (P13/P14/P17/P18/P19 unabhängig: Adaptermuster aus P3, Worktree-Hygiene bzw. Laufzeit-Robustheit auf bestehendem P5/P7/P15-Code; P16 ist die Handy-Liste, kein Start vor geklärter P12-Abnahme).

Jedes Epic endet mit messbarem Exit-Kriterium. Das folgende Epic startet erst,
wenn alle Exit-Kriterien des Vorgängers grün sind (Eval-Frage-Regel aus PRD §9.1.6).

**E2E-Gate (ab P5):** Das Epic braucht ein grünes lokales `npm run gate`
und grüne GitHub-Checks gemäß [CI-Runbook](../docs/ci-runbook.md).
Jede neue UI-Funktion und jeder Ablauf hat eine [E2E-Spec](../docs/testing-e2e.md).
Offene Testfälle tragen eine Task- oder Bug-ID.

**Ausnahme P1.5 — bewusste Umpriorisierung, kein umgangenes Gate:** Nach dem
ersten echten Einsatz der P1-Oberfläche wurde P1.5 auf Nutzerwunsch vor P2 und
den Rest von P3 gezogen, weil P2s Budget-Teil für eine reine
Subscription-Nutzung teilweise gegenstandslos ist (gebraucht wird
Kontingent-/Limit-Transparenz, kein Dollar-Budget pro Session) und interaktive
Steuerung — antworten, diktieren, mit Skill/Agent starten — aktuell mehr Wert
schafft als Diff-/Approval-UI. P3s T3.6/T3.7/T3.9 (Sprache, Prompt-Composer)
sind dabei anteilig nach P1.5 vorgezogen; P2, P3 und P4 bleiben inhaltlich
unverändert. Begründung im Detail: Vorbemerkung in
[`EPIC-P1.5-control-center-ux.md`](done/EPIC-P1.5-control-center-ux.md).

**Ausnahme P4.5 — dritte Umpriorisierung (2026-09-21):** P5–P12 waren als
Planungsentwürfe hinter vollständig grünem P4/G0 gesperrt. Der Nutzer hat
ausdrücklich angeordnet, zuerst Testing/Logging/Monitoring zu bauen und erst
dann P5–P12 nacheinander umzusetzen. P4s externe Restpunkte (T4.3/T4.4/T4.5/
T4.8/T4.11) bleiben offen und blockieren P4.5 nicht. Begründung:
[`EPIC-P4.5-testing-observability.md`](done/EPIC-P4.5-testing-observability.md).

**Ausnahme P1.6 — zweite Umpriorisierung nach demselben Muster:** P1.5s
formale DoD-Zeile (ein echter Live-Handy-Lauf) steht noch aus, aber der
Nutzer hat die P1.5-Oberfläche nach dem ersten Blick abgelehnt und über
einen eigenen Mockup-Vergleich durch eine neue Informationsarchitektur samt
„Futuristisch"-Bedienrahmen ersetzt haben wollen — den ausstehenden
Live-Test jetzt mit der bereits verworfenen Oberfläche zu machen wäre
verschwendete Zeit. P1.6 baut **keine neuen fachlichen Funktionen**, nur den
Bedienrahmen für die in P1.5 bereits gebauten; danach folgt ein gemeinsamer
Live-Handy-Test, der P1.5s und P1.6s offene Punkte gemeinsam abschließt.
Begründung im Detail: Vorbemerkung in
[`EPIC-P1.6-futuristic-ui-system.md`](done/EPIC-P1.6-futuristic-ui-system.md).
## Referenz-Messlatten (aus PRD §9)

K1 Approve-Latenz < 5 s · K2 Tail ohne Frame-Lag bei 30 Events/s · K3 Diff-Payload ≤ 50 KB
K4 MCP-Gateway < 1.000 Tokens statisch · K5 Adapter-Events ≤ 4 KB unchunked
K6 Sprach-Transkript ≤ 1,5 s · K7 State-Restore 100 % in < 3 s · K8 20 parallele Sessions ohne Verlust
K9 Cursor-Breakage sichtbar < 60 s · K10 PWA-Offline mit Zeitstempel

[P120 — TikTok und Instagram in der Videoanalyse](active/EPIC-P120-videoquellen.md) · Planungsentwurf für Kontoanbindung und autorisierten Videoabruf nach P119.
[P121 — Host-Grenz-Wächter](active/EPIC-P121-host-grenzwachter.md) · Planungsentwurf: Alerting, wenn angebundene Geräte Limits oder Überlastung erreichen (Load/RAM/Disk/PSI, Eskalationsstufen, Telegram-Zustellung, Incident-Journal). Beobachten statt Eingreifen — ADR-0117-konform, als Read-Model über P81-Hostmetrics.
[P122 — Modell-Katalog mit Versionen und Effort-Stufen](done/EPIC-P122-modell-katalog-und-effort.md) · Opus/Sonnet 5.6 wählbar, `--effort` je Session und Nachricht (ADR-0158).
[P123 — Sitzungsstand auf einen Blick](done/EPIC-P123-sitzungsstand-auf-einen-blick.md) · **In Umsetzung seit 23.12.2026 — T123.1 bis T123.9 umgesetzt (26.12.2026; T123.8 nach der Annahme von ADR-0164, [#1785](https://github.com/securesight-ai/AncientVoid/pull/1785)); live seit 26.12.2026, 21:06 CET (`b278d5879`); ausstehend: Annahme von ADR-0160 und ADR-0165, grüner Nightly, Sichtprüfung am Handy.** Etikett je Session aus Ausführung, Git und Forge (blockiert, läuft, unfertig, fertig), „erledigt“ nur von Hand, Zähler je Gruppe in der Projektansicht, Hintergrundläufe in allen Ansichten. Herkunft Retro P114 (AI-P114-3), Tracker [#1687](https://github.com/securesight-ai/AncientVoid/issues/1687).
[P124 — Zugänge im Chat eintragen](done/EPIC-P124-zugaenge-im-chat-eintragen.md) · Neuer API-Zugang aus einer Karte im Chat oder in den Einstellungen: Die Session zeigt, was fehlt; ein Tipp öffnet das vorausgefüllte Formular der Eingabe-Origin im eigenen Fenster, nur der Schlüssel wird getippt. Der Vermittler legt Regel und Wert an, die Probe beendet die Karte. Einrichtung mit einem Befehl ([ADR-0166](../docs/adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md)). **abgeschlossen 25.12.2026**, Sichtprüfung am Gerät nach P000; die Annahme des ADR liegt beim Menschen. Anschluss an P97 ([ADR-0139](../docs/adr/0139-zugangsvermittler.md)), Tracker [#1696](https://github.com/securesight-ai/AncientVoid/issues/1696).
[P125 — Apps des Rechners wie im Starter](done/EPIC-P125-apps-des-rechners-im-starter.md) · Der Hub liest die Einträge des Starters von Omarchy mit dessen Regeln; die PWA übernimmt sie in einem Schritt in „Apps“; ein Tipp startet am Rechner des Hubs denselben Aufruf wie der Starter. Nur der Mensch startet ([ADR-0167](../docs/adr/0167-apps-des-rechners-starten.md), vom Eigentümer angenommen). Anschluss an P115, Tracker [#1775](https://github.com/securesight-ai/AncientVoid/issues/1775). **abgeschlossen 26.12.2026**, Sichtprüfung am Gerät nach P000 (T000.74) verschoben.
[P126 — Befehle aus dem Chat](done/EPIC-P126-befehle-aus-dem-chat.md) · **In Umsetzung** (26.12.2026: Aufgaben fertig, Abnahme am Gerät offen). `! npm test` im Chat-Feld führt im Arbeitsordner der Session aus; die Ausgabe steht als Karte im Chat. Ein Befehl aus einem Code-Block einer Antwort hat „Übernehmen“ und steht dann mit `!` im Feld — ausgeführt wird erst mit Senden. Eigene Route und Policy (`shell.run`, nur ein Mensch); ADR präzisiert PRD §8.3.
[P127 — Modellwechsel in jeder Kombination](active/EPIC-P127-modellwechsel-jede-kombination.md) · **Geplant am 26.12.2026, Umsetzung offen.** Jeder Adapter soll das Modell nach dem Start wechseln und lokale Modelle nutzen können, soweit sein Werkzeug das kann; sonst sagt die App es und bietet die Übergabe.
[P128 — Arbeitsplatz für parallele Sessions](done/EPIC-P128-arbeitsplatz.md) · **Abgenommen am 29.12.2026.** Menü, Sessions-Modal, mehrere Bildschirme mit eigenem Layout, Lernen von Tasten und Sprache, Terminal, Notizen, Provider und Automationen.
[P129 — Sessionstart, Companions und Harness-Vergleich](active/EPIC-P129-sessionstart-companions-harnesses.md) · offen. Eingabe und Sessionliste, eigene Figuren, bedarfsgeladene Harnesses, Evaluation und persönliche Dienstverbindungen.
[P130 — Epics-Ordner entzerren: Unterordner nach Status](done/EPIC-P130-epics-ordner-entzaerren.md) · **abgeschlossen 29.12.2026** (Code + automatisierte Tests grün): Unterordner `active/`/`planned/`/`on-hold/`/`done/`, Statuszeile bleibt SSOT, K5-Ordner↔Status-Check, rekursive Scans in `epic-status`/`check-ids`/`finish-gate`.
[P131 — Inferenz-Seite: alle lokalen Modelle erkennen, Echtzeitwerte je Modell](active/EPIC-P131-inferenz-alle-lokalen-modelle-echtzeit.md) · **Go der Entwicklerin 29.12.2026 („für alles“); in Umsetzung — T131.1 bis T131.3 umgesetzt (ADR-0184 vorgeschlagen, #2020; Sonde am Evo: `loom-serve` meldet `/metrics` mit Token-Zählern — Stufe 1 gilt, echte „tok/s“); zehn Karten.** Statistik → Inferenz zeigt jedes Modell des Evo als eigene Quelle — Halogen und die fünf Modelle des Pools, auch ungeladen — und für das antwortende Modell Tempo, Zeit seit dem ersten Stück und Speicher **während** der Antwort, plus letzte Antworten und Verteilungen je Pool-Modell. `loom-serve` meldet keine Tempo- und Zeitwerte (Messlauf 23.12.), deshalb misst der Pool, was er weiterleitet. **Abkapselung:** Nur ein Adapter kennt seine Engine (Registry, `kind` offen, unbekannte Art = Startfehler), die Seite rendert aus `features`, eine Sonde mit festem Fragekatalog und einer Bewertung misst die Fähigkeiten jeder Engine, die Stufenleiter nimmt die reichste Quelle und lässt nie Zahlen weg oder erdichtet sie — eine neue Engine ist Adapter + Config-Eintrag + Fixture. Brücke, Vertrag und Adapter-Art `pool` teilt sich das Epic mit [P118](active/EPIC-P118-lokale-modelle-zustand.md) (ein Endpunkt, ein ADR; Reihenfolge durch das Go: P131 zuerst). Menschen-Abnahme in P000 (T000.90).
[P132 — Projektgedächtnis: Lernorte außerhalb des Arbeitsbaums, eine Seite, eine Zeile](done/EPIC-P132-projektgedaechtnis.md) · **abgeschlossen 29.12.2026** (Code + automatisierte Tests grün, #2048; Abnahme am Gerät → T000.91). Fehlt einem Projekt ein Lernort im Repo, legt der Hub ihn unter `~/.agents/learning-loop/projekte/` an und nennt dem Agenten die Pfade (ADR-0187). Eine Seite zeigt Stand, Versuche, Entscheidungen und Anleitungen mit Lücken; die Projektkarte bekommt eine Zeile, nur wenn es Neues gibt. Ohne Wächter, Index und Frage beim ersten Start.
