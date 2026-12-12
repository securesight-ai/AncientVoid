# Feature anlegen (vier Schichten)

**Art:** how-to

Neues Fach landet als Feature unter `apps/hub` und/oder `apps/pwa`, mit
Schichten nach [ADR-0146](adr/0146-feature-schichten-architektur.md).
Warum und Regeln: [`architecture.md`](architecture.md). Vorbild: `vault`
(EPIC-P101 Pilot).

## 1. Ort und Schnitt wählen

1. Feature-Name in Kleinbuchstaben (`vault`, `sessions`, …).
2. Backend: `apps/hub/src/features/<name>/`
3. Frontend: `apps/pwa/src/features/<name>/`
4. Verträge (API-DTOs): `packages/contracts/src/<name>/` — nur Typen.
5. Kein neuer Ordner unter `shared/` und kein Allowlist-Eintrag (Regel 7 /
   `check:shared-allowlist`). Technik bei mehreren Nutzern **kopieren**;
   Bedarf als Issue melden.

Leere Schichten weglassen. Richtungen prüft `check:arch`, nicht die
Ordnerexistenz.

## 2. Backend-Gerüst

```text
features/<name>/
  domain/                 reine Regeln (kein node:*, keine Uhr)
  application/ports.ts    Interfaces, die das Feature braucht
  application/…           Use Cases
  infrastructure/         Port-Implementierungen, Migrationen
  presentation/           Fastify-Routen / WS / hubctl-Befehle
  config.ts               eigenes Zod-/Schema-Stück
  index.ts                create<Name>Feature(deps) + öffentliche Typen
```

Fabrik **D4**: genau ein Parameter, alle Felder Pflicht (kein `?`):

```ts
export function createVaultFeature(deps: VaultDeps): VaultFeature { … }
```

Verdrahtung nur in `apps/hub/src/composition/<name>.ts` (`wire<Name>()`),
Aufruf aus `main.ts` / Lifecycle — Features importieren sich nicht
gegenseitig. Abgeschaltet = lautes Null-Objekt in `composition/disabled/`.

## 3. Frontend-Gerüst

Ausführlich (R4/R5/R6, Umzug, Gates):
[howto-pwa-feature-in-schichten.md](howto-pwa-feature-in-schichten.md).

```text
features/<name>/
  domain/  application/  infrastructure/  presentation/
  i18n.ts                 eigene Texte (Generator aus Katalog, R6)
  index.ts                create<Name>Feature(deps)
```

HTTP nur in `infrastructure/api.ts` (Methoden aus der zentralen `api.ts`
herauslösen, nicht die ganze Datei importieren). Fensteraktionen und
fremde UI kommen als **injizierte Callbacks/Ports** aus `app/` — das
Feature importiert nie `apps/pwa/src/app/`.

## 4. Tests

| Was | Lage |
|---|---|
| Domain / Use Case mit Fake-Ports | `apps/hub/test/features/<name>/*.test.ts` |
| Routen + DB | `*.integration.test.ts` daneben |
| PWA-Logik | `apps/pwa/test/…` an exportierter Naht |
| UI-Ablauf | `e2e/specs/<name>.spec.ts` |

Rezept: Skill `write-tests`. Bug-Fix-Test zuerst rot.

## 5. Gates vor dem Commit

```bash
npm run lint && npm run typecheck
npm run check:arch && npm run check:di
npm run check:feature-cycles && npm run check:shared-allowlist
npm run check:max-lines
npm test -- apps/hub/test/features/<name>   # bzw. gezielte PWA-Tests
```

Umzug bestehender Module: `node scripts/move-feature.mjs` (Dry-Run zuerst).
Größe: `.ts` ≤ 400, `.tsx` ≤ 300 (i18n-Texte ausgenommen); Composition ≤ 150,
`main.ts` ≤ 200.
