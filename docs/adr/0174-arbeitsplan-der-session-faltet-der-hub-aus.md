# 0174: Arbeitsplan der Session faltet der Hub aus den Meldungen des Agenten

- **Status:** vorgeschlagen (Nutzerauftrag 28.12.2026), angenommen mit dem Merge
- **Date:** 2026-12-28
- **Evidence:** [P0027](../../sim/P0027-plan-der-session-geht-verloren.md)
- **Ergänzt:** [ADR-0153](0153-sitzungsregeln-und-fortschrittsdatei.md) (Wortlaut Fassung 2), [ADR-0164](0164-meldeweg-arbeit-die-nur-der-agent-kennt.md) (zwei weitere Meldungen)

## Context

Den Plan eines Agenten kannte nur die PWA: Sie las ihn aus den Werkzeug-Ereignissen des laufenden Zugs. Gemessen
(P0027) zeigten 0 von 4 Lagen einen Plan: Zug beendet, neuer Zug, Plan über 4 KB (K5 lagert den Aufruf aus) und die
Aufgaben-Werkzeuge von Claude Code. Claude Code 2.1.330 bietet neueren Modellen diese Werkzeuge außerdem nur mit
`CLAUDE_CODE_ENABLE_TODO_TOOLS=1` an, und pi bringt kein Plan-Werkzeug mit.

## Decision

1. **Quelle ist allein, was der Agent meldet.** Der Hub schließt nichts aus Text, Prozessen oder Zeit. Ohne Meldung gibt
   es keinen Plan und keine Prozentzahl; 100 % heißt, dass jede zählbare Aufgabe erledigt ist.
2. **Eine Normalisierung, eine Faltung.** `plan-reading.ts` liest jede Form, `foldPlan` (`plan.ts`) faltet sie, beide in
   `@ancientvoid/contracts`. Hub und PWA nutzen denselben Code. Ein neues Werkzeug kommt dort dazu, nicht im Client.
   Unlesbares lässt den vorigen Stand stehen; die Meldung selbst bleibt im Verlauf sichtbar.
3. **Das Journal ist die Wahrheit (K7).** Ändert sich der Plan, schreibt der Hub `session.plan_updated` mit dem ganzen
   Stand in denselben Append wie die Quelle, vor K5. Ein Plan über 4 KB reist in Teilen und gilt erst mit dem letzten.
   `seq` macht Wiederholungen wirkungslos, bei einzelnen Aufgaben zusätzlich die Kennung des Aufrufs: Eine neu vergebene
   Nummer heißt neue Liste (Claude Code zählt nach `/clear` wieder ab 1). `snapshot.json` trägt die Projektion; Snapshot plus Rest ergibt das Replay.
   Journale von früher ergeben ihren Plan aus den Werkzeug-Aufrufen.
4. **Status** sind `pending`, `in_progress`, `completed` und `cancelled`. Gestrichenes zählt nicht: OpenCode, pi und omp
   melden es.
5. **Die Adapter sorgen für ein Werkzeug.** Claude startet mit dem Schalter (`planTools`), pi mit der Extension
   `todowrite` (`planTool`). Die Extension meldet sich erst nach dem Laden an und nur, wenn der Name frei ist: Zwei
   gleichnamige Werkzeuge beenden pi beim Start.
6. **Ersatzweg ohne Plan-Werkzeug:** `hubctl plan <session> "[x] …" "[/] …" "[ ] …"` mit dem Melde-Zugang der Session.
   `reporter` darf dafür zusätzlich `POST …/plan` und `…/checkpoint` seiner eigenen Session (Operation
   `sessions.activity`), weiterhin sonst nichts. Der Worker bekommt dazu die Adresse seines Hubs (`ANCIENTVOID_URL`).
   Meldet ein Adapter `planReport` (ACP: `planTool: false`), nennt der Hub dem Agenten den Befehl einmal je Kontext, auch bei
   ausgeschalteten Sitzungsregeln: Ohne den Hinweis erschiene dort nie ein Plan (FreeHand 0.1.4, gemessen).
7. **Ein Checkpoint (`session.checkpoint`) ist kein Statuswechsel.** Der Hub setzt ihn, wenn ein Plan fertig wird und vor
   einer Übergabe. Agent oder Mensch setzen ihn mit `hubctl checkpoint` und einem Satz dazu. Der Übergabetext nennt
   Laufendes und Offenes zuerst; das Ziel beginnt mit einem eigenen, leeren Plan.
8. **Vier Orte, vier Fragen.** Der Session-Plan sagt, was der Agent gerade tut. `PROGRESS.md` sagt, wo das Projekt steht,
   und wird nur an Checkpoints angefasst. Versuche gehören nach `sim/`, Entscheidungen in ein ADR, bestätigte Abläufe
   in einen Skill. Der Hub schreibt keinen dieser Orte selbst (ADR-0153), er sagt dem Agenten, wann und wohin.
9. **`PROGRESS.md` abschnittsweise.** `hubctl checkpoint --section` ersetzt unter einer Sperre genau einen Abschnitt. Einen
   vorhandenen ersetzt es nur mit der Kennung seines aktuellen Stands (`--replaces`), sonst zeigt es ihn und ändert nichts.

## Verworfen

- **Eigene Tabelle oder ein Task-System** (Beads, MCP-Server): eine zweite Wahrheit neben dem Journal.
- **Nur Änderungen journalisieren:** kleiner, aber ein Client mit dem Fenster der letzten 500 Ereignisse hätte keine Basis.
- **Der Hub pflegt `PROGRESS.md`:** Er ändert fremde Repos nicht ungefragt (ADR-0153).
- **`TaskList` von Claude Code lesen:** Die Textzeile ist mehrdeutig (Titel, Besitzer in Klammern).

## Consequences

- Der Plan steht nach Zugende, Neuladen, Verdichtung und Neustart da, auch für beendete Sessions.
- Je Planänderung ein Ereignis mehr im Journal, höchstens 4 KB je Teil.
- Ob ein Modell einen Plan führt, entscheidet das Modell. Der Hinweis darauf und der Ersatzweg stehen in den
  Sitzungsregeln; die sind ab Werk aus (ADR-0153).
- Übernimmt der Hub eine Claude-Session, deren Aufgaben vor dem eingelesenen Verlauf angelegt wurden, fehlen diese im Plan.
- Die Sperre gilt nur für Schreiber über `hubctl`. Wer die Datei direkt bearbeitet, ist nicht geschützt.
- Neu ansehen, wenn Claude Code seine Werkzeuge ohne Schalter anbietet oder ihre Ergebnistexte ändert.
