# EPIC-P98 — EARS-Störfall-Kriterien: Aus jedem Premortem-Risiko eine prüfbare Akzeptanzbedingung

**Status:** abgeschlossen am 31.12.2026 (T98.5 ausgewertet, Konvention bleibt ohne Lint) · **Phase:** P98 (Prozess-Epic, parallel zu allen Code-Phasen zulässig) · **Dauer:** 0,5–1 Agenten-Woche · **Tracker:** [#697](https://github.com/securesight-ai/AncientVoid/issues/697)
**Abhängigkeit:** keine Code-Phase. Epic-Gating für Produktverhalten bleibt unberührt: P(n) startet erst, wenn die Exit-Kriterien von P(n−1) grün sind. Vorlage und Begründung: Evaluationsnotiz „Beads + EARS" (Hivemind, 30.11.2026) — übernommen wird nur die Schreibkonvention, kein Werkzeug.

## 1. Ziel

Jedes Epic dieses Pakets trägt seit P0 einen **Premortem** (Abschnitt 6: Failure-Modi mit
„⇒ Mitigation") und **Acceptance Criteria** (Abschnitt 5). Heute sind beides getrennte
Listen: Die Milderung steht als Prosa im Premortem, die Akzeptanzprüfung misst etwas
anderes. Ein Risiko, dessen Milderung nie eine Akzeptanzbedingung wird, bleibt
ungetestet — und der Fehler zeigt sich erst im Betrieb (Klasse: *unerwünschtes Verhalten
im Störfall*, z. B. [BUG-0001](../../bugs/bug-0001-k7-recovery-race-under-load.md) —
Wiederherstellung unter Last, K7).

**Zielzustand in einem Satz:** Zu jedem Premortem-Risiko steht mindestens eine
Akzeptanzbedingung der Form **„Wenn ⟨Störfall⟩, dann muss ⟨System⟩ ⟨Reaktion⟩"**
(EARS-Muster *unwanted behaviour*, Mavin et al. 2009), und jede solche Bedingung nennt
die Spezifikation oder den Test, der sie beweist.

Das ist eine **Schreibkonvention, kein Werkzeug**: kein Formular-Parser, kein neues
Manifest, kein Gate-Zwang (AGENTS.md: schlankes Schema; Skill `epic-creation`:
„Kein epic.yaml, kein PM-Board"). Der Nutzen ist eine **Messhypothese** (§3.4), kein
versprochenes Ergebnis.

Messlatten: **K7** (Zustand aus JSONL rekonstruierbar), **K8** (20 parallele Sessions
ohne Verlust), **K9** (Sicherheit/Autorisierung) und **K10** (Offline mit Zeitstempel),
wo Störfälle sie berühren; every K-Referenz bleibt dort, wo sie schon steht.

## 2. Scope (In / Out)

**In:** Konventionsdoku `docs/stoerfall-kriterien.md` (Muster, Zuordnung Premortem-ID →
AC, Störfall-Kategorien-Checkliste als *Prompts*); Skill `epic-creation` verweist auf
die Doku und bekommt die ID-/Rückreferenz-Zeilen in der Vorlage (eine Quelle, kein
zweiter Textblock); Nachrüstung **offener** Epics (30 Dateien, Stand 30.11.2026) in
einem Review-freundlichen PR je Epic-Gruppe; eine Zeile in `AGENTS.md` bei
„Neue Phase"; Messlauf nach vier Wochen (T98.5).

**Out:** Umformulierung abgeschlossener Epics (kein Big-Bang, keine second-guessing
alter Häkchen); jede Änderung an `verify`/`k8`/`e2e`-Workflows, `check:epics` oder dem
Commit-Hook; ein Pflicht-Lint (Entscheidung erst nach T98.5, Standard: kein Lint);
jedes Tracker-/Graph-Werkzeug (Beads & Co. bewusst nicht übernommen — das
dateibasierte System hier bleibt lesbar und wird nicht ersetzt); Produktcode.

## 3. Design-Details

### 3.1 Ist-Befund (Messung 30.11.2026, `epics/EPIC-P*.md`)

| # | Befund | Beleg |
|---|---|---|
| 1 | 98 Epic-Dateien; **95** haben einen Premortem-Abschnitt, **92** einen AC-Abschnitt | `grep -lE "^## [0-9]+\. .*Premortem"` bzw. `.*Acceptance Criteria` |
| 2 | AC-Zeilen, die einen Störfall oder Auslöser nennen („Wenn/Falls/If/When"), über alle Epics: **34** — rund 0,35 je Epic, bei 3–5 Premortem-Punkten je Epic | `grep -ciE "AC-P[0-9.]+-[0-9]+.*(Wenn \|Falls \|If \|When )"` |
| 3 | Keine systematische Rückreferenz AC → Premortem-Punkt; Milderungen leben als „⇒ …"-Prosa in Abschnitt 6 | Sichtung P3, P91, P92 |
| 4 | Offene Epics (Statustext nicht abgeschlossen): **30** | `scripts/epic-status.mjs` Logik, Zählung per Statuszeile |

Abgrenzung: Viele ACs sind bereits präzise und messbar (z. B. AC-P92-5 „Pfad-Flucht →
404"). Die Lücke ist nicht „unklare ACs", sondern **fehlende Paarung** zwischen einem
genannten Risiko und seiner Prüfung.

### 3.2 Fünf Muster, ein Einsatz je Satz

| EARS-Muster | Form | Wann hier verwenden | Beispiel |
|---|---|---|---|
| Ubiquitous | „Das ⟨System⟩ muss ⟨Verhalten⟩" | Dauerhaftes Verhalten, keine Bedingung | Der Hub muss jede Karte mit Herkunfts-Hash ausliefern. |
| When (Ereignis) | „Wenn ⟨Ereignis⟩ eintritt, muss das ⟨System⟩ ⟨Reaktion⟩" | Reaktion auf ein bestimmtes Ereignis | Wenn ein Worktree entfernt wird, muss die Karte „Arbeitsordner entfernt" zeigen. |
| While (Zustand) | „Solange ⟨Zustand⟩, muss das ⟨System⟩ ⟨Verhalten⟩" | Verhalten während eines Zustands | Solange ein Nightly-Lauf läuft, müssen neue Sessions den Wartepfad nehmen. |
| **If–then (Störfall)** | „**Wenn ⟨Störfall⟩, dann muss ⟨System⟩ ⟨Reaktion⟩**" — EARS: *unwanted behaviour* | **Jeder Premortem-Punkt erzeugt mindestens einen solchen Satz** | Wenn der Adapter-Token während eines Zugs abläuft, dann muss der Hub den Zug mit `auth_expired` beenden und keine Teilereignisse als fertig markieren. |
| Where (Kontext) | „Sofern ⟨Kontext⟩, muss ⟨System⟩ ⟨Verhalten⟩" | Nur auf einer Plattform/Fläche | Sofern die Session auf einem Fremdhost läuft, muss der Download über die Fleet-Strecke gehen. |

Satzbau-Regeln: ein Satz = eine Bedingung = ein Beweis; ⟨System⟩ ist ein benanntes
Modul, ⟨Reaktion⟩ ist beobachtbar (Statuscode, Ereignis, sichtbarer Zustand, Logzeile);
kein „sollte", kein „nach Möglichkeit"; **fail-loud** (AGENTS.md Regel 6) statt stillem
Kürzen.

### 3.3 Paarung Premortem ↔ Akzeptanz

- Premortem-Punkte bekommen IDs: `PM98-1`, `PM98-2` … (Nummerierung je Epic, nicht
  global).
- Jede If–then-Bedingung trägt die Rückreferenz: `**AC-Pn-k:** Wenn …, dann muss … (← PMn-2). Beweis: e2e/specs/<name>.spec.ts`.
- Ein Premortem-Punkt **ohne** solche Bedingung ist entweder (a) kein Störfall, sondern
  eine Planungsunsicherheit — dann heißt das in der Zeile so — oder (b) eine Lücke, die
  im Review nachgetragen wird. Beides ist ehrlich; still bleiben ist nicht.
- Die Checkliste in §3.5 dient dem *Finden* von Störfällen vor dem Schreiben, nicht als
  abzuhakende Pflichtliste.

### 3.4 Messhypothese (vier Wochen nach Nachrüstung)

| Kennzahl | Heute (Basis 30.11.2026) | Erwartung | Quelle |
|---|---|---|---|
| If–then-Bedingungen je offenen Epic | 0,35 (alle Epics) | ≥ 1 je Premortem-Punkt | `grep` wie §3.1 |
| Geschlossene Bugs der Klasse „Störfall nicht spezifiziert" | nicht erhoben | rückläufig | Triage-Feld bei Bugs (`area` + neuer Hinweis im Bug-Text) |
| Wiedervorlagen im Review wegen unklarer AC | nicht erhoben | rückläufig | PR-Review-Notizen |

Die zwei letzten Zeilen sind heute **nicht messbar** — T98.1 führt die Erhebung ein,
T98.5 vergleicht. Bleibt die Kennzahl gleich, bleibt die Konvention trotzdem (keine
Kosten außer einer Zeile), das Lint-Thema ist dann erledigt.

**Auswertung 31.12.2026.** Vor Nacharbeit 192 Bedingungen in 32 Dateien (6,00 je Datei,
gegenüber 5,16 am 03.12.). Nach der Nacharbeit 200 für 174 Störfall-IDs vor der Archivierung.
Je Datei wurden nur eigene PM-IDs gezählt, Planungsunsicherheiten abgezogen und
Rückverweise geprüft (P120 verwendet Klammern). In keiner Datei unterschreitet die Zahl
der Bedingungen die Zahl der Störfälle. Für die beiden anderen Kennzahlen gab es null
explizite Markierungen und keine belastbare Ausgangsmessung. Die
[Messung](../../docs/stoerfall-kriterien.md) belegt keinen Rückgang der Fehler.
Die Konvention bleibt ohne Lint.

### 3.5 Störfall-Kategorien als Prompts

Netz · Prozess-Tod/Neustart · Speicher voll · Token/Quota abgelaufen · Zeit/Timer
(Sommerzeit, Rückstellung) · Parallelität/Race (K7, K8) · Gerät offline (K10) ·
Rechtegrenze (K9) · Fremdeingabe (Datei, Link, Eingabe) · Teilausfall (ein Adapter,
ein Host). Wer im Premortem eine Kategorie nicht benennt, muss sie nicht
hinzufügen — muss sie aber kurz geprüft haben.

## 4. Aufgaben

- [x] **T98.1 — Konventionsdoku.** `docs/stoerfall-kriterien.md` mit §3.2–§3.5 dieses
  Epics in repository-tauglicher Form, plus die Erhebanweisung für die drei
  Kennzahlen. Verlinkt von `AGENTS.md` (eine Zeile bei „Neue Phase") und vom Skill.
- [x] **T98.2 — Skill-Vorlage.** `.claude/skills/epic-creation/SKILL.md`: Premortem-ID,
  AC-Rückreferenz und Beweisnennung als Vorlagenzeilen; die Muster selbst stehen **nur**
  in der Doku (eine Quelle). Kein neuer Hard Rule, kein Gate.
- [x] **T98.3 — Nachrüstung offener Epics, Gruppe 1 (P91, P92).** Pro Premortem-Punkt
  eine If–then-Bedingung oder die ausdrückliche Einordnung „Planungsunsicherheit, kein
  Störfall". Bestehende ACs bleiben, neue bekommen die nächste freie k-Nummer.
  P92 war am 03.12.2026 bereits abgeschlossen → laut Scope/AC-P98-4 unberührt; nur P91 nachgerüstet.
- [x] **T98.4 — Nachrüstung übrige offener Epics.** Wie T98.3; ein PR je Epic-Gruppe,
  `d`-Commits, damit Review und Rollback klein bleiben.
  03.12.2026: alle 25 offenen Epics (inkl. P000, On-hold P30/P31) mit PM-IDs und If–then bzw. Planungsunsicherheit.
- [x] **T98.5 — Messlauf nach vier Wochen.** Kennzahlen erheben, Tabelle §3.4 ergänzen,
  Entscheidung festhalten: Konvention behalten · anpassen · Lint (dann eigener Epic).
- [x] **T98.6 — Tracker-Issue und Statuszeile.** Issue anlegen, Nummer in Zeile 3
  nachtragen (`docs/issues.md`).


## 5. Acceptance Criteria

- **AC-P98-1:** Wenn ein Premortem-Punkt in einem nachgerüsteten Epic keine
  If–then-Bedingung und keine Einordnung „Planungsunsicherheit" trägt, dann muss
  `scripts/epic-status.mjs --check` nicht anschlagen — aber die Review-Checkliste des
  Skills muss diesen Fall benennen. Beweis: Skill-Text, Sichtung im PR (← PM98-1).
- **AC-P98-2:** Wenn T98.3/T98.4 abgeschlossen sind, dann muss für jedes offene Epic
  die Zahl der If–then-Bedingungen ≥ der Zahl der als Störfall eingestuften
  Premortem-Punkte sein. Beweis: `grep`-Lauf laut §3.1, Ergebnis im Abschluss-PR (← PM98-1).
- **AC-P98-3:** Wenn die Muster in Doku und Skill-Vorlage auseinanderlaufen, dann muss
  es genau eine Quelle geben — der Skill verweist auf die Doku, zitiert sie nicht.
  Beweis: `grep -c "Wenn ⟨Störfall⟩" .claude/skills/epic-creation/SKILL.md` ergibt `0` (← PM98-3).
- **AC-P98-4:** Wenn dieses Epic fertig ist, dann darf kein abgeschlossenes Epic
  geändert worden sein. Beweis: `git diff --stat main~..main -- epics/` im Abschluss-PR
  listet nur offene Epics, README, Doku und Skill (← PM98-2).
- **AC-P98-5:** Wenn T98.5 läuft, dann müssen alle drei Kennzahlen der §3.4 mit
 Ist- und Vergleichswert in der Tabelle stehen — auch mit dem Ergebnis „unverändert".
  Beweis: Tabellenzeilen in `docs/stoerfall-kriterien.md` (← PM98-5).
- **AC-P98-6:** Wenn das Epic abgeschlossen ist, dann muss die Konvention aus
  `AGENTS.md` in einem Klick erreichbar sein (Zeile bei „Neue Phase" → Doku →
  Skill-Vorlage). Beweis: Link-Check im Gate (`check:context`/Lint), Sichtung (← PM98-6).
- **AC-P98-5b:** Wenn ein Form-Check („wenn“-Schreibweise) PRs blockieren würde, dann muss das Repo ohne Lint für diese Konvention bleiben, bis T98.5 ausdrücklich anders entscheidet (← PM98-4). Beweis: Scope Out in diesem Epic; kein neuer check:*-Hook.

### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

Bestehende AC-P98-1…6 tragen die Rückreferenzen; keine mechanische Duplizierung (← PM98-2).


## 6. Premortem

1. **PM98-1 „Papierform ohne Wirkung."** If–then-Sätze entstehen mechanisch, nennen aber
   keinen Beweis und werden nie getestet. ⇒ Beweisnennung ist Teil der Zeile
   (AC-P98-2); Review fragt nur eine Sache: *Welcher Test wird rot, wenn das nicht
   stimmt?*
2. **PM98-2 „Bürokratie-Backlash."** Agenten schreiben alle ACs um, Epics werden länger,
   Review langsamer. ⇒ Nur Premortem-Punkte erzeugen If–then-Sätze; bestehende ACs
   bleiben; abgeschlossene Epics unberührt (AC-P98-4); keine neue Pflichtliste.
3. **PM98-3 „Zweite Wahrheit."** Doku und Skill-Vorlage driften auseinander. ⇒ Muster nur in
   der Doku, Skill verweist (AC-P98-3).
4. **PM98-4 „Lint wird zum Gate-Rauschen."** Ein Form-Check blockiert PRs wegen Groß-/Klein-
   schreibung von „wenn". ⇒ Standard ist *kein* Lint; Entscheidung erst nach T98.5,
   dann warn-only und in eigenem Epic.
5. **PM98-5 „Falsche Vollständigkeit."** Der Premortem übersieht Störfälle; die ACs erben die
   Lücke und das Paket fühlt sich sicherer an, als es ist. ⇒ Kategorien-Prompts §3.5
   vor dem Schreiben; der Statustext nennt die Messung als Hypothese, nicht als
   Ergebnis; T98.5 darf auch „bringt nichts" sagen.
6. **PM98-6 „Tracker fehlt, Epic wirkt herrenlos."** Ohne `gh`-Authentifizierung auf dem
   Server entsteht das Issue nicht. ⇒ T98.6 ausdrücklich als Aufgabe; Statuszeile sagt
   „folgt", solange das wahr ist.


## 7. Definition of Done

`npm run gate` lokal grün (für dieses Epic einschlägig: `check:commits`, `check:epics`,
`check:context`, `lint` der geänderten Markdown-Dateien); GitHub-Actions (`verify`,
`k8`, `e2e`) auf dem Abschluss-PR grün — Rot allein wegen der Umgebung wird benannt,
nie als Pass gezählt ([`docs/testing-e2e.md`](../../docs/testing-e2e.md)). Keine neue
UI-Funktion, kein neuer Ablauf mit Gerätepfad ⇒ **keine** neue `e2e/specs/`-Spec
(Geltung: Skill `epic-creation`, Regel 5). Tracker-Issue angelegt und in der
Statuszeile geführt ([`docs/issues.md`](../../docs/issues.md)). Erreichbarkeit: die
Konvention ist über `AGENTS.md` → Doku → Skill-Vorlage auffindbar; die
Kennzahlentabelle steht in der Doku, nicht nur im Epic.
