---
id: P0095
title: Nachtlauf der Messserien scheitert dreimal an der Verdrahtung: Wrapper-Variable, fehlender Zugang, globaler Git-Hook
status: solved
area: ci
opened: 2027-01-02
updated: 2027-01-02
models: [GLM-5.4]
adr: []
skills: []
superseded_by:
---

# P0095: Nachtlauf der Messserien scheitert dreimal an der Verdrahtung: Wrapper-Variable, fehlender Zugang, globaler Git-Hook

**Suspected cause:** Der Messlauf war nur als Skript vorbereitet, nie als ganze Kette gefahren. Jede Schicht
(Start-Wrapper, Vermittler-Zugang, Git-Umgebung des Runners) trug einen eigenen Fehler, der erst unter echtem
Lauf auffiel.

## Attempts

- V1 2027-01-02
  - **Context:** GLM-5.4 in OpenCode; Timer `messstand-nacht-2027-01-02` (05:00 MEZ), Prüfstand-Hub `messstand-hub-2027-01`, Launcher `nacht-2027-01-02.sh`
  - **Change:** Keine; der Timer startete den vorbereiteten Auftrag.
  - **Why:** Der Nutzer hatte die Läufe für 5:00 Uhr freigegeben.
  - **Hypothesis:** Der Launcher wartet auf den Vermittler-Zugang `hub-leistung` und startet nach dessen Anlage.
  - **Expected (before the test):** Statusdatei „WARTET auf Zugang hub-leistung" um 05:00.
  - **Result:** Widerlegt. Der Dienst endete um 05:00:03 mit Exit 1: `nacht-2027-01-02-wrap.sh: line 5: B: unbound variable` — beim Umschreiben auf den stabilen Klon stand die Zeile vor der Definition von `B`. Geprüft war nur die Syntax (`bash -n`), nicht der Lauf.
  - **Decision:** Verworfen. Wrapper repariert; ein Starter gilt erst als geprüft, wenn er einmal gelaufen ist.
  - **Evidence:** `journalctl --user -u messstand-nacht-2027-01-02.service` (05:00:03), `logs-2027-01/nacht-wrap.log`

- V2 2027-01-02
  - **Context:** Wrapper repariert, Start von Hand um 07:44 Uhr (Läuft bis 10:00 Uhr), Zugangskarte dreimal vorgeschlagen
  - **Change:** Starter um die Wartezeit bis 10:00 Uhr ergänzt; dauerhafte Units statt einmaliger; Ausweich-Startzeit Sonntag 5:00 Uhr.
  - **Why:** Ein späterer Klick sollte die Nacht nicht kosten; der Rechner war am 1.1. um 21:34 Uhr neu gestartet.
  - **Hypothesis:** Ohne Zugang endet der Wartelauf sauber mit Exit 4.
  - **Expected (before the test):** Status „ABBRUCH: Zugang fehlte bis 10:00", Dienst danach inaktiv, keine Läufe.
  - **Result:** Teilweise. Abbruch um 10:04:23 mit Exit 4 — dann startete der Wrapper den Launcher **ein zweites Mal**: Er las den Exit-Code des Jobs als gescheiterte Hub-Meldung. Das zweite Mal lief ins Leere. Die Karte sah der Nutzer nicht: Sie ist eine Systemzeile im Chat, sichtbar erst ab der Stufe „Ereignisse".
  - **Decision:** Verworfen. Der Wrapper meldet jetzt erst mit eigenem Aufruf und gibt den Exit-Code des Jobs weiter; geprüft mit einem Job, der mit 3 endet (ein Lauf).
  - **Evidence:** `logs-2027-01/nacht-2027-01-02.log` (10:04:23, zweimal „ABBRUCH Energie-Zugang"), `apps/pwa/src/features/session/presentation/AccessProposalCard.tsx`

- V3 2027-01-02
  - **Context:** Nutzer ergänzte den Pfad `/api/hostmetrics` bei `hub-lesen`; Prüfstand-Klon auf `ed171cb2c`
  - **Change:** Energie-Url auf `hub-leistung` oder `hub-lesen`; Vorprüfung beider Protokolle; Durchstich mit gekürztem Protokoll (1 Aufgabe × 2 Wiederholungen × 2 Harnesses) durch die ganze Kette.
  - **Why:** Die Kette war noch nie unter echtem Lauf gefahren; die Vorprüfung allein sah 200 auf dem Leistungspfad.
  - **Hypothesis:** Mit Zugang besteht die Vorprüfung, und der Durchstich erfasst 4 von 4 Läufen.
  - **Expected (before the test):** Vorprüfung grün; `sessions.jsonl` mit 4 Zeilen, `aborted.jsonl` und `invalid.jsonl` leer.
  - **Result:** Vorprüfung grün (beide Protokolle). Der Durchstich erfasste **0 von 4**: Jeder Startcommit der Arbeitskopie scheiterte stumm mit Exit 1. Ursache: Hook `hook.geheimnisse` (gitleaks) in der globalen Git-Konfiguration des Nutzers seit 27.12.2026; `gitleaks git --staged` gibt im leeren Repo Exit 1, `core.hooksPath` schaltet konfigurierte Hooks nicht ab, mit `GIT_CONFIG_GLOBAL=/dev/null` geht der Commit durch. Fix in `scripts/eval/workspace.mjs` (BUG-0530, PR #2151), Test rot dann grün. Durchstich erneut: 4 von 4 Läufen bestanden (keine Fehlfälle, Lint und Typecheck leer), Energie je Lauf aus P81 (`power:components` von evox2, 0,006–0,009 kWh), 5,1–7,0 Minuten je Lauf. Der Scan-Weg (P90) ließ sich nicht als Kurzdurchstich fahren (Mindestens fünf Wiederholungen); direkt geprüft: `/api/prompt-enhance` liefert mit und ohne Scan dieselbe Engine (pi), dasselbe Modell und die Scan-Flagge, die das Protokoll verlangt.
  - **Decision:** Übernommen. Start der Messschlange Sonntag 3.1.2027, 5:00 Uhr per dauerhaftem Timer.
  - **Evidence:** BUG-0530, PR #2151, `ancientvoid-benchmarks/.scratch/logs-2027-01/probe-kette2.run.log`, `.scratch/projects/probe-kette2-2027-01-02/`, `ancientvoid-benchmarks/evaluation/nacht-2027-01-02.md`
