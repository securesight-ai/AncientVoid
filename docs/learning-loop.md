# Learning-Loop AncientVoid

**Art:** referenz

Die globale Loop enthält das Verfahren. Diese Datei enthält nur AncientVoid-Eigenheiten.

## Bereiche

- Hub, PWA, Contracts, Adapter und Worker: jeweilige `apps/`- oder `packages/`-Ordner.
- E2E: `e2e/specs`; Unit und Integration: betroffene Testdateien unter `apps/*/test` oder `packages/*/test`.
- Doku-Ordnung: `docs/check-context.md`; Funktionsstand: `docs/funktionsinventar.md`.
- Sessions, Pläne und Learning-Zustellung: `apps/hub/src/features/sessions`.

## Nachweise

- Projektstand: `PROGRESS.md`
- Versuche und Entscheidungen: `sim/` und `docs/adr/`
- Projektwerkzeuge: `.agents/skills/` und `.claude/skills/`

## Prüfwerkzeuge

- `npm run typecheck`
- `npm run lint`
- betroffene Testdatei einzeln ausführen; breite lokale Läufe sind gesperrt
- `npm run check:i18n`, `check:max-lines`, `check:di`, `check:arch`, `check:architektur`,
  `check:context`, `check:names`, `check:knip`
- PR-Pipeline: `gh pr checks <nummer>`

## Besonderheiten

- Breite lokale Testläufe sind durch Kais Regel gesperrt; betroffene Dateien einzeln fahren und
  volle Laufzeit in CI abwarten.
- Commit-Notation muss `scripts/commit-notation.mjs` bestehen.
- Ein UI-Beleg braucht einen Browserdurchlauf und einen direkt angezeigten Screenshot.
