# EPIC-P126 — Befehle aus dem Chat: `!` führt im Arbeitsordner der Session aus

**Status:** abgeschlossen 26.12.2026 (Code + automatisierte Tests grün; ADR-0168 auf ausdrücklichen Nutzerauftrag angenommen; Sichtprüfung am Handy nach P000 verschoben, T000.76) — Abschlussvermerk §7: das volle `npm run gate` ist auf `main` (`e9b809289`) vorbestehend rot (177 Typecheck-Fehler im P124-Zugangsfeature, 118 `check:arch`-Verstöße), unabhängig von diesem Epic; verifiziert wurden die gezielten Tests (37) und die E2E-Spec `befehle-aus-dem-chat.spec.ts` (4 passed), `lint`, `check:epics`, `check:i18n` grün · **Phase:** P126 · **Dauer:** geschätzt 2–3 Entwicklungstage (nicht gemessen) · **Tracker:** [#1791](https://github.com/securesight-ai/AncientVoid/issues/1791).
**Abhängigkeit:** Gebaut wird auf den registrierten Aktionen
([EPIC-P7](EPIC-P7-harness-tool-parity.md) T7.6: `ActionRunner`, Ausführung im Arbeitsordner der
Session) und den Text-Befehlen ([ADR-0027](../docs/adr/0027-text-commands.md)). Das Terminal
([ADR-0087](../docs/adr/0087-pwa-terminal-ssh.md)) bleibt der Weg für eine offene Shell;
dieses Epic ersetzt es nicht.

Startcheck für die Planung (26.12.2026): Basis `main e133f18f6`. Offene PRs gegen `main`:
#1785 (P123 T123.8, Meldeweg — berührt Composer und Chat nicht), #1787, #1789, #1790
(Bugfixes, alle ohne Überschneidung mit `features/code` und dem Composer). Laufende
Sessions: `bfb17829` (planet Obsidian-Integration, eigener Worktree), `d606521b` (diese).
P125 ist bis auf die Menschen-Abnahme (T125.8, ADR-0167) umgesetzt; P126 hängt technisch
nicht daran.

## 1. Ziel

Ich sitze am Handy. Der Agent hat `npm test` vorgeschlagen, oder ich weiß selbst, was
laufen muss. Ich tippe `! npm test` in das Chat-Feld und sende. Der Befehl läuft im
Arbeitsordner der Session, auf ihrem Rechner. Im Chat steht eine Karte mit dem Befehl, ob
er läuft, und dem Ende der Ausgabe. Steht der Befehl in einem Code-Block einer Antwort,
tippe ich dort „Übernehmen“: Er steht mit `!` im Feld, ich sehe ihn und sende.

## 2. Scope

| In | Out |
|---|---|
| `! ` am Anfang einer Nachricht führt den Rest als Shell-Befehl im Arbeitsordner der Session aus (`sh -lc`) | Ausgabe automatisch in den Kontext des Agenten geben (wer will, kopiert sie in den nächsten Prompt) |
| Karte im Chat: Befehl, Zustand, Ende der Ausgabe, „Stoppen“, Kopieren; ganze Ausgabe unter „Befehle“ | Mehrere Befehle auf einen Tipp; Warteschlange |
| „Übernehmen“ an Code-Blöcken mit Shell-Sprache in Antworten | Terminal-Ersatz (interaktive Shell, Programme, die Eingabe warten) |
| Fluchtweg: `!` ohne Leerzeichen dahinter ist ein Prompt | `sudo`, Root, Umgebungsvariablen setzen |
| Aufzeichnung im Session-Stream (wer, wann, was, Ende) | Befehle ohne Session (Projektordner, lose Shell) |

## 3. Design-Details

### Stand heute (`main e133f18f6`)

- **Registrierte Aktionen** (`apps/hub/src/features/code/infrastructure/actions.ts`,
  `code-session.routes.ts`): `package.json`-Scripts, Make-Ziele, Git, pytest — fester
  `argv` ohne Shell, gestartet über `POST /api/sessions/:id/actions/:action`, Ausführung im
  `workdir` der Session, Zeitlimit, Ausgabe bis 64 KiB am Lauf, Ende der Ausgabe als
  `tool_use`/`tool_result` im Strom (`kind: "action.run"`/`"action.result"`). Freier Text
  passt dort nicht hinein: `actionArgv` prüft jeden Parameter gegen ein Muster
  (`packages/contracts/src/code/code.ts`) — mit Absicht.
- **Policy:** `actions.run` — Mensch erlaubt, Flotte erlaubt, Agent/Brücke/Display
  abgelehnt (`packages/contracts/src/approvals/policy.ts`).
- **Composer:** `apps/pwa/src/features/session/application/useReply.ts` sendet jeden Text
  als `session.prompt`. Ein Präfix kennt nur der Slash-Layer für vom Adapter erklärte
  Befehle (`features/composer/application/slash.ts`, [ADR-0042](../docs/adr/0042-slash-commands-im-adapter-contract.md)).
- **PRD §8.3:** „Der Hub führt nie freie Shell vom Handy aus — nur registrierte
  Adapter-Operationen mit Argument-Schema.“ Das Terminal (ADR-0087) erlaubt bereits eine
  Shell auf erlaubten Zielen.

### Der Weg

1. **Präfix im Feld.** Beginnt der Text mit `!` und einem Leerzeichen (oder ist nur `!`),
   ist der Rest ein Befehl. Alles andere ist ein Prompt — auch `!wichtig`.
2. **Ein eigener Einstieg, kein zweites Programm.** `ActionRunner.startShell` startet
   `sh -lc <Befehl>` im `workdir` der Session — dieselbe Prozessgruppe, dasselbe
   Zeitlimit, dieselbe Ausgabegrenze, derselbe „Stoppen“-Weg und dieselbe Liste der Läufe
   wie die registrierten Aktionen. Er umgeht `actionArgv` bewusst und nur dort.
3. **Eigene Route und Policy.** `POST /api/sessions/:id/shell` mit
   `{ command }`; Operation `shell.run`: nur ein Mensch, alle anderen Konten abgelehnt.
4. **Karte im Chat.** Ereignispaar `tool_use` (`kind: "shell.run"`, Befehl, Ausführende)
   und `tool_result` (`kind: "shell.result"`, Ende der Ausgabe, höchstens 3000 Zeichen
   als JSON — K5). Die PWA zeigt genau diese beiden Arten offen im Chat.
5. **Vorschlag übernehmen.** Ein Code-Block mit Shell-Sprache (`bash`, `sh`, `zsh`,
   `shell`, `console`) in einer Antwort bekommt „Übernehmen“. Der Tipp legt
   `! <Inhalt>` ins Chat-Feld und führt nichts aus.

### Verbindliche Regeln für die Umsetzung

1. **Nur ein Mensch, nur was er getippt hat.** Agent, Brücke, Begleiter und Display
   bekommen `403`. Die PWA sendet den Befehl nur, wenn die Person sendet; kein Text aus
   dem Strom wird je von selbst ausgeführt (PRD §8.5).
2. **Der Befehl ist Daten.** Er wird nicht gedeutet, nicht ergänzt, nicht gefiltert — und
   nicht schwarze-Liste-geprüft: eine Liste gäbe Sicherheit vor, die es nicht gibt. Die
   Grenze ist die Person, die sendet.
3. **Grenzen.** Befehl höchstens 2000 Zeichen; Zeitlimit 10 Minuten, dann Ende mit
   „abgebrochen“; Ausgabe am Lauf bis 64 KiB (Schwanz), im Ereignis bis 4 KB (K5); stdin
   ist zu — ein Programm, das auf Eingabe wartet, endet mit dem Zeitlimit oder per
   „Stoppen“.
4. **Fail loud.** Startet der Befehl nicht, steht der Grund in der Karte — nie ein stilles
   Nichts.
5. **PRD §8.3 wird präzisiert, nicht fallengelassen** (ADR „Befehle aus dem Chat“, T126.1):
   Freie Shell vom Handy gibt es genau in einem Fall — von einem Menschen getippt und
   gesendet. Ein Device-Token kann heute schon gleich viel: eine Session lenken, eigene
   Skripte des Projekts als Aktion starten, das erlaubte Terminal öffnen. Der Weg fügt
   keinen neuen Rechteinhaber hinzu; er kürzt einen Umweg.
6. **Auf dem Rechner der Session, nie woanders.** Auf einem Fremdhost ist `!` gesperrt, bis
   ein Mensch die Frage in ADR-0168 entschieden hat; der Heim-Hub sagt es in einem Satz.

## 4. Aufgaben

Reihenfolge T126.1 → T126.2 → T126.3 → T126.4 → T126.5. Je Aufgabe ein eigener PR mit
Bezug auf #1791. Pfade beziehen sich auf den Planungsstand und sind vor dem Edit zu prüfen.

- [x] **T126.1 ADR und Vertrag** (K5, K9). ADR „Befehle aus dem Chat“: was an PRD §8.3
  sich ändert, warum das die Grenze aus ADR-0027 wahrt (kein zweites Programm, keine
  Pläne aus Text) und was weiter nur das Terminal kann. PRD §8.3 im Wortlaut nachziehen.
  Vertrag: Anfrage `{ command }` mit Grenzen, Policy-Operation `shell.run`, die beiden
  Ereignis-Arten in `packages/contracts/src/`.
  → AC-P126-2, AC-P126-6
- [x] **T126.2 Hub** (K5, K9). `ActionRunner.startShell` (eigener Einstieg, gemeinsamer
  Lauf), Route `POST /api/sessions/:id/shell` in `features/code`, Policy- Zuordnung in
  `composition/policy-operations.ts`, Routen-Inventar. Tests in
  `apps/hub/test/features/code/`: Ausführung im `workdir`, Ende im Strom (≤ 4 KB), Grenzen
  (Länge, Zeitlimit, stdin zu), `403` für Agent/Brücke/Display.
  → AC-P126-1, AC-P126-3, AC-P126-4, AC-P126-7
- [x] **T126.3 PWA: Präfix und Karte.** Erkennen im Sendeweg (`useReply.ts`), Fluchtweg,
  Karte im Chat mit Zustand, Ende der Ausgabe, „Stoppen“ und Kopieren; ganze Ausgabe unter
  „Befehle“. `e2e/specs/befehle-aus-dem-chat.spec.ts`.
  → AC-P126-1, AC-P126-5, AC-P126-8
- [x] **T126.4 PWA: Übernehmen.** Knopf an Shell-Code-Blöcken in Antworten; füllt das
  Feld mit `! …` und führt nichts aus. Spec in derselben Datei.
  → AC-P126-2
- [x] **T126.5 Doku.** Funktionsinventar, Guide, Runbook; Sichtprüfung am Handy nach P000.
  → AC-P126-9

## 5. Acceptance Criteria

- **AC-P126-1:** Wenn eine Person `! echo hallo` sendet, dann muss der Hub
  `sh -lc "echo hallo"` im Arbeitsordner der Session ausführen und der Chat muss eine
  Karte mit Befehl, „erfolgreich“ und `hallo` zeigen. Beweis: Routen-Test in
  `apps/hub/test/features/code/`, `e2e/specs/befehle-aus-dem-chat.spec.ts`.
- **AC-P126-2:** Wenn ein Befehl nur im Code-Block einer Antwort steht, dann darf der Hub
  nichts ausführen, bevor die Person sendet (← PM126-1). „Übernehmen“ legt ihn mit `!`
  ins Feld. Beweis: Spec (Karte ohne Lauf vor dem Senden).
- **AC-P126-3:** Wenn ein Token der Klasse Agent, Brücke, Begleiter oder Display die Route
  aufruft, dann muss der Hub `403` antworten und nichts starten (← PM126-2). Beweis:
  Routen-Test.
- **AC-P126-4:** Wenn der Befehl länger als 2000 Zeichen ist oder länger als 10 Minuten
  läuft, dann muss der Hub ihn ablehnen bzw. beenden und die Karte muss es sagen
  (← PM126-3). Beweis: Test an `ActionRunner.startShell`.
- **AC-P126-5:** Wenn die Person `!wichtig` oder `!` ohne weiteren Text sendet, dann muss
  die PWA es als Prompt behandeln bzw. nachfragen (← PM126-4). Beweis: Spec.
- **AC-P126-6:** Wenn die Ausgabe größer als 4 KB ist, dann muss das Ereignis im Strom
  unter 4 KB bleiben und die ganze Ausgabe am Lauf abrufbar sein (K5). Beweis: Test.
- **AC-P126-7:** Wenn die Session auf einem Fremdhost liegt, dann darf nichts laufen und der
  Heim-Hub muss das in einem Satz sagen (← PM126-5). Beweis: Test mit zwei Hubs in
  `apps/hub/test/features/fleet/`. Das Ausführen dort ist bis zur Entscheidung des Menschen
  (ADR-0168) zurückgestellt.
- **AC-P126-8:** Wenn der Befehl nicht startet (etwa weil der Arbeitsordner fehlt), dann
  muss die PWA den Grund zeigen (← PM126-6). Beweis: Spec.
- **AC-P126-9:** Wenn das Handy mit Autokorrektur ein `!` am Zeilenanfang verändert, dann
  muss der Fall als Sichtprüfung in P000 stehen (← PM126-7). Beweis: Eintrag in
  [P000](EPIC-000-testsuite-fuer-menschen.md).

## 6. Premortem

1. **PM126-1 Vorschlag wird Befehl.** Ein Agent schreibt „führ mal `rm -rf build` aus“,
   die Person tippt daneben. ⇒ „Übernehmen“ füllt nur das Feld; ausgeführt wird erst mit
   Senden. Die Karte zeigt den Befehl wörtlich.
2. **PM126-2 Falsches Konto.** Ein Agenten- oder Bridge-Token findet die Route. ⇒ Eigene
   Policy-Operation, alle Konten außer Mensch abgelehnt, Test gegen jede Klasse.
3. **PM126-3 Endlos.** `tail -f`, oder ein Programm wartet auf eine Eingabe. ⇒ Zeitlimit,
   stdin zu, „Stoppen“; Ausgabe am Lauf begrenzt, im Ereignis begrenzt.
4. **PM126-4 Verwechslung.** Jemand will „!“ als Text. ⇒ Nur `!` mit Leerzeichen (oder
   allein) ist ein Befehl.
5. **PM126-5 Anderer Rechner.** Die Session läuft auf einem Fremdhost; der Befehl lief
   auf dem Hub. ⇒ Weiterschaltung der Aktionen; fehlt sie, ein Satz statt eines stillen
   Ortswechsels.
6. **PM126-6 Still.** Der Start scheitert, die Karte bleibt leer. ⇒ Grund in der Karte
   (Fail loud).
7. **PM126-7 Planungsunsicherheit, kein Störfall:** Ob Autokorrektur und Tastaturen am
   Handy ein `!` am Zeilenanfang in Ruhe lassen, ist nur am Gerät zu sehen; T126.5 und
   P000.

## 7. Definition of Done

- [x] Gezielte Tests (37) und E2E-Spec `befehle-aus-dem-chat.spec.ts` (4 passed) grün; jeder neue Ablauf mit Spec in `e2e/specs/`. Das volle `npm run gate` ist auf `main` vorbestehend rot (177 Typecheck-Fehler P124-Zugang, 118 `check:arch`-Verstöße) — unabhängig von diesem Epic, als eigener Befund zu beheben.
- [x] ADR-0168 liegt vor und ist vollständig umgesetzt; Annahme durch den Menschen am 26.12.2026 (Nutzerauftrag).
- [x] Funktionsinventar (S100/S101) und Guide nennen Präfix, Karte und „Übernehmen“.
- [x] Die Sichtprüfung am Handy ist in P000 eingetragen (T000.76).
