# Releases und Versionierung: was läuft auf welchem Kanal

**Art:** referenz

Standard für Freigaben von AncientVoid (EPIC-P116). `main` bleibt der einzige Entwicklungszweig; eine Freigabe ist ein
Tag, der aus Git entsteht, ein Artefakt, das genau einmal gebaut wird, und ein Zeiger auf beides. Wer wissen will, was er
nutzt, schaut auf den Kanal.

## Kanäle

| Kanal | Bedeutung | Wer setzt ihn | Voraussetzung |
|---|---|---|---|
| `preview` | letzter Stand eines Release-Zweigs mit gebautem Artefakt | automatisch bei Push auf `release/**` (`release-artifact.yml`) | zwei gleiche Bauten (Hash-Vergleich) |
| `beta` | Kandidat `vX.Y.Z-rc.N` | Dispatch `release-promote` (`beta`) | grüne Verträglichkeit der drei Repos |
| `stable` | Freigabe `vX.Y.Z` mit GitHub Release | Dispatch `release-promote` (`stable`) + **Freigabe im Environment `release-stable`** | derselbe Digest lief als `beta`, Verträglichkeit grün |

Der Zustand steht in `channels.json` auf dem Zweig `release-channels` (nur Anfügen, jeder Wechsel ein Commit):
`node scripts/release/channels.mjs show`. Ein Kanal zeigt auf Tag, Commit, Manifest-Digest und DB-Schema.

## Version aus Git

`npm run release:version -- --dry-run` rechnet ab dem höchsten `vX.Y.Z`-Tag auf `main` (kein Raten, kein von Hand gesetzter Wert):

- `F` hebt Minor, `B` hebt Patch; `r d t e a m` heben nichts.
- Wächter-Dateien (`packages/contracts/src/**`, `apps/hub/test/fixtures/route-inventory.txt`, `db-schema.sql`): nur hinzugefügte
  Zeilen heben mindestens Minor, verlorene Zeilen heben Major (vor 1.0: 0.x → 1.0.0).
- Ein Commit ohne Notation oder mit `@` bricht ab und wird genannt.
- Ausnahmen, die der Eigentümer freigibt: `scripts/release/notation-overrides.json` (ein Merge-Titel ohne Notation, je voller SHA, mit Begründung) und `scripts/release/guard-waivers.json` (geänderte Wächter-Zeilen, die rein additiv gemeint sind: je Basis-Tag und Datei höchstens N Zeilen, mit Begründung; jede weitere verlorene Zeile zählt wieder als Major). Erster Fall: `v1.1.0` → `v1.2.0` (EPIC-P122, optionales Feld `effort`).

**Startpunkt ist 1.0.0** (Entscheidung des Eigentümers, 21.12.2026): das erste `stable` heißt `v1.0.0`, `v0.1.0` ist nur der Basis-Tag, gegen den gerechnet wird.

**Tags laufen in allen drei Repos gleich** (Eigentümer, 21.12.2026): Gibt AncientVoid `vX.Y.Z` oder `vX.Y.Z-rc.N` frei, tragen Echoes (Commit mit dem passenden Demo-Pin) und VoidWarden (Commit, der den AncientVoid-Stand pinnt) dasselbe Tag. `compat.json` im Release sagt, welche Stände zusammengehören. Stand 21.12.2026: **`v1.0.0` ist die erste stabile Version** (AncientVoid `a23502aa`, Release mit Manifest, `compat.json` und Hub-Paket). Echoes trägt `v1.0.0`/`v1.0.0-rc.2` (Timer `echoes-tag-sync` setzt sie selbst). VoidWarden: `v1.0.0-rc.2` auf `release/1.0` (Pin `a23502aa`); sein `v1.0.0` vom 15.11. ist älter als dieses Schema und bleibt unverändert.

Die Versionsnummer wird nie von Hand gesetzt: `npm run release:prepare -- --apply` schreibt die berechnete Version in das Wurzel-`package.json` und `package-lock.json` (Release-PR, Notation `. e release: …`); `--check` ist das Tor vor `beta` in `release-promote` und bricht ab, wenn der Quellstand eine andere Version trägt. Die Workspace-Pakete behalten ihre interne Version.

Die Version im Hub (`/api/health`, Fleet-Hello) kommt aus dem Wurzel-`package.json`. Der Bauzeitpunkt in `version.json` und
`demo-manifest.json` kommt aus dem Commit-Datum (oder `SOURCE_DATE_EPOCH`), damit zwei Bauten gleich sind.

## Verträglichkeit der drei Repos

`node scripts/release/compat.mjs --manifest <manifest.json> --remote` prüft vor jedem Wechsel auf `beta`/`stable`:

- **VoidWarden:** der Commit in seiner `.ancientvoid-pin` ist ein Vorfahre des Kandidaten, und seither verliert keine Wächter-Datei Zeilen.
- **Echoes:** das Tour-Protokoll des eingebetteten Demo-Bündels (`content/app-demos/ancientvoid.json`) gleicht dem des Kandidaten.
- Echoes ist privat: ohne das Secret `ECHOES_READ_TOKEN` gilt es als „nicht geprüft“ und braucht `accept_unverified: echoes`.

Passt ein Paar nicht, wechselt kein Zeiger — auch wenn die Einzelbauten grün sind.

## Ablauf

1. Release-Zweig schneiden (`git push origin main:release/X.Y`; Pflicht-Checks: volle CI samt e2e) → `release-artifact` baut, vergleicht zwei Bauten, lädt `release-<sha>` hoch, setzt `preview`. Das freie Runner-Kontingent gehört den Release-Zweigen (Ruleset `release-gate` auf `release/**` in AncientVoid und VoidWarden; Pflicht-Checks dort) (Eigentümer, 21.12.2026): auf `main` laufen weder Takt noch Artefaktbau; PRs nach `main` behalten nur das schlanke Gate.
2. Kandidat: Actions → `release-promote` → `beta` (leer = Stand von `preview`). Legt `vX.Y.Z-rc.N` an.
3. Freigabe: `release-promote` → `stable`, `version: X.Y.Z`. Der Lauf wartet auf die Freigabe der benannten Person im
   Environment `release-stable`; erst danach entstehen Tag, Kanalzeiger und GitHub Release (Notes aus den Merge-Commits, Manifest, Hub-Paket).

Die Artefakte bleiben 30 Tage. Ist `release-<sha>` abgelaufen, wird nicht neu gebaut: `beta` mit demselben Commit wiederholen.

## Hub-Paket

`ancientvoid-hub-<sha12>.tar.gz` ist selbsttragend: Quelle (`git archive`), gebaute PWA unter `apps/pwa/dist` und `release.json` (`sha`, `version`, `dirty`, `builtAt`). Entpacken, `npm ci`, `node apps/hub/src/main.ts` — `/api/health` zeigt `deployment.runtimeSha` und `pwaSha` auch ohne `.git`. Das Paket ist byte-gleich bei jedem Bau (sortierte Einträge, Commit-Zeit, feste Besitzer und Rechte).

## Verträge als Datei

Jedes Artefakt enthält `ancientvoid-contracts-<version>.tgz` (`@ancientvoid/contracts`, **gebaut**: `dist/*.js` und `*.d.ts`, keine Tests, byte-gleich bei jedem Bau; im Manifest als `contractsPackage`). Das stable-Release hängt es an. Gebaut, weil Node unter `node_modules` keine TypeScript-Typen entfernt: das Tarball von `v1.1.0` trug nur `.ts`-Quellen und ließ sich von VoidWarden nicht laden (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`), den Fehler zeigte erst der Probelauf in VoidWarden; ab dieser Fassung belegt ein Test das Laden unter `node_modules`. VoidWarden stellt seine Abhängigkeit vom Nachbar-Checkout (`file:../AncientVoid/…`) auf diese Release-Datei um, sobald ein Release das gebaute Tarball trägt (erstes: `v1.2.0`).

## Rollback

`node scripts/release/channels.mjs rollback <kanal> --reason "…" [--backup <Angabe>] --apply` setzt den Zeiger auf den vorigen Stand
zurück, ohne Neubau. Unterscheidet sich das DB-Schema der beiden Stände, braucht es `--backup` (Sicherung aus dem Runbook): die
Datenbank migriert nur vorwärts. Auf dem Hub folgt die Auslieferung des Standes nach [`ci-runbook.md`](ci-runbook.md) und `scripts/fleet-deploy.sh`.

## Hotfix

Zweig `hotfix/X.Y.Z` vom letzten stabilen Tag, PR in `release/X.Y` (nur für die Dauer des Hotfixes), danach PR nach `main`.
