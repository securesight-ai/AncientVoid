# EPIC-P107 — Sprachsteuerung vom Kiosk: Befehle in Worten (DE/EN), Bestätigung am Gerät

**Status:** offen (Nutzerauftrag 07.12.2026; Planung, kein Umsetzungsstart) · **Issue:** [#863](https://github.com/securesight-ai/AncientVoid/issues/863) · **Phase:** P107 · **Dauer:** 3–5 Agenten-Wochen (grobe Schätzung; T107.9 nicht eingerechnet) · **Abhängigkeit:** P9 (Planer, ADR-0027) und P10 (STT, ADR-0028) sind abgeschlossen; P104 liefert den Player-Kontext für Medienbefehle. Startet nach P106 (Backend-Umzug) — dieselben Dateien (`features/commands`, Policy, Akteure).

Schwester-Epic: VoidWarden P16 „Footer-Menü und Sprachsteuerung am Web-Kiosk"
(GitHub `securesight-ai/VoidWarden`). Dieses Epic hier liefert die Hub-Seite: Akteur,
Plan-API für Geräte ohne Ansicht, Befehlsgrammatik, Bestätigungsvertrag, Ergebnisrückmeldung.

**Startcheck 07.12.2026:** offene PRs #859/#861/#862 (dieser Lauf: BUG-0362, BUG-0363,
Alt+N) berühren `commands` nicht; #852/#854/#855 (P106 T106.44/.71/.73) arbeiten im Backend —
T107.1 und T107.3 erst nach deren Landung. Keine parallele Session in `features/commands`.

## 1. Ziel

Vom Handy-Kiosk (VoidWarden) aus steuert eine Person AncientVoid mit der Stimme: Session
starten, antworten, anhalten, beenden, archivieren, anheften — in **Deutsch und Englisch**,
mit **festen, deterministischen Befehlen**. Die Stimme wird Text, der Text wird ein Plan
(P9), der Plan zeigt am Gerät, was passieren wird, und erst der Blick auf das Ziel löst die
Ausführung aus. Nichts an diesem Weg umgeht Policy, Freigabe oder Idempotenz.
PRD G2, K1 (Bestätigung < 5 s), K6 (Latenz ab Sprachende), K9 (Rechtegrenze), K10.

Leitsatz: **Die Stimme ist ein Eingabegerät wie die Tastatur — kein zweiter Steuerweg.**

## 2. Scope (In / Out)

**In:**
- Akteur und Rechte für den Kiosk (ADR): lesen, Pläne stellen, eine **Allowlist** von
  Hub-Befehlen nach Bestätigung ausführen.
- Plan-Kontext „Gerät ohne Ansicht": Ziele werden am Namen erkannt, Rückfragen tragen
  sprechbare Optionen.
- Lesebefehle mit Antwort (`sessions.summary`, `approvals.pending`) für Geräte, die keine
  eigene Übersicht haben.
- Befehlsgrammatik DE/EN als Daten: fester Phrasensatz je Befehl, Slots für Session-Name
  und Zahl; Regel-Matcher zuerst.
- Bestätigungsvertrag: Schreib-Pläne vom Gerät tragen ein einmaliges `confirmToken`; eine
  gesprochene Bestätigung gilt nur für denselben Plan und nur 10 s.
- Ergebnisrückmeldung an das Gerät: ok, fehlgeschlagen, Teil; „ausgeführt" erst nach
  echter Ausführungsbestätigung.
- Evaluationsbericht auf gehaltenen Daten; optionaler Modell-Spike nur hinter der Schwelle.

**Out:**
- Freigaben per Stimme entscheiden, Passkey, Token, Kopplung — `USER_ONLY_FLOWS` bleiben
  Tippen und Sicht (ADR-0027).
- `session.apply` (Ins Projekt übernehmen) und `action.run` am Kiosk — zu grob für eine
  Sprachzeile; bleibt PWA.
- Befehle mit `runner: "client"` (Seite öffnen, Feld füllen) vom Kiosk aus: sie brauchen
  ein Zielgerät mit Ansicht. Das Relais dafür entsteht in [P108](EPIC-P108-spracheingabe-vom-handy-am-pc.md);
  Folgeauftrag, nicht Teil dieses Epics.
- Cloud-Spracherkennung, immer laufendes Mikrofon, ein Modell als Pflicht.

## 3. Design-Details

### 3.1 Akteur

Heute entscheidet der Kiosk mit `display:<name>` nur `approvals.decide` (write ohne
`reasonRequired`). Für Befehle braucht er mehr — aber nicht alles: neuer Akteur
`companion:<name>` mit `read`, `commands.plan` und `commands.execute` **nur** für Befehle
der Allowlist: `session.create`, `session.prompt`, `session.stop`, `session.park`,
`session.archive`, `session.pin`, `session.rename`, `sessions.summary`,
`approvals.pending`. Medienbefehle (`player.*`, VoidWarden P17) kommen dazu, sobald P104
gelandet ist. Die Ausführung läuft wie heute per `inject` mit dem Token des Aufrufers — die
Policy entscheidet, nicht der Planer.

### 3.2 Plan ohne Ansicht

Der Planer ist an Seite, Host und Session der PWA gebunden (ADR-0027 Nr. 5). Ein Kiosk hat
keine Seite. Neu: Kontext `client: "kiosk"` — der Resolver nimmt Session-Namen aus der
Sessionliste des Nutzers, Host und Projekt aus der Auswahl im Gerät oder aus dem gesprochenen
Namen. Mehrdeutigkeit bleibt eine Rückfrage mit Optionen; die Optionen tragen ein `label`
für Blase und Stimme. Der Plan gilt für das Gerät, das ihn geplant hat (10 Minuten).

### 3.3 Grammatik

Die Regeln des P9-Planers erkennen 96,7 % seiner Evaluationsdaten richtig. Für gesprochene Befehle
reicht das nicht, weil ein falsch erkannter Auftrag eine Aktion auslöst. Deshalb ein fester
Phrasensatz je Befehl und Sprache (etwa 12–20 Formen), Slots für Name und Zahl, und ein
Test, der **Nicht-Aufträge** festschreibt: Fragen („stoppt die Session gleich?"), Verneinungen
(„nicht stoppen"), Zitate von Agent-Text. Die Phrasen liegen in `@ancientvoid/contracts`
neben dem Katalog — die PWA-Übersicht (Strg+K) zeigt sie als „Sag:".

### 3.4 Bestätigung

„Lesen sofort, Schreiben nach Blick auf das Ziel" (ADR-0027 Nr. 6) gilt auch hier. Der Hub
stellt einem Schreib-Plan ein `confirmToken` aus; `execute` ohne passendes Token ist 422.
Die Bestätigung am Gerät ist ein Tipp oder ein fixes Wort („ja"/„yes") innerhalb von 10 s
auf denselben Plan; jede andere Antwort verwirft ihn. Die Erkennung des Wortes ist
Gerätelogik (VoidWarden P16) — der Hub prüft nur das Token.

### 3.5 Modell (Laya, feingetuntes Qwen 0.8B)

[ADR-0029](../docs/adr/0029-laya-no-go.md) hat Laya am 24.09.2026 gemessen und abgelehnt:
41,4 % richtig auf gehaltenen Daten, 16 von 25 Nicht-Aufträgen wurden als Operation
gelesen. Neu prüfen ist nur unter den beiden dort genannten Bedingungen — ein auf eigene
Daten feingetuntes Modell ist eine davon. Der Spike (T107.9) ist optional, kommt nach dem
Regelbericht und tritt an, um AC-P10-4 zu erfüllen: ≥ 95 % auf gehaltenen Daten **und**
0 Ausführungen aus Nicht-Aufträgen, sonst bleibt das Modell draußen. Er braucht ein ADR,
das ADR-0029 fortschreibt.

## 4. Aufgaben

- [ ] **T107.1 — ADR Akteur `companion:<name>`.** Policy-Tabelle, Allowlist, Invarianten-Test; Freigaben bleiben ausgeschlossen. K9. `Deps=Mensch`: ADR-Akzeptanz.
- [ ] **T107.2 — Lesebefehle mit Antwort.** `sessions.summary` und `approvals.pending` als Hub-Runner im Katalog; Antwort als kurzer, sprechbarer Text. K1.
- [ ] **T107.3 — Plan-Kontext „kiosk".** Resolver ohne Seite, Rückfragen mit Labels, Bindung an das Gerät. K1, K7.
- [ ] **T107.4 — Befehlsgrammatik DE/EN.** Phrasensatz als Contract-Daten, Regel-Matcher, Fixtures; Nicht-Aufträge als Test. K1.
- [ ] **T107.5 — Bestätigungsvertrag.** `confirmToken` am Schreib-Plan, `execute` ohne Token 422, Verfall nach 10 s. K9.
- [ ] **T107.6 — Ergebnisrückmeldung.** Ergebnisereignis an das Gerät (ok, fehlgeschlagen, Teil) mit Kurztext; 409 bei veraltetem Plan. K1, K7.
- [ ] **T107.7 — E2E mit Fake-Kiosk.** Hub-Client mit Companion-Aktor gegen echten Hub: Plan, Bestätigung, Ausführung, Negativsatz. K1, K9.
- [ ] **T107.8 — Evaluationsbericht.** ≥ 200 Äußerungen je Sprache, gehaltener Satz; Messlauf nach Skill `messlauf`. K1, K6.
- [ ] **T107.9 — optional: Modell-Spike.** Laya feingetunt oder Qwen-0.8B-Feintuning als Rückfall-Klassifikator; nur nach T107.8, ADR statt stiller Ablösung von ADR-0029. K1, K6. `Deps=Mensch`: Auftrag.
- [ ] **T107.10 — Doku.** Befehlsübersicht (README, Strg+K „Sag:"), ADR-Verweise, Verweis auf VoidWarden P16.

## 5. Acceptance Criteria

- **AC-P107-1:** „Stoppe die Session Logo" (de) und „stop the logo session" (en) ergeben denselben Plan: `session.stop`, Ziel per Name, kein Modell unterwegs. Beweis: E2E T107.7, Contract-Fixtures.
- **AC-P107-2:** Wenn ein gesprochener Satz ein Schreibbefehl ist, dann muss der Hub ihn erst nach Bestätigung vom selben Gerät ausführen (← PM107-1). Beweis: Route-Test ohne `confirmToken` → 422, kein Schritt ausgeführt.
- **AC-P107-3:** Wenn der Satz ein Nicht-Auftrag ist (Frage, Verneinung, Zitat), dann darf der Hub keinen Plan mit Schreib-Schritt ausführen (← PM107-2). Beweis: E2E Negativsatz; Bericht T107.8 mit 0 Fällen.
- **AC-P107-4:** Wenn der Akteur des Kiosks einen Befehl außerhalb der Allowlist plant (Freigabe, Token, `session.apply`), dann muss der Hub den Plan ablehnen und das Gerät den Grund zeigen (← PM107-3). Beweis: Policy-Test, E2E.
- **AC-P107-5:** Wenn mehrere Sessions den gesprochenen Namen tragen, dann muss der Plan eine Rückfrage mit Auswahl sein und keine ID raten (← PM107-4). Beweis: Plan-Test.
- **AC-P107-6:** Wenn die Ausführung scheitert oder der Plan veraltet ist, dann muss das Gerät den Fehler als Klartext zeigen und kein „ausgeführt" behaupten (← PM107-5). Beweis: Route-Test, E2E.
- **AC-P107-7 (K6):** Ein gesprochener Kurzbefehl liegt als Plan p95 ≤ 1,5 s ab Transkript vor, ohne Modell; die Modellzeit ist im Bericht ausgewiesen. Beweis: Messlauf T107.8.
- **AC-P107-8:** Wenn T107.9 gefahren wird, dann muss das Modell die Schwelle aus AC-P10-4 erfüllen, sonst bleibt es draußen (← PM107-6). Beweis: Messlauf und ADR.

## 6. Premortem

1. **PM107-1 Stimme wird zur Hintertür.** Ein Kiosk mit Schreibrecht führt ohne Blick auf das Ziel aus. ⇒ Bestätigung am Gerät, `confirmToken`, Allowlist.
2. **PM107-2 Falsch verstandener Auftrag führt aus.** Wie bei Laya: Fragen werden Operationen. ⇒ Regeln zuerst, Nicht-Aufträge im Test, Modell nur hinter der Schwelle.
3. **PM107-3 Rechtegrenze rutscht.** Der neue Akteur bekommt mehr als die Allowlist. ⇒ Policy-Tabelle plus Invarianten-Test (K9).
4. **PM107-4 Falsche Session getroffen.** Zwei Sessions heißen gleich. ⇒ Rückfrage mit Auswahl, nie geratene ID.
5. **PM107-5 „Ausgeführt" trotz Fehler.** Schritt scheitert, Ansicht wechselt, Plan ist älter als 10 Minuten. ⇒ Ergebnisereignis, 409 bei Drift.
6. **PM107-6 Spike frisst die Zeit.** Planungsunsicherheit, kein Störfall: der Regelbericht entscheidet, ob ein Modell überhaupt nötig ist.

## 7. Definition of Done

AC-P107-1 bis -7 sind durch benannte Tests und einen Messlauf belegt; T107.9 ist entweder
nicht beauftragt oder mit eigener Entscheidung abgeschlossen. `lint`, `typecheck`, `check:*`
und die betroffenen Tests sind grün; E2E `e2e/specs/kiosk-sprachbefehle.spec.ts` läuft im PR.
Contracts first: Katalog, Grammatik und `confirmToken` liegen in `@ancientvoid/contracts`,
mit ADR. Jeder Befehl ist in Policy, API und Gerät tatsächlich erreichbar. Die Abnahme mit
echter Stimme am Handy liegt bei Menschen → [P000](EPIC-000-testsuite-fuer-menschen.md).
