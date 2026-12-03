# EPIC-P88 — Empfehlungen und Routing: welche Kombination wofür

**Status:** Planungsentwurf; T88.8a und T88.8b umgesetzt 01.12.2026 (Nutzerauftrag: Agenten und Ziele der Loops vordefiniert statt Freitext) · **Phase:** P88 · **Dauer:** 2–3 Agenten-Wochen · **Tracker:** [#469](https://github.com/securesight-ai/AncientVoid/issues/469)
**Abhängigkeit:** Ergebnisvertrag aus [P84](EPIC-P84-ai-arbeit-evaluation-benchmark.md) (T84.1–T84.5); belegte Klassenwerte aus [P87](EPIC-P87-messserie-aufgabenklassen.md). Der Planungsauftrag erlaubt den Entwurf vor grünen Vorgängern, die Umsetzung braucht ein eigenes Go. Automatische Auswahl erst mit P87-Daten.

**Vorgezogen (04.12.2026):** Die Regelstufe für Loops und Swarm (T88.7, T88.8, T88.9 für Loops/Swarm, T88.10; T88.1/T88.3 in schmaler Form) setzt [P102](EPIC-P102-routing-loops-swarm-lokal-zuerst.md) um. Hier bleiben Beleglage, Empfehlungs-Reiter und Vorschlag beim Anlegen.

## 1. Ziel

In der Oberfläche steht, welche Kombination aus Harness, Modell und Anbieter für
welche Aufgabe empfohlen wird, und **eine** Entscheidungsfunktion versorgt neue
Sessions, Teams/Swarm, Loops und Dark Factories, Automationen und den
Orchestrator. Sie wählt je AncientVoid-Instanz und Nutzer nur aus dem, was dort
wirklich verfügbar ist.

„Beste Entscheidung“ heißt hier: die am besten **belegte** Wahl unter den
Vorgaben, mit sichtbarer Beleglage. Optimalität wird nie behauptet.

## 2. Scope (In / Out)

### In
- Aufgabenprofil, Beleglage je Kombination, deterministische Auswahlregeln.
- Hub-Route, Journal je Entscheidung, Rückmeldung (übernommen, überstimmt,
  Ergebnis).
- PWA: Empfehlungsansicht, Vorschlag beim Anlegen, Routing-Einstellungen.
- Anbindung von Swarm/Teams, Loops, Automationen.
- Opt-in-Eskalation: nach roten Prüfungen ein stärkerer Versuch, begrenzt.

### Out
- Kein lernendes Modell ([P89](EPIC-P89-eigene-kleine-modelle.md)), kein LLM als
  Entscheider.
- Kein Modellwechsel mitten in einer Session (Übergabe bleibt P21).
- Keine Änderung an Berechtigungsmodus, Sandbox oder Freigaben.
- Kein Datenaustausch zwischen Instanzen.

## 3. Design-Details

### 3.1 Aufgabenprofil
Art (Fehlerbehebung, Funktion, Review, Verständnisfrage, unbekannt), Schwere
(`klein`/`mittel`/`schwer`/unbekannt, Regel aus P87), Ziel (Erfolg, Tempo,
Kosten), Grenzen (nur lokal, erlaubte Anbieter, Budget). Der Nutzer wählt; ein
Vorschlag ist als solcher markiert. Unbekannt bleibt unbekannt.

### 3.2 Kandidaten
Registrierte Adapter, Modellkataloge und eigene Modelle (ADR-0060), erreichbare
Hosts, zuletzt gemeldete Kontingentausfälle, Budgetrest. Was nicht verfügbar
ist, wird mit Grund ausgeschlossen und angezeigt. Dazu zählen Zugänge, deren
Bedingungen das Werkzeug nicht erlauben (GLM Coding Plan: nur die in
[P87](EPIC-P87-messserie-aufgabenklassen.md) verlinkte Werkzeugliste).

### 3.3 Beleglage
| Stufe | Bedeutung |
|---|---|
| gemessen | n ≥ 3 je Kombination × Klasse, ein Korpus- und Konfigurationsstand |
| dünn | weniger Läufe |
| Annahme | gepflegte Vorgabe, als Annahme beschriftet |
| keine Daten | keine Empfehlung, Standard des Nutzers gilt und wird so benannt |

Quelle ist die Serienzusammenfassung aus P84 (`EvalSeriesSummary`). Anzeige mit
Messdatum und Preisdatum. Ändert sich der Modell- oder Harness-Fingerprint,
verliert der Beleg die Stufe „gemessen“. Abbrüche zählen sichtbar gegen eine
Kombination (T84.13). Kosten, die nur als Schranke bekannt sind, werden so
gezeigt (T84.14).

### 3.4 Regel
Erst Grenzen filtern, dann Bestehensquote mit n, dann das gewählte Ziel
(Wandzeit oder Kosten). Ergebnis: bis zu drei Vorschläge mit Begründung und den
Ausschlussgründen. Gleiche Eingabe ergibt gleiche Ausgabe. Ein kleines Modell
wird für eine Klasse nur vorgeschlagen, wenn seine gemessene Bestehensquote dort
über der Schwelle aus P87 liegt; die Kontextstufe der Messung steht dabei.

### 3.5 Contract und Route
`packages/contracts/src/routing/`, Core-Modul `routing`, Route
`POST /api/routing/recommend` in
`apps/hub/src/modules/routing/routing.routes.ts`. ADR vor dem ersten Code.
Jede Entscheidung wird journaliert (Profil, Kandidaten, Wahl, Beleglage,
Regelstand, Überstimmung): rekonstruierbar (K7), Großes als Blob (K5).

### 3.6 Oberfläche
- Reiter „Empfehlungen“ unter `#/statistik`: Matrix Klasse × Ziel; Antippen
  zeigt Begründung und Rohwerte. Auf dem Handy als Liste.
- Neue Session, Team-Plan, Loop-Start: Chip „Empfohlen“, mit einem Tipp
  übernommen.
- Einstellungen: Modus `aus`, `vorschlagen` (Standard), `automatisch`;
  erlaubte Anbieter, nur lokal, Budgets.

### 3.7 Verbraucher
Swarm wählt nur innerhalb der Modell-Allowlist des Rahmens. Externe Loops
bekommen die Wahl beim Start (Adapter, Modell); ihr Inneres bleibt unberührt.
Automationen nutzen Routing nur je Automation aktiviert.

### 3.8 Sicherheit
Routing wählt nur aus. Aufgabentext ist Datum; Agentenausgaben ändern nie
Regeln oder Einstellungen. Budgetdeckel und Freigaben gelten unverändert.

## 4. Aufgaben

- [ ] **T88.1** ADR und Contract (Profil, Kandidat, Beleg, Entscheidung).
  → AC-P88-1
- [ ] **T88.2** Beleglage aus Serienzusammenfassungen inklusive Verfall.
  → AC-P88-2
- [ ] **T88.3** Auswahlregeln mit Tabellen-Tests. → AC-P88-3
- [ ] **T88.4** Route, Policy, Journal und Wiederherstellung (K5, K7).
  → AC-P88-4
- [ ] **T88.5** Reiter „Empfehlungen“ mit Spec (K10). → AC-P88-5
- [ ] **T88.6** Vorschlag beim Anlegen und Routing-Einstellungen. → AC-P88-5
- [ ] **T88.7** Swarm/Teams anbinden. → AC-P88-6
- [x] **T88.8a** Loops wählen Agent und Modell aus dem Katalog statt Freitext: Adapter erklären die
  Standardform eines Zugs ohne Menschen (`capabilities.headless`), der Hub setzt die Wahl in den
  Befehl um ([ADR-0140](../docs/adr/0140-loop-agenten-aus-dem-katalog.md)). → AC-P88-8
- [x] **T88.8b** Loops erkennen die Dokumente eines Projekts als Ziele (PRD, Epics mit Aufgaben,
  Bugs, ADRs) und zeigen sie als Liste mit Suche statt getippter Kennung
  ([ADR-0142](../docs/adr/0142-loop-ziele-aus-dokumenten.md)). → AC-P88-9
- [ ] **T88.8** Loops und Automationen anbinden. → AC-P88-6
- [ ] **T88.9** Rückmeldung je Entscheidung (Ergebnis der Prüfungen,
  Überstimmung). → AC-P88-4
- [ ] **T88.10** Opt-in-Eskalation mit Versuchs- und Kostendeckel.
  → AC-P88-7

## 5. Acceptance Criteria

- **AC-P88-1:** ADR angenommen; alle Verbraucher nutzen denselben Contract.
- **AC-P88-2:** Keine Anzeige nennt „gemessen“ bei n < 3, gemischtem Stand oder
  geändertem Fingerprint (Test).
- **AC-P88-3:** Nicht verfügbare, verbotene oder nach Anbieterbedingungen
  unzulässige Kombinationen werden nie gewählt; ohne Daten gibt es keine Scheinempfehlung.
- **AC-P88-4:** Nach Hub-Neustart sind alle Entscheidungen samt Ergebnis
  rekonstruiert; eine ausgefallene Auswahl ist als Ereignis sichtbar.
- **AC-P88-5:** Empfehlung, Begründung und Rohwerte sind auf Handy und Desktop
  erreichbar; offline mit Zeitstempel.
- **AC-P88-6:** Modus `aus` ändert das Verhalten keines Verbrauchers.
- **AC-P88-7:** Eskalation überschreitet nie Versuchs- oder Kostendeckel.
- **AC-P88-9:** Ein Loop mit Ziel-Option listet die Dokumente eines Projekts als Ziele
  (`listTargets`), die Oberfläche zeigt sie mit Suche und Art-Filter; eine Aufgabe ist ohne
  getippten Auftrag ein Lauf. Beleg: `packages/loops/ralph-hub/test/ralph-hub.targets.test.ts`,
  `apps/hub/test/modules/loops/loop-targets.test.ts`, `e2e/specs/ralph-hub.spec.ts`.
- **AC-P88-8:** Ein Loop-Start nimmt Agent und Modell aus dem Katalog des Hubs (Adapter mit
  erklärter Standardform); der Hub setzt die Wahl in die Standardform um, ein direkt gegebener
  Befehl gewinnt, ohne solchen Adapter bleibt der Befehl Pflicht. Beleg:
  `packages/core/test/modules/loops/agents.test.ts`, `registry.test.ts`, `loop-adapter.test.ts`,
  `apps/hub/test/modules/loops/loop-agents.test.ts`, `e2e/specs/ralph-hub.spec.ts`.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P88-10:** Wenn Dünne Daten sehen wie Wahrheit aus, dann muss das System (laut Epic-Scope) sicherstellen: Beleglage ist Teil des Contracts und jeder Anzeige (← PM88-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P88-11:** Wenn Unser Korpus passt nicht zum Projekt des Nutzers, dann muss das System (laut Epic-Scope) sicherstellen: Quelle und Repo der Messung zeigen; eigene Korpora nutzbar halten (← PM88-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P88-12:** Wenn Werte veralten mit Modell- und Preiswechseln, dann muss das System (laut Epic-Scope) sicherstellen: Fingerprint und Preisdatum, Verfall der Stufe (← PM88-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P88-13:** Wenn Automatik verbrennt Kontingent, dann muss das System (laut Epic-Scope) sicherstellen: Standard `vorschlagen`, Deckel, Kontingentausfall schließt den Anbieter vorübergehend aus (← PM88-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P88-14:** Wenn Nur Gewähltes bekommt Daten. Die Empfehlung bestätigt sich selbst, dann muss das System (laut Epic-Scope) sicherstellen: Benchmark-Serien bleiben die Vergleichsquelle; Alltagsergebnisse getrennt ausweisen (← PM88-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

## 6. Premortem

1. **PM88-1 Dünne Daten sehen wie Wahrheit aus.** Mitigation: Beleglage ist Teil des
   Contracts und jeder Anzeige.
2. **PM88-2 Unser Korpus passt nicht zum Projekt des Nutzers.** Mitigation: Quelle und
   Repo der Messung zeigen; eigene Korpora nutzbar halten.
3. **PM88-3 Werte veralten mit Modell- und Preiswechseln.** Mitigation: Fingerprint
   und Preisdatum, Verfall der Stufe.
4. **PM88-4 Automatik verbrennt Kontingent.** Mitigation: Standard `vorschlagen`,
   Deckel, Kontingentausfall schließt den Anbieter vorübergehend aus.
5. **PM88-5 Nur Gewähltes bekommt Daten.** Die Empfehlung bestätigt sich selbst.
   Mitigation: Benchmark-Serien bleiben die Vergleichsquelle; Alltagsergebnisse
   getrennt ausweisen.

## 7. Definition of Done

AC-P88-1 bis -7 durch benannte Tests belegt; `lint`, `typecheck`,
`check:context` grün; `npm run gate` lokal grün und GitHub-Actions-Lauf auf dem
Abschluss-PR grün; jede neue Ansicht und jeder Ablauf mit Spec in `e2e/specs/`;
Feature über Navigation und Einstellungen erreichbar und im Guide beschrieben;
Geräteabnahme nach P000 verschoben; Tracker-Issue gesichtet.
