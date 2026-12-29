---
id: P0065
title: Push scheitert am pre-push-Hook mit fremden TypeScript-Fehlern, weil ein frischer Worktree kein node_modules hat und die Workspace-Pakete des nachhaengenden Haupt-Checkouts leiht
status: solved
area: ci
opened: 2026-12-29
updated: 2026-12-29
models: [GLM-5.4]
adr: []
skills: [gates, git-workflow]
superseded_by:
---

# P0065: Push scheitert am pre-push-Hook mit fremden TypeScript-Fehlern, weil ein frischer Worktree kein node_modules hat und die Workspace-Pakete des nachhaengenden Haupt-Checkouts leiht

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

- V2 2026-12-29
  - **Context:** GLM-5.4 in OpenCode; Nutzerauftrag am 29.12.: „zieh das nach“ (Skill-Optimierung). Betroffene Skills: `.claude/skills/gates/SKILL.md` („Wenn ein Gate rot ist“) und `.claude/skills/git-workflow/SKILL.md` („Pre-Commit Checks“); `.agents/skills` ist ein Symlink darauf.
  - **Change:** Je Skill ein Fünftzeiler: frischer Worktree hat kein `node_modules`, leiht die Pakete des nachhängenden Haupt-Checkouts; `npm ci` im Worktree, dann Gate wiederholen; nie `--no-verify`. Verweis auf `CONTRIBUTING.md` und diese Akte. Kein ADR (Umweltschritt, keine Architektur-, Werkzeug- oder Grenzentscheidung).
  - **Why:** V1 löste den Fall für diese Session; die Regel stand nur in `CONTRIBUTING.md:44`, nicht dort, wo ein Agent nachliest, wenn der Hook rot ist. Das Fehlerbild (elf TS2724 in unberührten Dateien) führt ohne Hinweis in die Diagnose fremden Codes oder zum Umgehen des Hooks.
  - **Hypothesis:** Steht der Hinweis am Ort des roten Gates, findet die nächste frische Worktree-Session die Ursache ohne Diagnese des fremden Codes und umgeht den Hook nicht.
  - **Expected (before the test):** In der nächsten Session mit frischem Worktree und rotem Hook: `npm ci` im Worktree als erste oder zweite Handlung (vor jeder Datei-Diagnose), kein `--no-verify`, kein roter Push. Messbar an der Session-Akte: eine Zeile „npm ci“ vor dem ersten grünen Hook-Lauf. Ohne Hinweis brauchte V1 fünf Diagnoseschritte (`readlink`, Grep in beiden Checkouts, `merge-base`, `git log`) und einen roten Push.
  - **Result:** offen — misst die nächste frische Worktree-Session; hier eintragen.
  - **Decision:** adopted als Skill-Text; Wirkung offen (Vergleich: ein reproduzierter Fall aus V1, keine Eval-Suite — die wäre für einen Fünftzeiler unverhältnismäßig; was sie messen würde: Anteil Sessions mit `--no-verify`, Schritte bis zur Ursache).
  - **Evidence:** Commits auf `docs/epic-p130-inferenz-echtzeit` (PR #1996): `. d skills: …`; `check:context` grün (147/250 und 182/250 Zeilen).
