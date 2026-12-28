---
id: P0035
title: Chats starten mit technischen Hinweisen an Menschen ohne Technikkenntnisse
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: [0177]
skills: []
superseded_by:
---

# P0035: Chats starten mit technischen Hinweisen an Menschen ohne Technikkenntnisse

**Vermutete Ursache:** `SessionRules.deliver` hängt jeder Session denselben Werkstatt-Block an
(Sitzungsregeln, Learning-Loop, Fortschrittsdatei, Plan-Meldung) — auch den Chat-Sitzungen.
Freie Ausnahme ist bisher nur `session.technical`.

## Attempts

- V1 2026-12-28
  - **Context:** AncientVoid main `518c2c6d4`, produktiver Hub auf 127.0.0.1:7373, Chat-Profil
    `adapter: freehand`, `project: /home/kaib/repos/ancientvoid-chat`, Modell auf Port 8080
  - **Change:** `composition/chat-face.ts` erkennt nach der Config, welche Sessions Gespräche sind;
    `session-rules.ts` liefert für sie statt des Werkstatt-Blocks die Alltags-Weisung aus
    `contracts/chat/face.ts` (bei jeder Frage, damit sie nach dem Verdichten gilt).
  - **Why:** Nutzerfund: Auf die Frage „was geht ab" antwortete die Chat-Sitzung mit Worktree-,
    Git- und Akten-Hinweisen. Der Chat ist für Menschen ohne Technikkenntnisse gedacht.
  - **Hypothesis:** Wenn der Werkstatt-Block die Ursache ist, verschwinden Git-, Akten- und
    Fehler-Nummer-Hinweise, sobald ein Chat ihn nicht mehr bekommt.
  - **Expected (before the test):** Am Prompt des Adapters erscheint kein Block mehr mit
    „Regeln für diese Session", „Learning-Loop", Fortschrittsdatei oder `hubctl plan`; stattdessen
    die Alltags-Weisung. Eine Arbeitssitzung im anderen Projekt behält alles.
  - **Result:** Test `apps/hub/test/features/sessions/chat-face.test.ts` 3/3 grün (am Prompt des
    Adapter-Doppels gemessen); `session-rules.test.ts` 11/11 unverändert grün. Live am laufenden
    Hub: Sitzung `805cc01d` (Tomaten, Frage aus dem Leben) — Prompt-Ende trägt die Alltags-Weisung,
    keine Regel- oder Plan-Meldung; Antwort ohne ein einziges Technik-Wort (geprüft gegen git,
    commit, branch, worktree, PROGRESS, sim/, BUG-, hubctl, Adapter). Sitzung `fb4c043b` (vage
    Frage): die Sitzungs-KI fragt nach, statt Arbeitsstand oder Git-Status zu berichten.
  - **Decision:** Übernommen. Der Hub entscheidet anhand der Config, nicht die Oberfläche — eine
    andere Session kann den Alltags-Block nicht erschleichen.
  - **Evidence:** `~/.freehand/sessions/20261228-213002-53343b/transcript.json` und
    `20261228-213143-df9cee/transcript.json` (Prompt und Antwort der beiden Sitzungen),
    Commit `518c2c6d4`.

- V2 2026-12-28 (Selbstreview der Übernahme)
  - **Context:** main `518c2c6d4`, Hub neu gestartet (ein Lauscher auf 7373, Gesundheit 200)
  - **Change:** Die Alltagsweisung diktiert keine Antwortlänge mehr — sie überlässt sie der
    gewählten Antwortlänge der Oberfläche; die Chat-Erkennung vergleicht aufgelöste Ordnerpfade.
  - **Why:** Eigener Fund beim Review: der Text stand nach der Längenwahl und widersprach ihr bei
    ausführlichen Antworten; der rohe Vergleich hätte denselben Ordner unter Verweis oder anderer
    Schreibweise als Arbeitssitzung gezählt.
  - **Hypothesis:** Wer ausführliche Antworten wählt, bekommt nach der Korrektur eine lange Antwort,
    ohne dass Technik-Wörter zurückkehren.
  - **Expected (before the test):** Eine frische Chat-Sitzung mit ausführlicher Antwortlänge antwortet
    deutlich länger als die kurze Tomaten-Antwort und bleibt frei von Technik-Wörtern.
  - **Result:** Sitzung `467f869e` (Basilikum, Stil ausfuehrlich): 4444 Zeichen, 16 Absätze,
    Zwischenüberschriften; gegen git, commit, branch, worktree, PROGRESS, sim/, BUG-, hubctl,
    Adapter, Datei und Pfad geprüft — keine Treffer. Prüflauf der Chat-Weisung erneut 3/3 grün,
    Übersetzerprüfung und ESLint grün.
  - **Decision:** Übernommen (main `0f06b95da`, Entscheidungsakte 0177). Die Längen-Regel in der
    Weisung war ein Fehler, keine Verfeinerung.
  - **Evidence:** `~/.freehand/sessions/20261228-215750-539b7a/transcript.json`

**Offen:** Der Stand ist lokal: main drei Schritte voraus, vier zurück. Nicht hochgeladen, weil jeder Push die ganze Prüfkette neu anwirft.

**Grenze:** freehand lädt eine projekt-eigene `AGENTS.md` nur in vertrauten Ordnern; jeder
Chat-Arbeitsbaum ist eine eigene Git-Wurzel und damit unvetraut. Der Versuch, die Alltags-Regel
zusätzlich ins Chat-Projekt zu legen, wirkte nicht (Probe: Projekttext im Prompt einer neuen
Sitzung nicht vorhanden) und ist zurückgenommen (`fcded73` im Chat-Projekt). Was trägt, ist die
Hub-Injektion.
