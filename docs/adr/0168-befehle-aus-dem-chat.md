# ADR-0168 — Befehle aus dem Chat: `!` führt aus, was ein Mensch getippt hat

Status: angenommen 26.12.2026 (auf ausdrücklichen Nutzerauftrag zum Abschluss von EPIC-P126; vorgeschlagen EPIC-P126 T126.1, 26.12.2026) ·
Bezug: [EPIC-P126](../../epics/EPIC-P126-befehle-aus-dem-chat.md), [ADR-0027](0027-text-commands.md)
(Aufträge in Worten: Katalog, Pläne als Daten), [ADR-0087](0087-pwa-terminal-ssh.md) (PWA-Terminal
mit Allowlist), [ADR-0119](0119-team-koordination-und-agentengrenze.md) (Grenze zwischen Mensch und
Agent), [EPIC-P7](../../epics/EPIC-P7-harness-tool-parity.md) T7.6 (registrierte Aktionen), PRD §8.3
und §8.5.

## Kontext

Der Nutzer sagte am 26.12.2026: „Würde ich auch gern aus dem Chat heraus vorgeschlagene commands
ausführen lassen können! So wie z. B. in Claude mit ! davor.“ Heute führt die PWA vom Gerät aus
drei Arten von Befehlen aus, keine ist ein getippter:

- **Registrierte Aktionen** (T7.6): `package.json`-Scripts, Make-Ziele, Git, pytest — fester `argv`
  ohne Shell; jeder Parameter wird gegen ein Muster geprüft (`actionArgv`).
- **Text-Befehle** (ADR-0027): ein Katalog mit 16 Absichten; die Ausführung läuft über die echten
  Routen mit dem Token des Aufrufers. Freie Shell gehört dort ausdrücklich nicht hin.
- **Terminal** (ADR-0087): eine offene Shell auf erlaubten Zielen, interaktiv.

Ein Befehl, den der Agent in einer Antwort vorschlägt (`npm test`, `git diff`), muss bislang von
Hand abgetippt oder in ein Terminal kopiert werden.

PRD §8.3 verspricht: „Der Hub führt nie freie Shell vom Handy aus — nur registrierte
Adapter-Operationen mit Argument-Schema.“ PRD §8.5: Agenten-Output ist für die PWA Daten, nie
Instruktion. Beide Sätze sind tragend — dieses ADR hält den zweiten unverändert und präzisiert den
ersten.

## Entscheidung

1. **Das Präfix ist eine Erklärung der Person.** Beginnt eine Nachricht im Chat-Feld mit `!` und
   einem Leerzeichen (oder ist sie nur `!`), ist der Rest ein Befehl, den die Person im
   Arbeitsordner der Session ausführen will. Alles andere ist ein Prompt — auch `!wichtig`.
2. **Ein eigener Einstieg, kein zweites Programm.** `ActionRunner.startShell` startet
   `sh -lc <Befehl>` im `workdir` der Session — dieselbe Prozessgruppe, dasselbe Zeitlimit,
   dieselbe Ausgabegrenze, derselbe „Stoppen“-Weg und dieselbe Liste der Läufe wie bei
   registrierten Aktionen. Er umgeht `actionArgv` bewusst und nur dort: Die Musterprüfung gilt
   Parametern registrierter Aktionen, ein getippter Befehl ist absichtlich frei.
3. **Eigene Route, eigene Policy.** `POST /api/sessions/:id/shell` mit `{ command }` (1 bis 2000
   Zeichen) ist die Operation `shell.run`: nur ein Mensch. Flotte, Agent, Brücke, Begleiter,
   Display und Reporter bekommen `403` — die Route startet nichts.
4. **Grenzen.** Zeitlimit 10 Minuten, dann Ende mit „abgebrochen“; Ausgabe am Lauf bis 64 KiB
   (Schwanz), im Ereignis bis 4 KB (K5); stdin ist zu. Ein Programm, das auf Eingabe wartet, endet
   mit dem Zeitlimit oder per „Stoppen“. Ein Befehl je Session zur Zeit.
5. **Der Befehl ist Daten.** Er wird nicht gedeutet, nicht ergänzt und nicht gegen eine Liste
   geprüft — eine Liste gäbe Sicherheit vor, die es nicht gibt. Die Grenze ist die Person, die
   sendet. Das Ereignispaar `shell.run`/`shell.result` trägt ihn wörtlich, mit der ausführenden
   Person (wer-wann-was, PRD §8.4).
6. **Vorschläge werden nie von selbst ausgeführt.** Ein Code-Block in einer Antwort hat
   „Übernehmen“: Der Tipp legt `! <Inhalt>` ins Chat-Feld und führt nichts aus. Erst das Senden
   der Person ist der Auftrag (PRD §8.5).
7. **PRD §8.3, präzisiert:** Der Hub führt freie Shell vom Gerät aus in genau einem Fall — von
   einem Menschen getippt und gesendet, über die Route aus Punkt 3. Alles andere bleibt bei
   registrierten Operationen mit Argument-Schema.

## Begründung der Grenze

Ein Device-Token kann heute schon gleich viel: eine Session lenken (und damit den Agenten, der
Befehle ausführt), die Skripte des Projekts als registrierte Aktion starten, das erlaubte Terminal
öffnen. Der Weg aus diesem ADR fügt keinen neuen Rechteinhaber hinzu. Er kürzt einen Umweg — und
macht dabei sichtbar, wer einen Befehl gegeben hat: als Ereignis im Strom der Session, getrennt von
den Werkzeugaufrufen des Agenten.

Was bewusst nicht gebaut wird: eine schwarze Liste gefährlicher Befehle (sie gäbe vor falscher
Sicherheit), ein automatisches Ausführen von Vorschlägen, eine Warteschlange, `sudo`.

## Konsequenzen

- Vertrag (`packages/contracts/src/code/code.ts`): `ShellCommandRequest`, `SHELL_COMMAND_MAX_CHARS`,
  `SHELL_TIMEOUT_MS`, `SHELL_ACTION_ID`; Policy `shell.run` in
  `packages/contracts/src/approvals/policy.ts`.
- Hub: Route in `features/code`, `ActionRunner.startShell`, Policy-Zuordnung, Routen-Inventar.
- PWA: Präfix im Sendeweg, Karte im Chat, „Übernehmen“ an Shell-Code-Blöcken, Spec in
  `e2e/specs/befehle-aus-dem-chat.spec.ts`.
- Die Ausgabe wird nicht von selbst in den Kontext des Agenten gegeben; wer das will, kopiert sie
  in den nächsten Prompt.
- **Fremde Rechner sind gesperrt.** Die Weiterschaltung zwischen gekoppelten Hubs meldet sich
  mit dem Kopplungs-Token an, und das darf `shell.run` nicht (Punkt 3). Der Heim-Hub lehnt den
  Befehl deshalb selbst mit einem Satz ab (409), statt ihn weiterzureichen. Wer dort einen Befehl
  braucht, öffnet die App direkt auf dem Rechner der Session.
- **Offene Entscheidung (Mensch):** Sollen gekoppelte Rechner `!` annehmen? Dann darf jedes
  Kopplungs-Token dort beliebige Befehle ausführen. Gefragt am 26.12.2026, noch ohne Antwort.
- Die Annahme dieses ADR liegt beim Menschen; bis dahin ist der Code umgesetzt, das ADR steht auf
  „vorgeschlagen“.
