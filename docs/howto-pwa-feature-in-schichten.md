# PWA-Feature in vier Schichten (R4/R5)

**Art:** how-to

Bestehendes oder neues Fach unter `apps/pwa/src/features/<f>/` nach
[ADR-0146](adr/0146-feature-schichten-architektur.md) und den Rezepten R4/R5
in [EPIC-P112](../epics/EPIC-P112-architektur-note-1.md) §3.5 schichten.
Hub-Seite: [howto-feature-anlegen.md](howto-feature-anlegen.md). Vorlage:
`features/vault` (Pilot); Piloten der Wellen: `status`, `team`, `desktop`.

## 1. Zielstruktur

```text
features/<f>/
  domain/                 reine Funktionen und Typen (kein Browser)
  application/            Hooks (use*.ts), Zustand, ports.ts
  infrastructure/         api.ts (HTTP über shared/session), WS, Storage
  presentation/           .tsx — anzeigen, Application aufrufen
  i18n.ts                 Texte des Features (Generator, R6)
  index.ts                create<F>Feature(deps) — kein Import aus app/
```

Leere Schichten weglassen. `.ts` ≤ 400, `.tsx` ≤ 300 (i18n ausgenommen).
Lose Dateien neben den Schichtordnern zählen gegen N12 — außer `index.ts`
und `i18n.ts`.

## 2. Umzug (R4)

1. Dry-Run: `node scripts/move-feature.mjs` (nach Rebase erneut).
2. Helfer → `domain/`, Hooks/Zustand → `application/`, Netz/Storage →
   `infrastructure/`, Komponenten → `presentation/`.
3. Feature-Methoden aus `shared/api.ts` nach `infrastructure/api.ts`; dort
   nur die HTTP-Basis aus `shared/session` nutzen — nicht die ganze zentrale
   `api.ts` importieren.
4. Texte: Schlüssel im Katalog `scripts/i18n-catalog/features.json`
   (Präfix = Feature-Id), dann `npm run i18n:features -- <f>` (schreibt
   `i18n.ts`). `check:i18n` prüft Drift. Keine Hand-Kopie.
5. `index.ts` mit `create<F>Feature(deps)`: genau ein Parameter, alle Felder
   Pflicht (D4). Fensteraktionen und fremde UI als Callbacks/Ports aus
   `app/` injizieren — das Feature importiert nie `apps/pwa/src/app/`.
6. Baseline und ESLint-Unterdrückungen des Features im selben PR entfernen:
   `npm run check:architektur -- --metric N15 --scope <f>` bzw. N16.

Verdrahtung nur in `apps/pwa/src/app/` (Composition der PWA). Features
importieren sich nicht gegenseitig; Kreuzbedarf = Port oder Kopie (R5).

## 3. `pwa/shared` auflösen (R5)

| Fall | Vorgehen |
|---|---|
| genau ein nutzendes Feature | Datei in dieses Feature ziehen |
| mehrere Nutzer, Technik | in jedes Feature kopieren mit Kommentar `// Kopie aus shared/<datei> (EPIC-P112 T112.<n>)` |
| mehrere Nutzer, Fachregel | ein Eigentümer-Feature; andere bekommen einen Port |

Löschen erst bei 0 Importeuren (`git grep -n "shared/<datei>"`). Kein neuer
Allowlist-Eintrag unter `shared/` (Regel 7).

## 4. Texte (R6)

```bash
# Katalog pflegen, dann Feature-Datei erzeugen
npm run i18n:features -- <f>
npm run check:i18n
```

`i18n:catalog` regeneriert den shared-Katalog und vorhandene Feature-i18n.
Neue Feature-i18n entstehen erst, wenn die Datei schon existiert oder der
Generator mit Feature-Args aufgerufen wird — Texte wandern im Umzugs-PR,
nicht vorab.

## 5. Gates vor dem Commit

```bash
npm run lint && npm run typecheck
npm run check:arch && npm run check:architektur -- --metric N12 --scope <f>
npm run check:architektur -- --metric N14   # shared/i18n schrumpft mit
npm run check:architektur -- --metric N15 --scope <f>
npm run check:architektur -- --metric N16 --scope <f>
npm run check:i18n
npm test -- apps/pwa/test   # gezielte Specs zum Feature
```

UI-Ablauf: Spec unter `e2e/specs/` mitziehen (Skill `write-tests`).
