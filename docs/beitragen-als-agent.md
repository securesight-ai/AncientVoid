# Als Agent beitragen — Workflow, Gates, Stolpersteine

**Art:** how-to

Für Agenten und Beitragende, die am Repo arbeiten (abgetrennt von
[`onboarding.md`](onboarding.md), EPIC-P57 T57.7). Regeln selbst:
[`AGENTS.md`](../AGENTS.md), [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## 1. Als Agent beitragen (PR-Workflow)

Agenten folgen [`AGENTS.md`](../AGENTS.md) und
[`CONTRIBUTING.md`](../CONTRIBUTING.md):

1. Branch pro Aufgabe (`feat/…`, `fix/…`, `docs/…`), niemals direkt auf `main`.
2. Gates vor dem PR: `npm test`, `npm run lint`, `npm run typecheck`; bei
   UI-/Ablaufsänderungen `npm run test:e2e`; vor Epic-Abschluss `npm run gate`.
3. Commit-Notation `<Risiko> <Absicht> <bereich>: <Satz>` —
   [`docs/commit-notation.md`](commit-notation.md) (Hook prüft).
4. PR via `gh pr create --base main` (Beschreibung: Warum/Änderung/Testplan),
   GitHub-Actions-CI grün (`gh pr checks`), Merge nur über
   `gh pr merge --merge --delete-branch`/UI, danach Source-Branch lokal löschen
   und `git fetch --prune`.

## 2. Verifizieren und bekannte Stolpersteine

- `npm run gate` deckt alles ab (inkl. `check:arch`, `check:adapter-matrix`,
  E2E).
- `npm run check:workspace-links` meckert in Session-Worktrees über Pakete des
  Haupt-Checkouts → `node scripts/check-workspace-links.mjs --fix` (BUG-0069).
- Coverage-Zahl: `npm run test:coverage`.
- Hub-Neustart und Worker: Wiederanlauf ist K7-gesichert; Details zu
  Unterbrechungen in [`epics/EPIC-P27-interrupted-sessions.md`](../epics/EPIC-P27-interrupted-sessions.md).

## 3. Release und Versionen

Versionen werden nie von Hand gesetzt: `npm run release:version -- --dry-run` rechnet sie aus Git, `npm run release:prepare -- --apply` schreibt sie in das Wurzel-`package.json`. Ein Release läuft über einen Zweig `release/X.Y` (volle CI), dann Actions → `release-promote` (`beta`, danach `stable` mit Freigabe im Environment `release-stable` — die Freigabe setzt der Mensch). Tags laufen in AncientVoid, Echoes und VoidWarden gleich. Alles Weitere: [`docs/releases.md`](releases.md).
