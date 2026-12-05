---
id: BUG-0360
slug: e2e-identitaet-ueberschreibt-repo-config
status: done
severity: S2
area: e2e
instance: dev
commit: "0d1a8b8e"
forge: "https://github.com/securesight-ai/AncientVoid/issues/812"
epic: ""
created: 2026-12-05
reporter: Agent (OpenCode), Lauf zu #809
---

# BUG-0360 — Die E2E-Test-Identität überschreibt die Git-Identität des Repos

## Gesehen

Commits, die in einem Worktree dieses Repos entstehen, tragen den Autor
`e2e <e2e@ancientvoid.local>` statt der Identität des Kontos. GitHub ordnet sie keinem
Konto zu (`author: null`). Betroffen sind sieben Commits auf dem Integrationszweig:
`0ccfa67c` (#805) und sechs aus #795; im Merge-PR #809 sind es genau diese sieben.

## Erwartet

Ein Commit trägt die Identität dessen, der ihn macht. Ein E2E-Lauf schreibt nichts in
das Repo, aus dem er gestartet wird.

## Repro

**Zustand** (05.12.2026, vor der Korrektur):

1. `.git/config` des Repos enthält `[user] email = e2e@ancientvoid.local`, `name = e2e`.
   Die Datei teilen alle Worktrees.
2. `git var GIT_AUTHOR_IDENT` in einem beliebigen Worktree meldet
   `e2e <e2e@ancientvoid.local>`.
3. Jeder Commit dort trägt diesen Autor.

**Ergebnis nach Schritt 3:** Der Commit ist niemandem zugeordnet.

**Häufigkeit:** immer, solange der Eintrag steht. Zeitlich eingegrenzt: Der letzte Commit
mit richtiger Identität ist `2c79717f` (04.12., 22:46), der erste mit `e2e` ist
`0ccfa67c` (05.12., 01:46). Dazwischen liefen E2E-Specs aus einer Sitzung.

## Ursache und Fix

**Ursache:** `makeProject` in `e2e/support/hub.ts` legte jedes Testprojekt mit `git init`,
`git config --local user.*`, `git add -A` und `git commit` im Arbeitsverzeichnis des
Projekts an. Steht in der Umgebung ein Repo-Zeiger wie `GIT_DIR`, treffen diese Befehle
statt des Projekts das dort genannte Repo: `git init` initialisiert es neu, `git config`
schreibt die Test-Identität in seine Konfiguration, `git add` und `git commit` legen dort
einen Commit „init" mit der README ab. Steht kein Zeiger in der Umgebung, bleibt alles im
Projekt. Nachgestellt im Test `e2e/support/project-git.test.ts`.

Nicht geklärt: Bei welchem Lauf ein Repo-Zeiger gesetzt war und wodurch. In den laufenden
Hub-Prozessen stand beim Prüfen keiner. Commits namens „init" gibt es in keiner Ref — das
passt zu einem Zeiger auf das Repo ohne Arbeitsbaum, wo `git add` nach dem Schreiben der
Konfiguration scheitert.

**Fix:** Die Git-Befehle für Wegwerf-Projekte laufen in `projectGit`
(`e2e/support/project-git.ts`) ohne jede `GIT_*`-Variable der Umgebung. Ein Wegwerf-Projekt
braucht daraus nichts. `makeProject` nutzt nur noch diese Funktion.

## Verifikation

`e2e/support/project-git.test.ts` fährt die Befehle aus `makeProject` mit gesetztem
`GIT_DIR` auf ein zweites Repo. Rot vor dem Fix — die Konfiguration des zweiten Repos
zeigt `name = e2e`, `email = e2e@ancientvoid.local` —, grün danach: Das Projekt ist sein
eigenes Repo mit der Test-Identität, das zweite Repo hat unveränderte Konfiguration und
Historie. Vitest nimmt Dateien unter `e2e/support/` seit diesem Fix auf
(`vitest.config.ts`); die Spec läuft im schnellen Kern. Ein E2E-Hub startet weiterhin mit
beiden Testprojekten (`steer.spec.ts`, „Stop beendet die Session“).

## Zwischenstand am Rechner

05.12.2026, etwa 14:50 Uhr: Die Identität in `.git/config` ist wieder
`SiLenTTz <18572085+SiLenTTz@users.noreply.github.com>` — die, die alle Commits von diesem
Rechner bis `2c79717f` tragen. Die sieben Commits bleiben, wie sie sind; veröffentlichte
Geschichte wird nicht umgeschrieben.
