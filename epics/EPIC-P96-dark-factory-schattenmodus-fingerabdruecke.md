# EPIC-P96 — Dark Factory: Schattenmodus, Differenz-Fingerabdrücke, innere Prüfung

**Status:** offen (Nutzerauftrag 30.11.2026: Epic anlegen; Start braucht Go) · **Phase:** P96 · **Dauer:** 2–3 Agenten-Wochen (Schätzung) · **Tracker:** noch nicht angelegt
**Abhängigkeit:** keine blockierende. Baut auf P91 Spur A auf (ADR-0129, ADR-0133 samt
Nachträgen, gemergt); Quer-Epic wie P94, kein Epic-Gating gegenüber P95. P30/P31 bleiben
On hold und unberührt.

Quelle: Anthropic, „Migrating our Messages API to Rust“ (25.11.2026,
<https://www.anthropic.com/research/migrating-api-to-rust>), und Nutzerauftrag vom
30.11.2026: „… speziell der Teil mit dem Shadowing ist super spannend! Wenn es Sinn macht
das bei uns auch zu integrieren lass es mich wissen und erstelle dann im entsprechenden
Repo und hier ein Epic dafür." Schwester-Auftrag im Repo `securesight-factory`:
Planentwurf 0058 (Vergleichs-Orakel und Differenz-Fingerabdrücke auf der Factory-Seite).

## 0. Bestand (gelesen am 30.11.2026)

| Anthropics Element | `securesight-factory` | `ralph-hub` in `dark` | Was fehlt |
|---|---|---|---|
| Quelle für „richtig“: Regel, Beispiele, bestehendes System als Orakel | Schrittvertrag mit Orakel je REQ/AC/NFR (S02); Vertragsorakel am Basis- und am Kandidatenstand (S04) | eingefrorene Abnahmekriterien und `REQ`; Review-Urteil je Kriterium; CI `verify` | Niemand vergleicht mit einem bestehenden Urteil: Die Review-Rolle ist lasttragend, aber unbelegt |
| Checkpoints: Vergleich Schritt für Schritt | Phasen rot → Executor → grün, Protokoll je Orakel | Gates `verify`, `review`, `ci`, `merge`; `loop.hold` nennt Gate und Grund | Das Gate ist grob; innerhalb der Arbeit gibt es keinen Zwischenstand |
| Fingerabdruck: Form einer Abweichung, Bündelung, Alarm nur bei neuer Art | Versuchs-Fingerabdruck je Task (E26) gegen endloses Wiederholen | keiner; Rückmeldung `{gate, reason, log}` je Lauf | Dieselbe Störung kostet jeden Lauf Reparaturversuche; keine Zuordnung zu bekannten Bugs |
| Innere Schleife: Sekunden, Sandbox, eigenes Repro, lokaler Prüfer | S04: isolierter Baum oder Container ohne Netz, Zeitbudget, Wiederholung (`flaky`) | Der Agent prüft selbst (Prompt-Regel 2); erste fremde Prüfung sind Review und CI | Kein deterministischer Prüfer zwischen Agent und Review |
| Naht: Mensch prüft den Fix, bevor er nach außen wirkt | Modus b: Abnahme je Kandidaten-SHA; Modus a: keiner | keiner (Design, ADR-0129) | Anthropic hält die Naht für nötig: Der Agent fand „den billigsten Weg, passende Ausgaben zu erzeugen" |
| Äußere Schleife: Wirkt der Fix im Echtbetrieb? | Evaluation je Iteration auf dem Fitness-Korpus | CI im PR, Nightly auf `main`, Auslöser „verify rot auf main“ | Kein Vorher-nachher über Läufe hinweg |
| Merk-Schleife: Korrektur wird Regel, Regel wird Prüfung | Retro je Iteration; Policies versioniert (`rule_history`) | Übergabetext, Bug-Akten, ADRs, `skills:curate` | Kein Weg von einer abgelehnten Entscheidung zu einer Regel |

Übernommen werden drei Gedanken, nicht die Rust-Migration: das bestehende Urteil als
Orakel für das neue, der Fingerabdruck als Form einer Störung und die Naht, an der der
Mensch nur noch „richtig“ definiert. Nicht übernommen: Schattenverkehr auf Kundendaten
(gibt es bei uns nicht) und textlose Diff-Sätze (unsere Repos sind privat; Regel 6
verlangt den Grund im Klartext).

## 1. Ziel

1. **Schattenmodus:** Der Dark-Lauf prüft sein Urteil am Menschen, bevor er selbst
   merged. Parität wird gemessen, nicht angenommen.
2. **Differenz-Fingerabdrücke:** Wiederkehrende Störungen werden erkannt, gebündelt und
   bekannten Fehlern zugeordnet, statt jeden Lauf neu reparieren zu lassen.
3. **Innere Prüfung:** Der Connector misst, was heute nur behauptet wird: Der
   Prüfbefehl eines Kriteriums ist am Kandidaten grün, bei Bugs am Basisstand rot.
4. **Lernsatz:** Eine Korrektur am Schatten-PR wird zu einem nachvollziehbaren Satz mit
   beiden Entscheidungen und einem Regelvorschlag.

## 2. Scope (In / Out)

### In
- Betriebsart-Ergänzung `darkFactory.merge: "auto" | "shadow"` (Vorgabe `auto`, heutiges
  Verhalten): push und PR wie bisher, kein Merge, Urteil als `loop.verdict`.
- Nachtrag der menschlichen Entscheidung am PR, Paritätsbericht je Projekt, Freigabe
  von Auto-Merge nur nach `darkFactory.shadowProof`.
- Differenz-Fingerabdruck je Haltegrund, Registry als Journal, Halten statt Reparieren
  bei bekannter Störung, einmalige Meldung bei neuer Art.
- Prüfbefehl an Abnahmekriterien, ausgeführt vom Connector vor der Review.
- Lernsatz je Abweichung, „Regel vorschlagen“ im Loop-Panel.

### Out
- Schattenverkehr, Spiegelung von Kundenanfragen, textlose Diff-Sätze.
- pstack (P91 Spur B), Eval-Serie, Entire-Sandbox-Agents.
- Öffnung von `loops.start` für Agenten- oder Bridge-Token; neue Automation-Akteure.
- Vergleichs-Orakel für Zielprojekte (alt gegen neu auf demselben Input): das ist
  Factory-Seite und liegt im Planentwurf 0058 von `securesight-factory`.
- Automatische Beförderung in `auto` ohne Mensch: Die Freigabe bleibt eine Config-
  Entscheidung, der Bericht liefert den Beleg.

## 3. Design-Details

### 3.1 Schattenmodus
`darkFactory.merge` wird wie jeder Limit-Wert bei jeder Entscheidung frisch gelesen. In
`shadow` durchläuft der Lauf `verify`, `review` und `ci` unverändert; Gate `merge` wird
nicht freigegeben, es gibt weder `gh pr merge` noch Auto-Merge. Der Lauf endet mit dem
neuen Ergebnis `shadowed` (`LoopDarkOutcome.result`), einem `loop.verdict` (K5) und
einem Journal-Eintrag: `{decision: "merge", criteria, head, pr}` oder
`{decision: "block", gate, reason, fingerprint}`. „Weiter“ und „Übergeben“ gelten wie bei
`blocked`. Push und PR bleiben Außenwirkung: Start weiter nur durch Menschen mit
Bestätigung; `riskyModes`, Policy-Tabelle und `automation`-Akteur bleiben unverändert.

### 3.2 Parität statt Annahme
Nach dem Ende beobachtet der Hub den PR (Frist `shadowWatchDays`, Vorgabe 7) und trägt
die menschliche Entscheidung als `loop.shadow` nach: unverändert gemergt · nachgezogen
gemergt (Commits nach dem Urteil) · geschlossen · Änderung angefordert · revertet
(Revert-Commit auf `main` mit PR-Nummer). Daraus `agreement: yes | no | unknown`; `yes`
nur bei unverändertem Merge oder unveränderter Schließung, `unknown` zählt nie als
Übereinstimmung. Der Bericht je Projekt nennt Anzahl Vergleiche, Übereinstimmung und
Abweichungsarten mit Zählern (Route unter `loops`, Karte „Schatten“ im `LoopPanel`).

**Freigabe:** `admit` lehnt einen Lauf mit Merge ab, solange `darkFactory.shadowProof`
nicht erfüllt ist (`minRuns`, `minAgreement`; Vorgabe 3 und 1,0), und nennt den Stand im
Grund. `minRuns: 0` schaltet die Prüfung ab und erhält das heutige Verhalten. Damit wird
aus „Review-Rolle als Pflicht-Gate“ (P91 Premortem 2) eine gemessene Größe, bevor der
erste Merge ohne Menschen fällt.

### 3.3 Differenz-Fingerabdruck
`fingerprint = Gate + normalisierter Grund`: Kleinschreibung, SHAs, Zahlen, Dauern, Pfade
und PR-Nummern entfernt, der Rest gehasht. Registry `<dataDir>/dark/fingerprints.jsonl`
(K7: Journal, beim Start eingelesen) mit `{fingerprint, gate, sample, first, last, runs,
state: new | known, bug?}`. Vor jedem Reparaturversuch fragt der Connector den Hub
(`LoopDarkVerdict.known`): **bekannt** — Bug-Nummer eingetragen oder
`knownAfter`-mal gesehen (Vorgabe 3 in 7 Tagen) — heißt kein Reparaturversuch und kein
CI-Neuanstoß; der Lauf hält mit „bekannte Störung: BUG-NNNN · 7 Läufe“. **Neue Art**
heißt genau ein `loop.notify` der Stufe 2, danach Reparatur wie heute. Zuordnen per
`hubctl`-Unterbefehl (`loops fingerprint assign`), automatisch nur, wenn der Grund eine
Bug-Nummer nennt.

### 3.4 Innere Prüfung
Kriterien dürfen einen Prüfbefehl tragen: `acceptance: [{id, text, test}]`, geplant vom
Agenten oder aus einem Schrittvertrag; er wird mit den Kriterien eingefroren. Nach
`verify` und vor der Review führt der Connector jeden Befehl aus (Worker
`ralph-dark-oracle`, `oracleTimeoutMs`, Vorgabe 10 min):
- **Am Kandidaten muss er grün sein.** Rot ist Gate `verify` rot mit der Ausgabe als
  Datei — Nacharbeit ohne Review- und CI-Runde.
- **Bei Bug-Zielen muss er am Basisstand rot sein** (`git worktree` auf `baseSha`,
  verlinkte Abhängigkeiten, T96.6 entscheidet, ob das trägt). Grün dort heißt „Testanker
  fehlt: Der Test scheitert nicht ohne den Fix“ — kein Merge.
Das Ergebnis geht als Datenblock in die Review. Der Befehl stammt vom Agenten
(Injektionsgrenze PRD §8.5): gleiche Sperre wie der Agent (`agentGuard`, `gh` gesperrt),
Zeitlimit, und der Merge-Vermerk (`checkMarker`) gilt auch für diesen Worker.

### 3.5 Lernsatz
Jede Abweichung aus 3.2 und jede Nacharbeit an einem Schatten-PR schreibt
`{fingerprint, entscheidung_factory, entscheidung_mensch, grund, zeit}` ins Journal;
`grund` kommt aus PR-Kommentar, Folge-Commit oder Übergabetext. „Regel vorschlagen“ im
`LoopPanel` liefert einen vorbefüllten Entwurf für eine Bug-Akte oder eine Skill-Regel;
übernehmen entscheidet der Mensch per PR. `skills:curate` bekommt die Lernsätze als
zusätzliche Quelle (ohne LLM, wie heute).

### 3.6 Contract und ADR
`LoopDarkOutcome.result` um `shadowed`; `LoopDarkVerdict.known?`;
`LoopDarkLimits` um `merge`, `shadowProof`, `shadowWatchDays`, `knownAfter`,
`oracleTimeoutMs`; `LoopDarkCriterion.test?`. Alles additiv, mit ADR-0134 als Nachtrag
zu ADR-0129/0133. Policy-Tabelle (`policy.test.ts`) bleibt unverändert und belegt das.

## 4. Aufgaben

- [ ] **T96.1 ADR-0134** Schattenmodus, Ergebnis `shadowed`, `merge`, `shadowProof`,
  `known`, Prüfbefehl an Kriterien; Nachträge zu ADR-0129/0133 und
  `docs/loops.md`, `docs/configuration.md`. → AC-P96-1
- [ ] **T96.2 Schattenmodus im Connector** Gate `merge` ohne Freigabe und Befehl,
  `loop.verdict`, Journal-Eintrag, K7: Neustart in Phase `merge` ergibt keinen Merge.
  Test: `ralph-hub.shadow.test.ts`; Regression `merge: "auto"` in
  `ralph-hub.dark-merge.test.ts`. → Regression AC-P91-2, Beleg AC-P96-1
- [ ] **T96.3 Menschliche Entscheidung nachtragen** PR-Beobachtung mit Frist,
  Revert-Erkennung auf `main`, `loop.shadow` mit `agreement`.
  Test: `modules/dark-factory/shadow.test.ts` mit `gh`-Attrappe, Neustart während der
  Frist. → AC-P96-2, K7
- [ ] **T96.4 Paritätsbericht und Freigabe** Route unter `loops`, Karte „Schatten“ im
  `LoopPanel` (Handy und Desktop), `admit`-Sperre nach `shadowProof` mit Stand im Grund.
  Test: Routen-Test, `loop-view.test.ts`, E2E `ralph-hub.spec.ts` „Schattenlauf → Mensch
  merged → Parität 1 von 1“. → AC-P96-2, AC-P96-3
- [ ] **T96.5 Differenz-Fingerabdrücke** Normalisierung (reine Funktion), Registry als
  Journal, `known` an den Connector, Halten statt Reparieren, einmalige Meldung,
  `hubctl loops fingerprint assign`. Test: `fingerprint.test.ts` (Gleiches erkennt sich,
  Zahlen und SHAs zählen nicht, verschiedene Fehler am selben Gate bleiben verschieden),
  `ralph-hub.dark-autonomy.test.ts` „bekannte Störung kostet keinen Reparaturversuch“.
  → AC-P96-4, K9
- [ ] **T96.6 Spike Prüfbefehl am Basisstand** (Zeitkasten ein Tag) `git worktree` auf
  `baseSha` mit verlinkten Abhängigkeiten in `AncientVoid-dark` messen. Abbruchkriterium:
  länger als eine CI-Runde oder nicht brauchbar — dann nur Kandidatenprüfung. Beleg:
  Messung in dieser Akte. → AC-P96-5
- [ ] **T96.7 Innere Prüfung** `test` an Kriterien, Ausführung am Kandidaten und (nach
  T96.6) am Basisstand, Ausgabe als Datei, Datenblock für die Review, Sperre wie beim
  Agenten. Test: `ralph-hub.shadow.test.ts` „rot am Kandidaten hält ohne Review“,
  „grün am Basisstand: Testanker fehlt“, „Prüfbefehl ruft `gh pr merge` → Lauf bricht
  laut ab“. → AC-P96-5
- [ ] **T96.8 Lernsatz** Journal-Eintrag je Abweichung und Nacharbeit, „Regel
  vorschlagen“ im `LoopPanel`, Quelle für `skills:curate`. Test: `handover.test.ts`,
  Skill-Kurations-Test, E2E-Klick. → AC-P96-6
- [ ] **T96.9 Erste Schattenläufe** mindestens drei Läufe am Projekt `AncientVoid-dark`
  in `shadow` auf Bug-Ziele (z. B. BUG-0302, BUG-0310); Bericht mit Parität und
  Abweichungsarten hier ablegen; erst danach Entscheidung über `merge: "auto"`.
  → AC-P96-3 — braucht Go und echte Läufe

Reihenfolge: T96.1 → T96.2 → T96.3 → T96.4 → T96.9 (Spur A). T96.5 ist unabhängig
(Spur B). T96.6 → T96.7 (Spur C). T96.8 nach T96.3 (Spur D).

## 5. Acceptance Criteria

- **AC-P96-1 (Schatten ohne Merge):** Ein Lauf mit `merge: "shadow"` schiebt, öffnet
  den PR, besteht alle Gates und merged nie; das Urteil steht als `loop.verdict` und im
  Journal. Mit `merge: "auto"` verhält sich alles genau wie heute.
- **AC-P96-2 (Parität ist gemessen):** Nach der menschlichen Entscheidung am PR trägt
  der Hub `agreement` nach, Reverts eingeschlossen; der Bericht nennt je Projekt
  Anzahl, Übereinstimmung und Abweichungsarten.
- **AC-P96-3 (Freigabe am Beleg):** Ohne erfülltes `shadowProof` lehnt `admit` einen
  Lauf mit Merge ab und nennt den Stand; drei Schattenläufe liegen mit Bericht vor.
- **AC-P96-4 (Bekannt kostet nichts):** Eine bekannte Störung kostet weder
  Reparaturversuch noch CI-Neuanstoß; der Lauf hält mit Bug-Nummer und Zähler. Eine
  neue Störungsart wird genau einmal gemeldet. Gleicher Grund mit anderen SHAs, Zahlen
  oder Pfaden ergibt denselben Fingerabdruck.
- **AC-P96-5 (Innere Prüfung):** Ein Kandidat mit rotem Prüfbefehl hält am Gate `verify`
  mit der Ausgabe, ohne Review- und CI-Runde. Bei Bug-Zielen ohne roten Basisstand
  gibt es keinen Merge. Der Prüfbefehl läuft mit gesperrtem `gh`.
- **AC-P96-6 (Korrektur wird Regel):** Jede Abweichung und jede Nacharbeit an einem
  Schatten-PR ergibt einen Lernsatz mit beiden Entscheidungen und Grund; „Regel
  vorschlagen“ liefert einen vorbefüllten Entwurf.

## 6. Premortem

**Ende P96, gescheitert. Warum?**

1. **Schein-Parität:** Im Schatten klickt der Mensch den PR schnell ab; fast alles
   stimmt überein, und `auto` wird auf schwachem Beleg frei. Mitigation: Nachgezogene
   Commits, Reverts und `unknown` zählen nicht als Übereinstimmung; T96.9 verlangt
   drei Läufe mit Bericht; die Freigabe bleibt eine benannte Config-Entscheidung.
2. **Fingerabdruck zu grob:** Ein echter Fehler gilt als „bekannt“ und wird übergangen.
   Mitigation: `known` nur mit Bug-Nummer oder wiederholtem Auftreten am selben Gate;
   das Halten bleibt mit Grund im Lauf sichtbar; Gegenprobe im Test; Not-Aus und
   Tageslimit unberührt.
3. **Prüfbefehl als Hintertür:** Der Agent schreibt den Befehl selbst und liefert einen,
   der zum Fix passt. Mitigation: Sperre wie beim Agenten, Zeitlimit, Merge-Vermerk,
   Befehl steht im Review-Datenblock; die Review prüft, ob er das Kriterium misst;
   Basisstand-rot bei Bugs.
4. **Zustand ohne Wiederkehr (K7):** Registry, Urteile und Nachträge sind neue Quellen
   und gehen beim Neustart verloren. Mitigation: alles Journal-Dateien unter
   `<dataDir>/dark/`, Einlesen beim Start, Tests mit Hub-Neustart wie in
   `dark-recovery.test.ts`.
5. **Policy-Aufweichung:** `shadow` wird als zweiter Akteur oder per Automation
   gestartet, weil es „nur ein Vorschlag“ ist. Mitigation: Push und PR gelten als
   Außenwirkung; Policy-Tabellentest bleibt unverändert; jede Erweiterung braucht ein
   ADR (wie P91 Premortem 6).

## 7. Definition of Done

- AC-P96-1…6 je durch benannten Test belegt; T96.9 mit Bericht aus echten Läufen.
- `lint`, `typecheck`, `check:arch`, `check:context`, `check:epics` grün; `npm run gate`
  lokal grün und GitHub-Actions-Lauf (`verify`, `nightly`) auf dem Abschluss-PR grün;
  jede neue Ansicht und jeder Ablauf mit Spec in `e2e/specs/`.
- Geräteabnahme nach [P000](EPIC-000-testsuite-fuer-menschen.md) verschoben (Eintrag
  dort); Tracker-Issue angelegt und gesichtet (`docs/issues.md`).
- Retro angehängt.
