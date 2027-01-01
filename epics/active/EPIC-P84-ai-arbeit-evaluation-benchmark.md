# EPIC-P84 — AI-Arbeit-Evaluation: Harness × Modell × Skills messbar vergleichen

**Status:** In Umsetzung — Werkzeugbau fertig; T84.6 lokale Kernserie n=5 am 2.12.2026 gestartet, aber ohne einen erfassten Lauf abgebrochen (Ablage außerhalb von `projectRoots`); Nachhollauf über einen neu aufgesetzten Prüfstand für den 2.1.2027 eingeplant; Cloud-/Split-Reste und T84.10 weiter offen bis Kontingent · **Phase:** P84 · **Dauer:** 2–3 Agenten-Wochen · **Abhängigkeit:** keine blockierende (Quer-Epic wie P80/P82); P81/P82-Ausläufe bleiben unberührt, P30/P31 On hold ebenfalls. Grundlagen: [Recherche-Snapshot 2026-11-24](../docs/2026-11-24_ai-arbeit-evaluation-recherche.md); Messlauf-Muster (`scripts/messlauf-*.mjs`), Skill-Run-Extraktor `scripts/skill-runs.mjs` (P72), `turn_metrics`/ADR-0003/ADR-0006, P81 (Energie). · **Tracker:** [#437](https://github.com/securesight-ai/AncientVoid/issues/437)

[Messlauf-Anleitung](../docs/evaluation-messlauf.md) ·
[Pilotserie-Planung](../docs/p84-pilotserie-planung.md) ·
[Serien-Vorlage](../docs/p84-serien-vorlage.md) ·
[Pilotbericht](../docs/2026-11-27_p84-pilotserie.md) ·
[ADR-0126](../docs/adr/0126-evaluation-in-turn-metriken.md)

## 1. Ziel

Messbar und reproduzierbar belegen, welche Kombination aus Harness, Modell
und Skill-Ausstattung die wenigsten Fehler einbaut, am schnellsten, am
token-effizientesten und am kostengünstigsten arbeitet — und zwar an
*Aufgaben dieses Repos*. Zwei offene Kernfragen, die die öffentliche
Datenlage nicht beantwortet (Recherche §4):

1. Bringt die **Aufteilung von Planung und Implementierung** auf verschiedene
   Modelle (z. B. ausführliche Planung mit lokalem Qwen über pi — schnell und
   „kostenlos" — und Implementierung durch ein starkes Cloud-Modell) bessere
   oder billivere Ergebnisse als die umgekehrte Richtung oder ein
   Einzelmodell?
2. Was bringen die **eigenen Skills** (`.claude/skills/`) messbar — gemessen
   als A/B mit/ohne Skills auf identischen Aufgaben im selben Harness?

Aus den Daten wird nach und nach die Empfehlung „optimalste Kombination"
abgeleitet; jede Antwort nennt Mittelwerte über mindestens n = 5 Läufe, nie
Einzelläufe.

## 2. Scope (In / Out)

### In
- **Aufgabenkorpus** aus diesem Repo: 12–20 nachspielbare Aufgaben
  (nachgespielte Bugs, kleine Features), jede mit deterministischer
  Abnahme-Prüfung (Test rot→grün); Korpus wird eingefroren und gehasht.
- **Protokoll + Ergebnisspeicherung** für Evaluationsläufe (Vertrag in
  `contracts`, Ablage in `core`, K7-Recovery-Pfad; Erweiterung der
  bestehenden `turn_metrics`-Infrastruktur, kein zweiter Datenpfad).
- **Runner** `npm run messlauf:eval` im bestehenden Messlauf-Muster: fährt
  definierte Arme über die vorhandenen Adapter (`pi`, `claude`, `codex`,
  `opencode`, …) durch den Hub.
- **Kosten-/Energierechnung**: Cloud-API-Kosten mit Preis-Snapshot je Lauf;
  lokale Modelle über P81-Energie — ein lokaler Lauf kostet nie 0.
- **Reduzierte Kernmatrix + Split-Szenarien** (§3) als erste Messserie mit
  Report im Messlauf-Format (`docs/messlauf/JJJJ-MM-DD-p83-*.md`).

### Out
- Kein Nachbau externer Benchmarks (SWE-bench, Terminal-Bench & Co. bleiben
  zitierte Kalibrierung — Recherche §2); kein eigener Leaderboard-Webview
  (`#/statistik` darf später anzeigen, was die Ergebnisspeicherung liefert,
  aber kein neuer Dashboard-Aufbau in diesem Epic).
- Keine dauerhafte Nightly-Benchmark-CI — erste Serie + Generator;
  Dauerbetrieb kann anknüpfen, ist aber nicht Ziel dieses Epics.
- Keine neue Modell-/Adapter-Anbindung; vorhandene Adapter reichen
  (Fehlt ein Kandidat, wird er benannt, nicht hier gebaut).
- Kein LLM-as-Judge als einzige Qualitätsinstanz (deterministische Tests
  zuerst; subjektive Qualität geht an P000).

## 3. Design-Details

### Arm-Design (Verconfoundung vermeiden — Recherche §2.2)
Arme sind immer gespleißt, damit mindestens eine Variable pro Vergleich fix
bleibt:

- **Modellvariation bei konstantem Harness** (z. B. pi mit lokalem
  Planungsmodell vs. starkem Cloud-Modell; opencode analog).
- **Harness-Variation bei konstantem Modell**, wo die Adapter dasselbe
  Modell hergeben.
- **Skills A/B nur innerhalb eines Harness** (die Harness-Installationen laden Skills
  unterschiedlich nativ; über Harness hinweg gemessen wäre das der Harness-
  Effekt, nicht der Skill-Effekt). Immer-geladene Regel-Last und
  on-demand-geladene Skills werden getrennt ausgewiesen (Recherche §3.5).
- **Split-Szenarien:** (a) billig/lokal plant → stark implementiert,
  (b) stark plant → billig/lokal implementiert, (c) Kontrollarm: dasselbe
  Einzelmodell für beides. Beide Split-Richtungen auf identischem Korpus;
  Phasentrennung im Protokoll dokumentieren (Plan-Lauf und
  Bau-Lauf sind zwei aufeinanderfolgende Sessions desselben Arms).

### Reduzierte Kernmatrix (vorgezeichnet, nicht hochskaliert)
Kernkorpus (12–20 Aufgaben) × Arme: {pi, claude-code, opencode} ×
{lokales Modell, Cloud-Modell} × {Skills an, Skills aus}, plus die drei
Split-Szenarien auf einem Teilkorpus. n ≥ 5 Läufe je Arm; berichtet werden
Median und Streuung/KI je Metrik und je Aufgabe (Recherche §2.5 — Einzelläufe
sind Rauschen). Evaluationsfragen werden **vor** der ersten Serie
festgeschrieben (dieses Epic), Ergebnisse danach nicht mehr umdefiniert.

### Metriken je Lauf (Mindestmenge)
1. **Fehlerquote:** Abnahme-Test/Lint/Typecheck rot am Laufende; zusätzlich
   gezählte Nachbesserungen im Lauf.
2. **Wandzeit** pro Task (Runner-Stoppuhr) und Token-Verbrauch getrennt
   (Input/Output, aus `usage`-Events/`turn_metrics`, ADR-0003/0006).
3. **Kosten:** Cloud = Preis-Snapshot (Preisdatum im Datensatz); lokal =
   Energie über P81-Werte; „kostenlos" ist kein Messwert.
4. **Ergebnisqualität:** deterministische Prüfung pro Aufgabe (Test
   rot→grün); subjektive Qualitätsurteile des Nutzers wandern nach P000.

### Ergebnisspeicherung und Report
Ergebnisdatensatz (Arm, Aufgabe, Harness+Version, Modell, Modellpreis-Datum,
Skills an/aus, Wiederholung, alle Metriken) in die bestehende
Turn-Metrik-/Statistik-Infrastruktur; Rekonstruierbarkeit aus JSONL +
Snapshot nach K7. Report-Generator schreibt datierte Messlauf-Reports;
der Run-Extraktor (`scripts/skill-runs.mjs`, P72) liefert die
Skill-Zuordnung pro Lauf nachträglich.

## 4. Aufgaben

- [x] **T84.1** Aufgabenkorpus einfrieren: 12–20 nachspielbare Aufgaben aus
  diesem Repo mit deterministischer Abnahme-Prüfung; Korpus-Hash ins Repo;
  Erzeugungsdatum je Aufgabe notieren (Kontaminationsschutz, Recherche
  §2.4). [Korpus-Abnahme](../docs/messlauf/2026-11-25-p84-korpus.md) → AC-P84-1
- [x] **T84.2** Evaluations-Protokoll + Ergebnisspeicherung als Contract in
  `@ancientvoid/contracts` und Core-Modul (Erweiterung `turn_metrics`-Welt,
  K7-Recovery-Pfad dokumentiert). → AC-P84-2, AC-P84-3
- [x] **T84.3** Runner `npm run messlauf:eval` (`scripts/messlauf-eval.mjs`,
  Messlauf-Muster): Arm-Definition als Datei, fährt Arme über bestehende
  Adapter durch den Hub; K8-Klasse (parallele Sessions ohne Verlust): der
  Runner bricht laut, statt Läufe still zu droppen. → AC-P84-2
- [x] **T84.4** Kosten-/Energiebuchung: Preis-Snapshot je Lauf im
  Datensatz; lokale Arme mit P81-Energie; Report weist beides getrennt aus.
  → AC-P84-3
- [x] **T84.5** Skills-A/B innerhalb je eines Harness (an/aus auf
  identischen Aufgaben; immer geladene Regel-Last konstant halten und
  ausweisen). → AC-P84-4
- [x] **T84.1b** Sieben aus dem Text nicht lösbare Aufgaben
  ([Befund](../docs/p84-pilotserie-planung.md)) nennen ihren
  Schnittstellenvertrag; `scripts/eval/corpus.test.mjs` prüft „Namen im Test
  stehen am Start oder im Text“. → AC-P84-2
- [ ] **T84.6** Erste Kernserie auf der reduzierten Matrix (n ≥ 5 je Arm,
  Median + Streuung je Metrik und Aufgabe). → AC-P84-2, AC-P84-6
- [ ] **T84.7** Split-Szenarien (a)/(b)/(c) auf demselben Korpus,
  Phasentrennung Plan/Bau im Protokoll. → AC-P84-5
- [ ] **T84.8** Report-Generator (Code fertig, `scripts/eval/report.mjs`) + erster datierter Report
  `docs/messlauf/JJJJ-MM-DD-p83-eval-kernserie.md`; datenbasierte
  Kombinations-Empfehlung (Anhang im Report) als Entscheidungsvorlage. → AC-P84-2…6

Nachtrag 2026-11-27 (Nutzerauftrag: vollständige Daten, mehr Aufgabenarten,
nach und nach erfassen, was wie gut funktioniert und warum):

- [x] **T84.9** Laufdiagnose je Lauf (Werkzeuge, Fehler, abgelehnte Aufrufe,
  eigene Prüfungen, geänderte Dateien, Abnahmefehler) und Ablage je Serie im
  Benchmark-Repo (erstmals für
  [`pilot-6`](../docs/2026-11-27_p84-pilotserie.md)). → AC-P84-2
- [ ] **T84.10** Claude Code gegen z.ai: In `pilot-5`/`pilot-6` hatte jeder Lauf
  abgelehnte Aufrufe („Auto mode is unavailable“). Berechtigungsmodus für
  `claude` und `claude-zai` auf `manual` (Hub-Config `defaultPermissionMode`,
  Rückfragen über das Hub-Gate), Smoke ohne Ablehnung, dann beide Zellen neu messen.
  → AC-P84-6
  *(Stand 27.11.2026: Benchmark-Hub-Konfiguration steht auf `manual`, Hub neu
  gestartet und gesund; Smoke und Neu-Messung warten auf Anbieterkontingent.)*
- [x] **T84.11** Drei schwerere Aufgaben
  ([Abnahme](../docs/messlauf/2026-11-25-p84-korpus.md)). → AC-P84-1
- [x] **T84.12** Weitere Aufgabenarten: Fehlersuche nur aus dem Symptom
  (`steer-lag-symptom`), Adapter-Aufgabe (`pi-env-files`), UI-Abnahme
  (`neu-modal`), Verständnisfrage mit deterministischer Prüfung
  (`k7-verstaendnis`); je Art „Start rot, Referenz grün" belegt
  ([Abnahme](../docs/messlauf/2026-11-27-p84-korpus-arten.md)). → AC-P84-1
- [x] **T84.13** Zeitlimit und offene Rückfrage als Ergebnis im Vertrag
  ([ADR-0128](../docs/adr/0128-zeitlimit-und-rueckfrage-als-ergebnis.md):
  `EvalRunInput.outcome`, abgebrochene Läufe in der Ergebnistabelle —
  Mediane zeigen nicht mehr nur Überlebende; ein Timeout an toter Engine
  bleibt Infrastruktur-Wiederholung). → AC-P84-2
- [x] **T84.14** Cache-Schreib- und -Lese-Token beim Claude-Adapter getrennt
  bepreisen ([ADR-0127](../docs/adr/0127-cache-token-getrennt-bepreisen.md):
  Ereignis, Datensatz und Tarif führen `cacheWriteInputTokens` bzw.
  `cacheWriteUsdPerMillion`; Zusammenfassung bepreist getrennt). → AC-P84-3
- [x] **T84.15** Serienübersicht im Benchmark-Repo (Serie × Zelle × Aufgabe):
  `npm run messlauf:eval -- overview --repo <benchmarks>` generiert
  `evaluation/uebersicht.md` je Korpus-/Protokollstand — Serien mit
  anderem Stand werden nie zusammengerechnet. → AC-P84-6

Die nächste Messserie mit Aufgabenklassen ist in
[EPIC-P87](EPIC-P87-messserie-aufgabenklassen.md) geplant.
Die [Repo-Evaluation in P90](EPIC-P90-namen-scroll-prompt-enhancer.md)
erweitert den P84-Ergebnisweg und die bestehende Eval-Suite um kontrollierte
Vergleiche von Kontext, Skills, Hooks, Guardrails und Regeln je Repo.

## 5. Acceptance Criteria

- **AC-P84-1 (Korpus):** Korpus eingefroren + gehasht; jede Aufgabe hat eine
  deterministische Abnahme-Prüfung, die an einer Referenzlösung grün und am
  unbedienten Start rot ist; Erzeugungsdatum je Aufgabe dokumentiert.
- **AC-P84-2 (Reproduzierbarkeit):** Jeder gemeldete Arm-Wert beruht auf
  n ≥ 5 Läufen und wird mit Median und Streuung berichtet; ein zweiter
  voller Lauf derselben Kernserie reproduziert die Rangfolge der Arme auf
  den aggregierten Metriken (K7: Datensatz aus JSONL + Snapshot
  rekonstruierbar).
- **AC-P84-3 (Kosten):** Jeder Ergebnisdatensatz trägt Token (Input/Output
  getrennt) und eine Kostenbasis (Preis-Snapshot mit Datum oder
  P81-Energie); kein Lauf mit Kosten 0.
- **AC-P84-4 (Skills):** Der Skill-Effekt wird binnen eines Harness
  gemessen; ein Effekt wird nur dann berichtet, wenn er die Arm-Streuung
  überschreitet — sonst explizit „nicht messbar getrennt vom Rauschen".
- **AC-P84-5 (Split):** Beide Split-Richtungen + Kontrollarm liegen auf
  identischem Korpus vor; die Auswertung nennt eine datenbasierte
  Empfehlung (oder erklärt, warum die Datenlage dafür noch nicht reicht).
- **AC-P84-6 (Variablen-Trennung):** Mindestens je ein Vergleich variiert
  nur das Modell (Harness fix) bzw. nur den Harness (Modell fix);
  verconfoundete Zeilen des Reports sind als solche gekennzeichnet.
- **AC-P84-7 (Qualität):** Mechanische Korrektheit kommt aus
  deterministischen Tests; subjektive Qualitätsurteile sind nach
  **[P000 T000.39](EPIC-000-testsuite-fuer-menschen.md) verschoben** und werden hier nicht
  vorweggenommen.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P84-8:** Wenn Kontamination oder Ausreißer-Aufgabe verzerren: Eine Aufgabe dominiert ein Ergebnis (oder war doch in Trainingsdaten), dann muss das System (laut Epic-Scope) sicherstellen: n ≥ 5, Per-Aufgabe-Ausweisung bleibt sichtbar, Median statt Mittel, Korpus-Hash; Aufgaben mit Trainingszeitraum-Verdacht werden gekennzeichnet und in einer Zweitbetrachtung ohne… (← PM84-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P84-9:** Wenn Kosten-Drift macht die Serie ungleich: Modelle werden umbenannt, Preise bewegen sich während der Serie, dann muss das System (laut Epic-Scope) sicherstellen: Preis-Snapshot mit Datum je Lauf (AC-P84-3); Vergleiche über Preisdatum hinweg werden im Report als solche markiert, nicht verschleiert (← PM84-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P84-10:** Wenn Stichprobe zu klein / nichtreproduzierbar: Zwei Läufe, drei Meinungen, dann muss das System (laut Epic-Scope) sicherstellen: AC-P84-2 erzwingt n ≥ 5 + Reproduktionslauf; Einzelläufe erscheinen im Report nie als Ergebniszeile (← PM84-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P84-11:** Wenn Skill-Wirkung nicht kausal trennbar: die Harness-Installationen laden Skills unterschiedlich nativ, oder die immer-geladene Kontext-Last vermischt sich mit dem A/B, dann muss das System (laut Epic-Scope) sicherstellen: A/B nur binnen Harness (AC-P84-4), immer/on-demand getrennt ausgewiesen (Recherche §3.5); kein Harness-übergreifender Skill-Vergleich als „Ergebnis" (← PM84-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P84-12:** Wenn Harness-/Modell-Version drifftet während der Serie, dann muss das System (laut Epic-Scope) sicherstellen: Version/Fingerprint je Lauf im Datensatz; ein Kandidatenwechsel startet den Arm neu, alte Läufe bleiben mit ihrem Stand lesbar (← PM84-6). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

Planungsunsicherheiten (kein Störfall):
- PM84-5: Planungsunsicherheit, kein Störfall — Runner wird zum Wissenschaftsprojekt:.

## 6. Premortem

**Ende P84, gescheitert. Warum?**

1. **PM84-1 Kontamination oder Ausreißer-Aufgabe verzerren:** Eine Aufgabe dominiert
   ein Ergebnis (oder war doch in Trainingsdaten). Mitigation: n ≥ 5,
   Per-Aufgabe-Ausweisung bleibt sichtbar, Median statt Mittel, Korpus-Hash;
   Aufgaben mit Trainingszeitraum-Verdacht werden gekennzeichnet und in einer
   Zweitbetrachtung ohne sie gerechnet.
2. **PM84-2 Kosten-Drift macht die Serie ungleich:** Modelle werden umbenannt,
   Preise bewegen sich während der Serie. Mitigation: Preis-Snapshot mit
   Datum je Lauf (AC-P84-3); Vergleiche über Preisdatum hinweg werden im
   Report als solche markiert, nicht verschleiert.
3. **PM84-3 Stichprobe zu klein / nichtreproduzierbar:** Zwei Läufe, drei Meinungen.
   Mitigation: AC-P84-2 erzwingt n ≥ 5 + Reproduktionslauf; Einzelläufe
   erscheinen im Report nie als Ergebniszeile.
4. **PM84-4 Skill-Wirkung nicht kausal trennbar:** die Harness-Installationen laden Skills
   unterschiedlich nativ, oder die immer-geladene Kontext-Last vermischt sich
   mit dem A/B. Mitigation: A/B nur binnen Harness (AC-P84-4),
   immer/on-demand getrennt ausgewiesen (Recherche §3.5); kein
   Harness-übergreifender Skill-Vergleich als „Ergebnis".
5. **PM84-5 Runner wird zum Wissenschaftsprojekt:** _(Planungsunsicherheit, kein Störfall)_ Volle Kreuzmatrix, Live-
   Dashboard, LLM-Judge-Kette. Mitigation: reduzierte Kernmatrix (§3),
   Report bleibt Markdown im Messlauf-Muster, Judge ist deterministisch;
   was darüber hinaus will, braucht ein Folge-Epic.
6. **PM84-6 Harness-/Modell-Version drifftet während der Serie:** Mitigation:
   Version/Fingerprint je Lauf im Datensatz; ein Kandidatenwechsel startet
   den Arm neu, alte Läufe bleiben mit ihrem Stand lesbar.

## 7. Definition of Done

Alle ACs grün; `npm run gate` lokal und die GitHub-Actions-Läufe (`verify`,
`k8`, `e2e`) auf dem Abschluss-PR grün (Rot allein wegen Umgebung benannt,
nie als Pass gezählt — `docs/testing-e2e.md`); Runner + Report-Generator
haben Tests auf Verhaltenshöhe (rot-dann-grün, Skill `write-tests`); erster
datierter Report mit vollständiger Kernserie liegt in `docs/messlauf/`;
Empfehlungs-Anhang aus Daten geschrieben; `check:context`/`check:epics` grün;
`epics/README.md` nachgezogen; der Runner ist registriert und aufrufbar
(`npm run messlauf:eval`), nicht nur gebaut. Menschen-Abnahmen
(Qualitätsurteile): nach P000 verschoben. Tracker-Issue nach `docs/issues.md`
(Anlage: Epics-Auftrag); Defekt-PRs im Epic tragen `Fixes #`.

## Retro (Zwischenstand Werkzeugbau, 29.11.2026)

Bewertet ist der Werkzeugbau, nicht das Epic: T84.6–T84.8 und der Rest von
T84.10 warten auf Anbieterkontingent, das Epic bleibt deshalb offen
(Nutzerentscheid 29.11.2026, kein delegierter Agentenrest). Die Retro gegen
alle AC folgt mit dem ersten Kernserien-Report. Zeitraum 24.11.–28.11.2026
(`6f8798e1` → `66d87388`), 16 gemergte PRs (#420, #427, #439, #448, #449,
#453, #454, #456, #458, #459, #461, #462, #463, #467, #473, #474), 24 Commits
ohne Merges an den Eval-Pfaden (Korpus, Runner, Vertrag, Report,
ADR-0126 bis 0128, Berichte).

| AC | Stand | Beleg / was fehlt |
|---|---|---|
| AC-P84-1 | 🟢 | 19 Änderungen + Negativkontrolle in `scripts/eval/corpus.json`, Hash erzwungen in `scripts/eval/corpus.mjs:32-34`; Test „pins twenty distinct historical changes, one negative control and a shared split subset“ (`scripts/eval/corpus.test.mjs:10`). „Start rot, Referenz grün“ als datierte `verify-corpus`-Läufe: 25.11. 12 Aufgaben (`docs/messlauf/2026-11-25-p84-korpus.md:9-22`), drei schwere (`:45-49`), vier Arten 27.11. (`docs/messlauf/2026-11-27-p84-korpus-arten.md:47-53`). `createdOn` je Aufgabe. Nicht belegt: ein eigener Verify-Lauf der Negativkontrolle (nur Struktur-Test `corpus.test.mjs:15-18`, Pilot 22/22) |
| AC-P84-2 | 🟡 | Vertrag `packages/contracts/src/runs/evaluation.ts:44`, Core `packages/core/src/modules/runs/evaluation.ts`, K7 nach ADR-0126 (`docs/adr/0126-evaluation-in-turn-metriken.md:14-21`, `:52-60`); Test „P84 saves 20 parallellaufende Abnahmen ohne Lücken und liest sie nach Neustart mit leerem Turn-Cache“ (`apps/hub/test/eval.integration.test.ts:11`); Runner `npm run messlauf:eval` (`package.json:40`), „P84 batch failed“, „Incomplete series“, „budget exhausted“ (`scripts/eval/evaluation.test.mjs:127`, `:162-168`, `:239-249`). Fehlt: keine Serie mit n ≥ 5 und kein Reproduktionslauf — `pilot-6` hatte n = 2 je Zelle und ist ungültig (105 von 110, `docs/2026-11-27_p84-pilotserie.md:12-13`); n ≥ 5 erzwingt weder Protokoll noch Report (`scripts/eval/protocol.mjs:46` erlaubt 2, `scripts/eval/report.mjs:19` verlangt 3) |
| AC-P84-3 | 🟢 | Token getrennt (`evaluation.ts:103`, `:107-108`); Kostenbasis mit Datum (`:8-11` Preis-Snapshot, `:20-26` P81-Energie); „kein Lauf mit Kosten 0“ für abgeschlossene Läufe erzwungen (`:117-119`, Test „keeps the old invariants for completed runs: positive turns and cost, build last“, `packages/contracts/test/runs-evaluation-summary.test.ts:50`); lokal über P81 (`scripts/eval/energy.mjs:11-33`, wirft ohne positive Watt); Cache-Schreiben getrennt bepreist seit ADR-0127 (`evaluation.ts:45-53`, `:59-62`; Test `eval.integration.test.ts:178`). Bewusste Ausnahme: ein abgebrochener Cloud-Lauf ohne Zug kostet 0 (ADR-0128 `:52-54`) |
| AC-P84-4 | 🟡 | A/B binnen Harness angelegt: `skillsAb` (`scripts/eval/protocol.mjs:40`), Arme `<zelle>-plain`/`<zelle>-skills` (`:98-102`), Regeln in beiden Armen (`scripts/eval/workspace.mjs:43-61`); „nicht messbar getrennt vom Rauschen“ im Report (`scripts/eval/report.mjs:177-184`), getestet nur der Negativfall (`scripts/eval/evaluation.test.mjs:173`). Fehlt: kein `-skills`-Arm gelaufen (Pilot nur `-plain`, `docs/2026-11-27_p84-pilotserie.md:37-101`); Regel-Last nur als Hash, ohne Token- oder Kostenzuordnung (`report.mjs:212-215`) |
| AC-P84-5 | 🔴 | Split binnen Harness im Protokoll erzwungen (`scripts/eval/protocol.mjs:107`), vier Aufgaben mit `split`-Markierung (`corpus.test.mjs:14`). Keine Split-Richtung und kein Kontrollarm gemessen (T84.7 offen) |
| AC-P84-6 | 🟡 | Zellen und Ein-Variablen-Vergleiche erzwungen (`scripts/eval/protocol.mjs:111-114`, Test `evaluation.test.mjs:226`); der Report kennzeichnet „Skills“/„Modell“/„Harness“/„Mehrere Faktoren“ (`scripts/eval/report.mjs:105-115`) — ohne Test auf diese Zeichenketten, und `scripts/eval/pilot-report.mjs` kennt keine Kennzeichnung. Fehlt: T84.10 (79 von 426 Aufrufen bei `claude-zai` abgelehnt, `docs/2026-11-27_p84-pilotserie.md:222-228`); `manual` am Benchmark-Hub steht, Smoke ohne Ablehnung und Neu-Messung offen |
| AC-P84-7 | 🟢 | Subjektive Urteile nach P000 T000.39 verschoben (`EPIC-000-testsuite-fuer-menschen.md:257-264`), hier nicht vorweggenommen |

**Premortem:** eingetreten 3 von 6. 2 (Kosten-Drift) als Drift der Messsemantik:
Cache-Schreiben und -Lesen in einer Zahl, Kosten als untere Schranke (ADR-0127
`:41-45`, PR #458). 3 (Stichprobe zu klein): nur n = 2, `pilot-6` ungültig.
6 (Versions-Drift): maki 0.6.5 gemessen, 0.7.4 aktuell
([P87](EPIC-P87-messserie-aufgabenklassen.md) `:34`); fünf Korpusstände im
Fenster, `pilot-6` drei Stände zurück. Nicht eingetreten: 1
(Kontamination/Ausreißer — nicht prüfbar; stattdessen Deckeneffekt, 104 von 105
bestanden), 4 (Skill-Wirkung — kein `-skills`-Arm gelaufen), 5 (Runner als
Wissenschaftsprojekt — kein Dashboard, kein LLM-Judge; gewachsen ist er mit
21 Dateien und 2350 Zeilen in `scripts/eval`, auf Nutzerauftrag). Außerhalb
des Premortem eingetreten: Anbieterkontingent erschöpft (8 ungültige Versuche,
`docs/2026-11-27_p84-pilotserie.md:205-209`, PR #459), sieben Aufgaben aus dem
Text unlösbar (T84.1b, PR #461), Arbeitskopien ohne eigenes Git (ea5116ac),
Nightly ohne Git-Historie ([BUG-0296](../bugs/bug-0296-nightly-ohne-historie-korpustest-rot.md)).

**Erkenntnisse**

1. Der Korpus war zu leicht: 104 von 105 Läufen bestanden, jede Pilotaufgabe änderte eine Datei um 3 bis 8 Zeilen
   (`docs/2026-11-27_p84-pilotserie.md:256-258`). Schwere Aufgaben (T84.11) und vier Aufgabenarten (T84.12) kamen aus dem
   Pilot, nicht aus der Planung.
2. Eine Serie misst zuerst den Prüfstand: Berechtigungsmodus, Kontingent und Arbeitskopien ohne eigenes Git kosteten drei
   Piloten, bevor `pilot-6` brauchbare Daten lieferte (`docs/p84-pilotserie-planung.md:74-94`).
3. „Start rot, Referenz grün“ ist ein datierter Skript-Lauf (`scripts/eval/verify-corpus.mjs`), kein Gate. Der
   Korpustest fiel ab PR #461 in jedem Nightly, weil `nightly.yml` die Historie nicht holte — fünf Läufe lang nur als
   Auto-Issue #465 sichtbar, ohne Sichtung (BUG-0296, Fix PR #497). Die Voraussetzung stand in der Anleitung
   (`docs/evaluation-messlauf.md:14`).
4. Die Schwellen stehen nur im Epic: n ≥ 5 (AC-P84-2) erzwingt weder Protokoll noch Report, die
   Verconfounded-Kennzeichnung hat keinen Test, und die Abbruchpfade von `scripts/eval/run-series.mjs` (`:56`,
   `:74-94`) importiert kein Test.
5. Ein Defekt-Fix ohne Bug-Akte: PR #458 („Cache-Token von ACP-Agenten und cursor gehen nicht mehr verloren“) trägt
   weder BUG-Nummer noch `Fixes #`; `bugs/` hatte bis BUG-0296 keinen Eintrag zum Eval-Bereich.

**Action Items**

- AI-P84-1: n ≥ 5 vor der Kernserie erzwingen — Protokoll der Kernserie oder Report weist n < 5 als nicht berichtbar
  aus, Test rot→grün. — zurück als: T84.6 (Vorbereitung).
- AI-P84-2: Kennzeichnung verconfoundierter Zeilen testen („Mehrere Faktoren“ u. a.) und in `pilot-report` nachziehen;
  Abbruchpfade `run-series.mjs` (drei Infra-Ausfälle, `recordAborted`) mit Test belegen. — zurück als: T84.6
  (Vorbereitung).
- AI-P84-3: Skill-Effekt und Regel-Last: positiver Fall „Skills trennbar“ testen, Regel-Last je Arm mit Token oder
  Kosten ausweisen. — zurück als: T84.6.
- AI-P84-4: `p83`-Reste auf `p84` ziehen — Reportname in `scripts/messlauf-eval.mjs:140-141`, in
  `docs/evaluation-messlauf.md` und in T84.8; kein Test pinnt den Namen, einer soll es künftig. — zurück als: T84.8.
- AI-P84-5: Verify-Lauf der Negativkontrolle datiert ablegen; Smoke ohne Ablehnung für `claude` und `claude-zai`. —
  zurück als: T84.10.
- AI-P84-6: Nightly `vitest-full` grün belegen und BUG-0296 auf `done` ziehen. — zurück als: Bug
  ([BUG-0296](../bugs/bug-0296-nightly-ohne-historie-korpustest-rot.md)). *Erledigt 29.11.2026: Fix
  PR #497, Nightly-Lauf 46296527437 auf `4423d5f7`, `vitest-full` grün.*
