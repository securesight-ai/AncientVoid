---
id: P0043
title: Push scheitert am pre-push-Hook mit fremden TypeScript-Fehlern, weil ein frischer Worktree kein node_modules hat und die Workspace-Pakete des nachhaengenden Haupt-Checkouts leiht
status: solved
area: ci
opened: 2026-12-29
updated: 2026-12-29
models: [GLM-5.4]
adr: []
skills: []
superseded_by:
---

# P0043: Push scheitert am pre-push-Hook mit fremden TypeScript-Fehlern, weil ein frischer Worktree kein node_modules hat und die Workspace-Pakete des nachhaengenden Haupt-Checkouts leiht

**Suspected cause:** Ein vom Hub angelegter Session-Worktree (`data/worktrees/<id>`) hat kein `node_modules` — so gewollt, der Hub „installiert nichts nach“ (`apps/hub/src/features/diagnostics/application/run.ts:181`), und `CONTRIBUTING.md:44` sagt es. Läuft `tsc` dort, findet Node `@ancientvoid/*` erst im `node_modules` des Haupt-Checkouts weiter oben im Pfad; deren Workspace-Links zeigen auf **dessen** `packages/*`. Hinkt der Haupt-Checkout hinter dem Stand des Worktrees her, fehlen dort ganze Dateien (hier `harness/deferred.ts` mit `AdapterDescriptor`, 36 Commits zurück) — und der Hook meldet elf TS2724 in Adapter-Dateien, die die Session nie berührt hat.

## Attempts

- V1 2026-12-29
  - **Context:** GLM-5.4 in OpenCode, Session-Worktree `0013dc29` auf `89a6c3064` (Doku-Commit `8ac0fad2b`, nur `.md` und ein Budget-Wert in `scripts/check-context.mjs`); Haupt-Checkout auf lokal `main 097f82c6e`, `origin/main 8f9d0d060`; Entire-Wrapper `.githooks/pre-push` → `npm run -s lint && typecheck && check:arch && check:di`.
  - **Change:** `npm ci --no-audit --no-fund` im Worktree (6 s, warmer Cache, 681 Pakete, Lockfile unverändert), danach denselben Push wiederholt. Kein `--no-verify`, kein Code geändert.
  - **Why:** Der Hook war rot mit `'"@ancientvoid/contracts"' has no exported member named 'AdapterDescriptor'` in allen elf `packages/adapters/*/src/descriptor.ts` — Dateien außerhalb der Änderung. `readlink -f node_modules/@ancientvoid/contracts` ergab im Worktree nichts (kein `node_modules`); im Haupt-Checkout fehlte `AdapterDescriptor` in `packages/contracts/src` bei gleicher Commit-Historie für den Pfad, und `git log 097f82c6e..89a6c3064` zeigte 36 fehlende Commits.
  - **Hypothesis:** Die Workspace-Verknüpfung zeigt auf den veralteten Haupt-Checkout, nicht auf den Worktree.
  - **Expected (before the test):** Wenn das die Ursache ist, muss `npm ci` im Worktree `node_modules/@ancientvoid/contracts` auf `<worktree>/packages/contracts` zeigen lassen, die elf TS2724 auf 0 bringen und der Push ohne weitere Änderung durchgehen.
  - **Result:** Eingetroffen. `readlink -f` → `<worktree>/packages/contracts`; `pre-push` grün; Push `docs/epic-p130-inferenz-echtzeit` durch, PR #1996 offen (Entwurf). `git status` danach unverändert (nur die vorher schon geänderten Entire-Wrapper `.githooks/*`).
  - **Decision:** adopted — `npm ci` im Worktree vor dem ersten Commit mit Hook. Die Regel steht schon in `CONTRIBUTING.md:44`; sie fehlt in den Skills `gates` und `git-workflow`, und das Fehlerbild (fremde TS-Fehler in unberührten Dateien) führt in die falsche Richtung.
  - **Evidence:** Commit `8ac0fad2b`, PR https://github.com/securesight-ai/AncientVoid/pull/1996; Hook-Ausgabe oben; `CONTRIBUTING.md:44`.

## Nächster Schritt

Eine Zeile in `.claude/skills/gates/SKILL.md` (und `git-workflow`): „Frischer Worktree hat kein `node_modules` → zuerst `npm ci` im Worktree; fremde TypeScript-Fehler in nicht berührten Dateien sind das Signal.“ Änderung an einer Kontextdatei braucht den Vergleich nach AGENTS.md („Wirksamkeit von Context Management“) — eigener PR, nicht im Epic-PR #1996.
