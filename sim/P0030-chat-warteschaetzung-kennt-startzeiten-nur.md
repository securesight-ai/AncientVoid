---
id: P0030
title: Chat-Warteschaetzung kennt Startzeiten nur aus hartgesetzen Werten statt aus Installation-Logs
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: ["freehand/qwen3.8-flash-next-iq3_s"]
adr: [0175]
skills: ["fast-local-verification"]
superseded_by:
---

# P0030: Chat-Warteschaetzung kennt Startzeiten nur aus hartgesetzen Werten statt aus Installation-Logs

**Suspected cause:** Der Hub hatte keine Installationsmessung fuer Startdauern. Die friehe Demonstration nutzte manuell eingestellte Modellwerte, die weder zur Installation gehoeren noch Modell- und Engine-Kombinationen unterscheiden.

## Attempts

- V1 2026-12-28
  - **Context:** FreeHand qwen3.8-flash-next-iq3_s, Hub-Browsertest, Modellregister mit manuellen `startupMs`-Werten
  - **Change:** sechs Modellwerte manuell gesetzt
  - **Why:** Anzeige der Startzeitkomponente in der Warteschaetzung sichtbar machen
  - **Hypothesis:** Die Werte koennten die erwartete UI-Funktion zeigen
  - **Expected (before the test):** vorab nicht notiert
  - **Result:** Die UI zeigte Startzeiten, aber diese waren erfundene Installationswerte und wurden von Kai verworfen
  - **Decision:** rejected
  - **Evidence:** Chat-Verlauf vom 28.12.2026

- V2 2026-12-28
  - **Context:** FreeHand qwen3.8-flash-next-iq3_s, Hub, llm-switch 318 Logzeilen, 7 Engine-Model-Kombinationen
  - **Change:** konfigurierbare Logquellen mit Start- und Ready-Regex; Mediane pro Adapter, Engine und Modell; PWA kombiniert Startzeit mit Warteschlange
  - **Why:** Startzeit musste dynamisch pro Installation und Engine-Modell-Kombination gemessen werden
  - **Hypothesis:** Die Zeitdifferenz zwischen Startmarke und Ready-Meldung ergibt eine nutzbare Startdauer; fehlende Quellen lassen sich als „keine Messwerte“ offen ausweisen
  - **Expected (before the test):** mindestens sieben erkannte Gruppen aus dem aktuellen Log; die ausgewaehlte Kombination `paiton/q4pide` zeigt den im Log gemessenen Median von 141 s
  - **Result:** sieben Gruppen erkannt, darunter paiton/q4pide 141 s und paiton/qwen4 141 s; UI zeigte `2 min 21 s`; `strata/qwen3.8` 52 s, deepseek 153 s, q4pide 141 s
  - **Decision:** adopted
  - **Evidence:** Commit `08315c0b3`, `apps/hub/test/features/chat/startup-metrics.test.ts`, `GET /api/chat/startups`, Browserbeleg `/tmp/av-chat-runtime-dynamic-startup.png`

- V3 2026-12-28
  - **Context:** FreeHand 0.1.4 ohne natives Plan-Werkzeug, Test-Hub mit Adapter `planTool` nicht gesetzt
  - **Change:** FreeHand-Registrierung `planTool: false`, Hub sauber ohne geerbte ANCIENTVOID-Variablen neu gestartet, neue FreeHand-Sitzung gestartet
  - **Why:** Die erste Testsitzung meldete, `hubctl plan` existiere nicht, und erhielt 403 fuer die Aktivitaetsmeldung
  - **Hypothesis:** Ohne den Schalter nannte der Hub den Meldeweg nicht, und geerbte Zugangswerte des Hub-Prozesses fuehrten zur falschen Session-Anmeldung
  - **Expected (before the test):** ein `session.plan_updated`-Ereignis mit drei Aufgaben und spaeter drei als completed
  - **Result:** Plan mit drei Aufgaben erschien, spaeter 3/3 completed plus Checkpoint; UI zeigte 100 %
  - **Decision:** adopted
  - **Evidence:** Sitzung `46f676c8-ae2e-4e01-9be0-056b50b1a1dc`, Ereignisse mit `session.plan_updated`, Browserbeleg `/tmp/freehand-session-plan-expanded.png`
