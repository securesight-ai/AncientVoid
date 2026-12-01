# ADR-0141 — Ein Dark-Lauf zieht selbst und arbeitet in seinem eigenen Worktree

Status: angenommen (Nutzermeldung 01.12.2026, BUG-0334: „Wenn ein Loop startet, muss zuerst
alles sauber gezogen werden, vom System selbst ohne User, so dass der Loop sauber starten und
durchlaufen kann") · Bezug: ADR-0129, ADR-0133, EPIC-P91.

## Kontext

`prepare()` verlangte vor dem ersten Zug einen **sauberen Projekt-Checkout** und legte den
Lauf-Zweig dort an (`checkout -b`); am Ende wurde der ursprüngliche Zweig wiederhergestellt.
Drei Folgen:

- Jede untracked Datei, jede geänderte Datei, jeder fremde Zweig blockierte den Start am Gate
  `verify`. Im Checkout, von dem der Hub selbst läuft, dauerhaft — dort liegt ein verlinkter
  Git-Worktree (`av-p92-snapshots/`), den git als untracked meldet.
- Der Lauf wechselte im Checkout des Menschen den Zweig; die Doku riet deshalb zu einem
  eigenen Checkout — den die Person erst anlegen muss.
- Epic-Datei und State-Saat wurden aus dem Checkout gelesen, nicht von der Basis.

## Entscheidung

1. **Erst ziehen.** `prepare()` beginnt mit `git fetch origin <Basis>`; Auftrag und Epic-Datei
   kommen von `origin/<Basis>` — der Lauf hängt nicht davon ab, wo der lokale Zweig steht.
2. **Eigener Worktree.** Der Lauf legt seinen Branch außerhalb des Checkouts an:
   `git worktree add -b ralph/<Ziel> <worktrees>/ralph_<Ziel> <Basis-Sha>`; ein fortgeführter
   Branch mit `git worktree add <dorthin> <Branch>`. Der Worktree gehört dem **Branch**, nicht
   der Session: „Weiter“ in einer neuen Session, ein Neustart (K7) und die Review finden ihn
   wieder. Der Projekt-Checkout wird nie berührt — kein Zweigwechsel, kein Sauber-Check.
3. **Alles läuft dort.** Die Befehle des Laufs und die Agenten-Züge (Arbeit und Review) wechselt
   die Shell-Hülle vorher in den Worktree (`runCommand`, `wrapAgentTurn`); Epic-Datei und
   State-Saat lesen von dort. Die Verwaltung der Worktrees (`add`, `remove`, `prune`) läuft aus
   dem Projekt-Checkout — `add` legt das Verzeichnis erst an.
4. **Wo.** Connector-Option `worktreeDir`; ohne sie `<stateDir>/dark/worktrees`, liegt das
   State-Verzeichnis im Projekt (Vorgabe `.ralph`), daneben: `../.<Projekt>-ralph/dark/worktrees`
   — ein verschachtelter Checkout im Projekt würde jedes Werkzeug des Projekts stören.
5. **Ende.** Nach dem Merge entfernt der Lauf Worktree und lokalen Branch. Nach einem roten Gate
   bleibt der Worktree für „Weiter“ und zur Ansicht; `loop.hold` und die Übergabe nennen den Pfad.
6. **Läufe von vorher** (Cursor ohne `workDir`), deren Branch noch im Projekt-Checkout
   ausgecheckt ist, arbeiten dort wie bisher.

## Folgen

- Der Start hängt nicht mehr vom Zustand des Checkouts ab — untracked Dateien, geänderte
  Dateien, anderer Zweig; auch der Hub-Checkout taugt als Projekt.
- Ein frischer Worktree hat keine installierten Abhängigkeiten. Der Prompt sagt es dem Agenten;
  er installiert sie bei Bedarf selbst. Hooks des Repos (pre-push) gelten im Worktree.
- Der Branch liegt genau einmal ausgecheckt: ein zweiter Checkout desselben Branches scheitert
  an git. Die Übergabe sagt das und nennt den Worktree.
- Läufe auf verschiedene Ziele desselben Projekts können parallel arbeiten; die Bremse „ein
  offener Lauf je Ziel und Projekt“ (ADR-0129) bleibt.

## Beleg

`packages/loops/ralph-hub/test/ralph-hub.dark.test.ts` (unsauberer Checkout stört den Start
nicht, der Checkout bleibt exakt wie vorher, ein angehaltener Lauf behält seinen Worktree),
`ralph-hub.resume.test.ts` („Weiter“ im selben Worktree, eine neue Session führt dort fort),
`packages/core/test/modules/handover/handover.test.ts` (Übergabe nennt den Worktree),
`e2e/specs/ralph-hub.spec.ts` (Dark-Abläufe gegen ein lokales Bare-Repo).
