# ADR-0153 — Sitzungsregeln und Fortschrittsdatei stellt der Hub zu

Status: angenommen (Nutzerauftrag 16.12.2026) · Bezug: EPIC-P114 T114.3/T114.4, ADR-0131 (Verdichtung), K5, K7, AGENTS.md Regeln 1 und 6.

## Kontext

- Regeln zu Belegen und offenen Punkten standen bisher in den Anweisungsdateien
  einzelner Projekte und einzelner CLIs. Jede CLI liest andere Dateien, und
  Projekte ohne solche Dateien hatten nichts.
- Verdichtet ein Anbieter den Kontext, kann der Text vom Anfang verschwinden.
- Ob und wo ein Projekt seinen Arbeitsstand in einer Datei führt, ist Sache des
  Projekts. Eine feste `PROGRESS.md` im Repo führte bei parallelen Worktrees zu
  Konflikten.

## Entscheidung

### Wortlaut, Fassung 1

> - Melde etwas nur als erledigt, wenn du es geprüft hast, und nenne den Beleg.
> - Sag offen, was ungeprüft, fehlgeschlagen oder ausgelassen ist.
> - Kennzeichne Vermutungen. Erfinde keine Ergebnisse, Zahlen oder Quellen.
> - Widersprechen sich Erinnerung und Code, gilt der Code.
> - Wiederholt sich ein Ablauf, schlag einen Skill vor. Leg ihn nicht ungefragt an.

Quelle im Code: `packages/contracts/src/sessions/session-rules.ts`. Wer den Text
ändert, erhöht `SESSION_RULES_VERSION`; laufende Sessions bekommen die neue
Fassung mit der nächsten Nachricht.

### Zustellung

- Der Hub hängt den Text an die Nachricht an, die der Adapter bekommt. Das gilt
  für Start, Fortsetzen, laufende Nachricht, freigegebene Nachricht und Reparatur.
  Adapter wissen davon nichts. Das Nutzerereignis enthält weiter nur, was der
  Mensch geschrieben hat.
- Zugestellt wird einmal je Kontext: beim Start, nach einer erfolgreichen
  Verdichtung, nach einem Neubeginn ohne native Fortsetzung und wenn sich Fassung
  oder Einstellung geändert haben.
- Als zugestellt gilt der Text erst, wenn der Adapter die Nachricht angenommen
  hat. Dann schreibt der Hub `session.rules_delivered` mit
  `{ version, rules, progressFile, reason }` ins Journal, ohne den Text (K5). Nach
  einem Hub-Neustart stellt er den Stand daraus wieder her (K7).
- Slash-Befehle, leere Nachrichten und Loop-Adapter bleiben unverändert.

### Vereinbarung „Verdichtung beendet“

Ein Adapter meldet sie als `system`-Ereignis, dessen `payload.kind` auf
`compaction_end` endet. Ein Fehlschlag trägt `success: false`, `aborted: true`
oder `errorMessage`. Claude, Codex, ACP und Pi halten das schon ein.

### Schalter

- `sessionRules.enabled` in `hub.config.json`, Standard **aus**. Über den
  Standard entscheidet der Vergleich in T114.6.
- Die Fortschrittsdatei hängt nicht an diesem Schalter. Sie wird je Projekt über
  `PUT /api/settings/session-rules` gesetzt (Policy `settings.manage`); ohne
  Eintrag führt ein Projekt keine.
- Der Pfad ist relativ, bleibt im Projekt, führt nicht nach `.git` und enthält nur
  Buchstaben, Ziffern und `_ . @ + -`. Er steht im Auftrag an den Agenten, deshalb
  darf sich aus ihm kein Satz bauen lassen.
- Unlesbare gespeicherte Einträge gelten nicht und stehen in der Antwort unter
  `invalid` (Regel 6).

## Verworfen

- **Anweisungsdateien in jedes Projekt schreiben:** Der Hub ändert fremde Repos
  nicht ungefragt, und jede CLI braucht ein anderes Format.
- **Systemprompt je Adapter:** Nicht jede CLI hat einen, und jeder Adapter müsste
  die Regeln kennen.
- **Mit jeder Nachricht senden:** kostet in jedem Zug Tokens.

## Folgen

- Verdichtet eine CLI, ohne es zu melden, bemerkt der Hub das nicht und wiederholt
  die Regeln nicht.
- Der Text lenkt das Modell, er erzwingt nichts. Belege prüfen weiterhin Tests,
  Gates und Menschen.
- Wird ein Eintrag gelöscht statt ausgeschaltet und sind die Regeln aus, erfährt
  eine laufende Session nicht, dass die Datei nicht mehr geführt wird. Die
  Oberfläche schaltet deshalb aus, statt zu löschen.

## Nachtrag 28.12.2026: Fassung 2 (ADR-0174)

Der Wortlaut hat eine sechste Regel: „Hat die Arbeit mehrere Schritte, führe sie als Plan in deinem Aufgaben-Werkzeug und
halte den Status aktuell.“ Der Text zur Fortschrittsdatei nennt jetzt die Checkpoints, den Umgang mit anderen Sessions
und die Orte `sim/` und ADR. Nach Verdichtung oder Neubeginn hängt der Hub den offenen Plan an. Laufende Sessions
bekommen die neue Fassung mit der nächsten Nachricht. Die Schalter bleiben, wie sie sind.
