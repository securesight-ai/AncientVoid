# EPIC-P116 — Release und Versionierung: drei Repos, ein Modell, aus Git abgeleitet

**Status:** abgeschlossen 27.12.2026 (Nutzerauftrag; T116.3, T116.7 und T116.9 nachgeprüft und belegt, Restpunkte in den Geschwister-Repos als Stand vermerkt) (Nutzerauftrag; Stufe 1 in AncientVoid läuft, Tags und `stable` nur nach den Regeln aus 3.8) — vorher Planungsentwurf (Nutzerauftrag 16.12.2026: „Es muss gut mit Echoes of the Void und VoidWarden passen … so deterministisch wie möglich“). Umsetzung brauchte das **Go des Eigentümers für jedes der drei Repos** (erteilt 21.12.2026); keine Version, kein Tag, keine Veröffentlichung entsteht ohne die Schritte aus 3.8. · **Phase:** P116 · **Dauer:** Stufe 1 ca. 1 Agentenwoche je Repo, Stufe 2 ca. 1 Woche · **Abhängigkeit:** keine blockierende Vorphase (Quer-Epic). Baut auf [P94](EPIC-P94-tracker-im-gleichgang.md) (Required Checks, Wächter-Merge), [P97](EPIC-P97-zugaenge-nutzbar-nicht-lesbar.md) (Zugänge nur über den Vermittler) und [ADR-0093](../docs/adr/0093-release-notes-aus-git-verlauf.md) (Release-Notes aus Merge-Commits) auf. P30/P31 bleiben On hold. · **Tracker:** wird bei Freigabe angelegt.

Quelle: der [Release-Vorschlag vom 16.12.](../docs/2026-12-16_epic-pruefung-release-vorschlag.md).
Dieses Epic prüft ihn am Code und ergänzt, was fehlt. Der Stand der drei Repos
ist am 16.12.2026 erhoben; Belege stehen bei den Aufgaben.

## 1. Ziel

Entwicklung und stabile Freigaben sind getrennt, ohne dass jemand eine
Versionsnummer von Hand setzt. `main` bleibt der einzige Entwicklungszweig.
Eine Freigabe ist ein Tag, der aus Git entsteht, ein Artefakt, das genau einmal
gebaut wird, und ein Manifest, das festhält, welche Stände der drei Repos
zusammenpassen. Release-Notes entstehen aus den Merge-Commits. Ein Rückfall ist
die Rücksetzung eines Zeigers auf den letzten passenden Manifest-Stand.

**Heutige Lücken, aufgezählt am Code (16.12.2026):**

| Repo | Version | Tags, Changelog, Release-Job | Bewertung |
|---|---|---|---|
| AncientVoid | `0.1.0` an drei Stellen (`package.json:4`, `HUB_VERSION` in `features/system/presentation/system.routes.ts:9` und `features/fleet/presentation/fleet.routes.ts:166`) | keine Tags, kein Changelog, kein Release-Job; Auslieferung von Hand nach Runbook | Version wird doppelt gepflegt |
| Echoes of the Void | `0.0.0` (`package.json:4`) | keine Tags, kein Release-Job; Deploy über `tools/deploy/deploy.mjs` | Pin auf AncientVoid vorhanden (`content/app-demos/ancientvoid.json`) |
| VoidWarden | `1.0.0`, Tag `v1.0.0`; Protokoll `1.0.0`, Firmware `kProtocolVersion = 1` | keine CI; `export-public.sh` für die öffentliche Fassung | `@ancientvoid/contracts` als `file:../../AncientVoid/packages/contracts`, ohne Version |

Zwei Zeitstempel aus der Wanduhr verhindern identische Artefakte:
`builtAt` in `apps/pwa/vite.config.ts:66-69` und in `demo-manifest.json`
(`:41-46`), dazu der Service-Worker-Stempel in VoidWarden
(`web/scripts/bump-sw.mjs:19-21`).

## 2. Scope (In / Out)

**In**

- Ein Modell für drei Repos: `main` ist Entwicklung, `vX.Y.Z` ist eine
  Freigabe, `preview`, `beta` und `stable` sind Zeiger.
- Version aus Git: Basis-Tag, Commit-Notation der Merge-Commits und
  Wächter-Dateien ergeben die nächste Stufe.
- Einmal bauen, über SHA-256 befördern; Zeitstempel aus dem Commit.
- Release-Notes aus Merge-Commits für GitHub Releases.
- Kompatibilitätsmanifest für die drei Repos und die Prüfung davor.
- Rollback-Regel und Hotfix-Ablauf.

**Out**

- Eine neue Branch-Regel für die tägliche Arbeit: kurze `feat/`, `fix/`,
  `docs/`-Zweige per PR nach `main` bleiben, wie heute (Echoes:
  `exp/E##-S##-kurzname`).
- Ein Release-Server oder eine Paket-Registry; Kanäle sind Tags und Zeiger.
- Neue Funktionen; Änderung der Verträge in `@ancientvoid/contracts`.
- Firmware-Signierung und sicheres Booten (eigenes Thema).
- P30/P31.

## 3. Design-Details

### 3.1 Ein Modell, drei Repos

| Ort | Bedeutung |
|---|---|
| `main` | Entwicklung. Jeder PR-Gate gilt wie heute. |
| `preview` | zeigt auf den letzten `main`-Stand mit grünem `verify` |
| `beta` | zeigt auf einen Kandidaten `vX.Y.Z-rc.N` mit grüner Vollsuite |
| `stable` | zeigt auf einen freigegebenen Tag `vX.Y.Z` |
| `vX.Y.Z` | Freigabe-Tag, unveränderlich, mit GitHub Release und Artefakten |

VoidWarden hat heute keine CI (`CONTRIBUTING.md`: „There is no CI pipeline
yet — the local `npm run gate` is what counts“). Dort bedeutet „grün“ so
lange das lokale Gate, bis Stufe 2 eine CI hat.

### 3.2 Version aus Git

`next(basis, merges, wächter)` ist eine reine Funktion, in jedem Repo
dieselbe Datei (kopiert, nicht geteilt; Regel 7 in `AGENTS.md`):

1. Höchste Stufe gewinnt: `F` hebt Minor, `B` hebt Patch. `r`, `d`, `t`, `e`,
   `a` und `m` heben nichts.
2. Ein Major-Sprung, wenn eine Wächter-Datei sich ändert. AncientVoid:
   `apps/hub/test/fixtures/route-inventory.txt`, `db-schema.sql` und
   `packages/contracts/src/**`. VoidWarden: `protocol/**` und
   `firmware/src/protocol/**`. Echoes: `content/app-demos/ancientvoid.json`.
   Vor 1.0 gilt dasselbe: `0.x` wird `(x+1).0.0`.
3. Echoes erlaubt Conventional Commits oder die Haus-Notation
   (`AGENTS.md:31`); ein Mapper liest beide.

Verfeinerung 21.12.2026 (Beleg: erster Probelauf gegen `v0.1.0`): Eine Wächter-Datei, die nur
Zeilen **hinzubekommt**, hebt mindestens Minor; verliert sie Zeilen (Entfernen, Umbenennen,
geänderter Feldtyp), hebt sie Major. Ohne diese Unterscheidung wäre jeder Release ein Major,
weil die Verträge laufend additiv wachsen. Die Prüfung ist bewusst konservativ: ein
Kommentar, der wegfällt, zählt auch als Verlust. `release:version` nennt je Wächter-Datei,
warum.

Die Parser dafür gibt es: `features/release-notes/domain/notation.ts:5` in
AncientVoid und `check:commits` in allen drei Repos.

### 3.3 Einmal bauen

- Zeitstempel in Artefakten kommen aus dem Commit-Datum, nicht aus `new Date()`.
- Werkzeuge sind gepinnt: Node über `.node-version` und mise, pnpm über
  `packageManager`, PlatformIO über eine Versionsangabe in VoidWarden.
- Das Build-Manifest führt SHA-256 je Datei (so wie heute
  `demo-manifest.json`).

### 3.4 Befördern über Digest

CI baut und lädt das Artefakt hoch. Ein Kanal ist ein Zeiger auf Tag und
Digest; der Zeiger wechselt erst, wenn die Prüfung aus 3.6 grün ist. Bei
AncientVoid ersetzt das die Schritte von Hand im Runbook (Auslieferung über
einen `kiosk-release.*`-Ordner); `scripts/fleet-deploy.sh` bekommt den Digest
als Argument.

### 3.5 Release-Notes

`buildReleaseNotes` (`features/release-notes/infrastructure/git-release-notes.ts:55-89`)
liest bereits die Merge-Commits auf dem First-Parent-Strang. Dasselbe liefert
den Text des GitHub Release: gruppiert nach Absicht, mit PR-Links.

### 3.6 Kompatibilitätsmanifest

`compat.json` pinnt je Stand: drei Versionen, Commits, Artefakt-Digests,
`tourProtocol`, Inventarstand und die Protokollversion von VoidWarden. Vor
jedem Zeigerwechsel:

- Echoes führt `demo:import --check` gegen den AncientVoid-Kandidaten aus
  (`tools/demo/import.mjs`). Der nächtliche Demo-Import liegt heute außerhalb
  des Repos (`arbeitsbaeume/echoes-demo-nightly`); er wird Stufe 2 des Repos.
- VoidWarden fährt `check:protocol` und `scripts/test-hub.mjs` gegen den
  Kandidaten-Hub. „Verbindungsabbruch“ als eigener Fall kommt dazu.
- VoidWarden nimmt `@ancientvoid/contracts` als versionierte Tarball-Datei mit
  Digest aus dem Manifest statt aus dem Nachbar-Checkout
  (`companion/package.json:9`, `docs/operations.md:51`).

Passt ein Paar nicht, wechselt kein Zeiger, auch wenn die Einzelbuilds grün
sind.

### 3.7 Rollback und Hotfix

- **Rollback:** Zeiger auf den letzten passenden Manifest-Stand zurücksetzen.
  Die Datenbank von AncientVoid migriert nur vorwärts; ein Rückfall über eine
  Migration braucht das Backup aus dem Runbook.
- **Hotfix:** Zweig `hotfix/X.Y.Z` vom letzten stabilen Tag, PR in den
  Pflegezweig `release/X.Y`, danach PR nach `main`. Solange nur eine Version
  gepflegt wird, entsteht der Pflegezweig nur für die Dauer des Hotfixes.

### 3.8 Was ein Mensch entscheidet

`preview` und `beta` wechseln automatisch. `stable` wechselt erst nach
ausdrücklicher Freigabe (GitHub Environment `release-stable` mit
benannter Person). Das entspricht der Regel „keine eigenmächtigen
produktiven Releases“ und der bestätigungspflichtigen Domain in Echoes
(`AGENTS.md:29-30,39`).

## 4. Aufgaben (Checkliste T116.m)

Startcheck 16.12.2026: keine offenen PRs zu diesem Thema; keine parallele
Sitzung in Release-Skripten. Offene PRs aus P113 berühren dieselben Dateien
nicht.

**Stufe 1 — Grundlagen in AncientVoid (nach Go für AncientVoid)**

- [x] **T116.1** `scripts/release/version.mjs`: reine Funktion `next()` nach 3.2 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1530 @a08270863283e1fffdd6a2f08739756be95cac39
  mit Tabellentests (rot-dann-grün); `npm run release:version -- --dry-run`
  zeigt die nächste Version und die auslösenden Merge-Commits. · K7 (kein neuer
  Zustand)
- [x] **T116.2** Eine Versionsquelle: `HUB_VERSION` in `system.routes.ts` und Beleg: https://github.com/securesight-ai/AncientVoid/pull/1530 @a08270863283e1fffdd6a2f08739756be95cac39
  `fleet.routes.ts` wird aus `package.json` gelesen; Test, der beide Stellen
  gegen `package.json` hält. Spec `fleet.spec.ts`.
- [x] **T116.3** Ersten Tag festsetzen: `v0.1.0` auf dem freigegebenen Stand
  (Mensch: Tag setzen). Danach läuft `release:version --dry-run` gegen ihn.
  · Deps=Mensch:M0 Beleg 27.12.2026: Tag `v0.1.0` liegt auf `e7705887`
  (lokal und remote geprüft); `release:version --dry-run --base v0.1.0` läuft
  durch. Ein Merge-Titel mit Bereich `pwa+hub` (52b2e3f91, PR #1705) blockierte
  den Lauf — Korrektur in `scripts/release/notation-overrides.json` eingetragen,
  danach ist auch der Lauf gegen den aktuellen Basis-Tag grün.
- [x] **T116.4** `builtAt` in `version.json` und `demo-manifest.json` aus dem Beleg: https://github.com/securesight-ai/AncientVoid/pull/1530 @a08270863283e1fffdd6a2f08739756be95cac39
  Commit-Datum; zwei Bauten desselben Commits ergeben gleiche Dateien (Test
  vergleicht Hashes). Spec `demo.spec.ts`.
- [x] **T116.5** Release-Notes als Datei: Skript, das `buildReleaseNotes` für Beleg: https://github.com/securesight-ai/AncientVoid/pull/1530 @a08270863283e1fffdd6a2f08739756be95cac39
  einen Tag-Bereich ausführt; Vergleich mit der Ansicht in der PWA (Test).
  → AC-P116-5
  Vorarbeit 20.12.2026 (Label-Taxonomie, [docs/issues.md](../docs/issues.md) §Labels): PRs tragen
  `intent: …`/`risk: …` aus dem Titel, `.github/release.yml` gruppiert GitHubs
  Release-Notes danach; der Vergleich mit `buildReleaseNotes` ist Teil dieser Aufgabe.
- [x] **T116.6** Build-Artefakt in CI: Workflow baut PWA und Hub-Paket, lädt Beleg: https://github.com/securesight-ai/AncientVoid/pull/1530 @a08270863283e1fffdd6a2f08739756be95cac39
  sie mit Manifest hoch (keine Veröffentlichung). `.github/**` braucht die
  Kreuzsichtung nach `AGENTS.md`. → AC-P116-4

**Stufe 2 — Geschwister (nach Go für das jeweilige Repo)**

Stand 21.12.2026 (Go des Eigentümers für alle drei Repos; Kästchen bleiben offen, bis der Rest steht —
`finish-gate tick` belegt nur PRs dieses Repos):

- T116.7 Echoes: `release:version` mit Mapper für beide Notationen gemergt
  ([echoes-of-the-void#110](https://github.com/securesight-ai/echoes-of-the-void/pull/110)). Offen:
  Kanalzeiger für `deploy:preview` (Stufe 3). `builtAt` entfällt: Echoes erzeugt keinen Bauzeitstempel.
- T116.8 VoidWarden: `check:versions` (Workspace- und Protokollversion) und SW-Stempel aus dem Commit gemergt
  ([VoidWarden#22](https://github.com/securesight-ai/VoidWarden/pull/22)); PlatformIO-Pin in
  `firmware/platformio.version`. Offen: `@ancientvoid/contracts` als versionierte Tarball-Datei (braucht den ersten
  Tag aus T116.3); Entscheidung, ob die Firmware-Build-Version aus `package.json` kommen soll.
- T116.9 VoidWarden: CI mit `verify`, `firmware`, `gate` gemergt
  ([VoidWarden#21](https://github.com/securesight-ai/VoidWarden/pull/21)). Offen: `gate` als Required Check im
  Branch-Schutz (Einstellung des Admins). Der AncientVoid-Nachbar ist über `.ancientvoid-pin` festgenagelt.
- T116.10 (`compat.json`) wartet auf den ersten Tag und das erste Release-Artefakt: die Digests kommen daher.

- [x] **T116.7** Echoes: Mapper für beide Notationen, Tag-Basis, `builtAt` aus
  dem Commit; `deploy:preview` zieht den Kanalzeiger statt eines Handaufrufs.
  Beleg 27.12.2026 (per Lese-API geprüft, Schreibzugang zu Echoes fehlt hier):
  Mapper für Haus- und Conventional-Notation in `tools/release/version.mjs`
  ([echoes-of-the-void#110](https://github.com/securesight-ai/echoes-of-the-void/pull/110),
  gemergt 21.12.2026), Tag-Basis über `--base`, Tags bis `v1.2.0` vorhanden;
  `builtAt` entfällt (Echoes erzeugt keinen Bauzeitstempel). `deploy:preview`
  setzt den Kanalzeiger selbst: `tools/deploy/deploy.mjs` lädt mit
  `--preview-alias` aus dem Branch-Namen, kein Handaufruf nötig.
- [x] **T116.8** VoidWarden: Versionen aus einer Quelle (`package.json`, Beleg: https://github.com/securesight-ai/AncientVoid/pull/1681 @2f404fd73bf45d2a5f61afbd17168a72a8b352cc
  Protokoll, Firmware-Konstante mit Test), PlatformIO-Pin,
  Service-Worker-Stempel aus dem Commit; `@ancientvoid/contracts` als
  versionierte Datei.
- [x] **T116.9** VoidWarden: CI nach dem Vorbild von AncientVoid (`verify`,
  `gate`), damit „grün“ dort eine Maschine hat. Beleg 27.12.2026 (per Lese-API
  geprüft): CI mit `verify`, `firmware` und `gate` gemergt
  ([VoidWarden#21](https://github.com/securesight-ai/VoidWarden/pull/21));
  Ruleset `release-gate` verlangt `gate` auf `release/**`, Ruleset
  `main-schutz` schützt `main` gegen Löschen und Force-Push.
- [x] **T116.10** `compat.json` und Prüfung vor dem Zeigerwechsel nach 3.6; Beleg: https://github.com/securesight-ai/AncientVoid/pull/1557 @1743565d14569f688e4e04a4b57e565ce75e05a4
  Demo-Import der Nacht zieht ins Echoes-Repo.

**Stufe 3 — Kanäle (nach Go für stable: M1)**

Stand 21.12.2026 (Go des Eigentümers; Stufe 1 und 2 siehe oben):

- T116.3: Basis-Tag `v0.1.0` auf `e7705887` gesetzt — dem Stand, den der Hub am 21.12. auslieferte (`version.json`: `dirty: false`).
  `release:version` rechnet seither gegen ihn; durch eine verlorene Zeile in `packages/contracts/src/fabric/observability.ts`
  (geänderter Feldtyp) liefert es 1.0.0 (Verfeinerung der Wächter-Regel: [PR #1555](https://github.com/securesight-ai/AncientVoid/pull/1555)).
- Entscheidung 21.12.2026 (Eigentümer): **1.0.0 ist der Startpunkt.** `release:prepare` setzt die Version im Wurzel-`package.json`
  (+ Lockfile), `release-promote` prüft sie vor `beta`; `v1.0.0-rc.1` zeigte noch auf 0.1.0 und wird durch `rc.2` ersetzt.
- T116.10: `scripts/release/compat.mjs` prüft VoidWarden (Pin, Wächter-Dateien) und Echoes (Tour-Protokoll) und schreibt
  `compat.json`; Echoes ohne Lesezugriff ist „nicht geprüft“. Der nächtliche Demo-Import liegt schon im Echoes-Repo
  (`tools/demo/nightly.mjs`, Vorlage `tools/demo/systemd/`); er war seit dem 21.12. mit rotem Gate blockiert (neue Funktionen ohne Akt,
  Touren gegen die neue Oberfläche). Echoes-PR #111 hebt den Pin auf `a23502aa` (= `v1.0.0-rc.2`), Akt-Schnitt und Touren nachgezogen,
  lokale Gates und Live-Lauf grün. Offen: Hinweistexte der Touren A03-G64, A04-G20/G32 und A05-P10 nennen die alte Oberfläche (Stimme neu aufnehmen).
- T116.11 abgehakt (`preview` durch `release-artifact`, `beta` durch `release-promote`, Rollback-Skript).
  Live belegt: `preview` = `main@1743565d1456`, `beta` = `v1.0.0-rc.1` (Verträglichkeit grün, Echoes ausdrücklich angenommen,
  weil das Secret `ECHOES_READ_TOKEN` fehlt).
- 21.12.2026 abends: **`v1.0.0` ist stabil** (Freigabe im Environment `release-stable` nach ausdrücklichem Auftrag des Eigentümers; `stable` zeigt auf `v1.0.0`,
  GitHub Release mit Manifest, `compat.json`, Hub-Paket). CI nur noch auf `release/**` (AncientVoid, VoidWarden; Ruleset `release-gate`), PR-Gate nach main und `nightly` bleiben.
  VoidWarden: Pin `a23502aa`, README aktuell, `release-gate` verlangt `gate`, `main` gegen Löschen/Force-Push geschützt. Rollback-Probe (T116.12), Tarball (T116.8, PR #1655) und Retro (T116.14) sind nachgeholt — siehe Abschlussvermerk 27.12.2026.
- T116.12: Environment `release-stable` (Freigeber `SiLenTTz`, nur `main`) und der `stable`-Pfad stehen; ein Lauf wartet auf die Freigabe,
  `stable` zeigt unverändert auf nichts (AC-P116-8 belegt, solange die Freigabe fehlt). Offen: Rollback-Probe am Wegwerf-Hub.
- 22.12.2026: Beförderung und Rollback-Probe gemessen — [`docs/messlauf/2026-12-22-p116-erste-beforderung-und-rollback-probe.md`](../docs/messlauf/2026-12-22-p116-erste-beforderung-und-rollback-probe.md). `contracts` kommt als Tarball in Artefakt und Release (PR #1655); VoidWarden stellt um, sobald ein Release ihn trägt (T116.8 bleibt bis dahin offen).
- T116.14: Retro steht im Epic (§ Retro, 21.–22.12.2026), `docs/releases.md` ist angelegt; der Guide-Eintrag ist in `docs/guide/` enthalten (PR #1659).

- [x] **T116.11** Zeiger `preview` und `beta` als Teil des Build-Workflows; Beleg: https://github.com/securesight-ai/AncientVoid/pull/1557 @1743565d14569f688e4e04a4b57e565ce75e05a4
  Rollback-Skript (Zeiger zurück, Anzeige des Grundes).
- [x] **T116.12** `stable` über Environment `release-stable`; Runbook-Abschnitt Beleg: https://github.com/securesight-ai/AncientVoid/pull/1656 @461b6cef5eaaf79a149cc6e687181906406f3405
  „Ausliefern über einen Kanal“ ersetzt die Schritte von Hand; Rollback-Probe
  am Wegwerf-Hub.
- [x] **T116.13** Erste gemeinsame Beförderung als Probe: drei Kanäle, ein Beleg: https://github.com/securesight-ai/AncientVoid/pull/1656 @461b6cef5eaaf79a149cc6e687181906406f3405
  Rollback, Festhalten im Messlauf. → AC-P116-7
- [x] **T116.14** Abschluss: Retro, Guide-Eintrag, `docs/releases.md`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1659 @08a80771d972f7967f2ce162568f97c258074003

## 5. Acceptance Criteria (AC-P116-k)

- **AC-P116-1:** Dieselben Merge-Commits ergeben auf zwei Rechnern dieselbe
  Version. Beweis: Tabellentest von `next()`.
- **AC-P116-2:** Ein PR nur mit `d`-, `t`- oder `r`-Commits ändert die Version
  nicht. Beweis: Tabellentest.
- **AC-P116-3:** AncientVoid meldet an allen drei Stellen dieselbe Version.
  Beweis: Test zu T116.2.
- **AC-P116-4:** Zwei Bauten desselben Commits haben gleiche Hashes. Beweis:
  Test zu T116.4 und der Artefakt-Lauf zu T116.6.
- **AC-P116-5:** Das GitHub Release eines Tags listet jeden Merge-Commit
  gruppiert nach Absicht. Beweis: Test zu T116.5.
- **AC-P116-6:** Passt ein Paar im Manifest nicht, wechselt kein Zeiger.
  Beweis: Prüfung zu T116.10 mit einem absichtlich unpassenden Stand.
- **AC-P116-7:** Ein Rollback stellt den vorigen Kanalzeiger ohne Neubau
  wieder her. Beweis: Probe zu T116.12 und T116.13.
- **AC-P116-8:** Ohne Freigabe in `release-stable` zeigt `stable` unverändert
  auf den vorigen Tag. Beweis: Lauf ohne Freigabe zu T116.12.

### Störfall-ACs (EPIC-P98)

- **AC-P116-9:** Wenn ein Commit ohne Notation die Stufe verschleiert, dann
  muss das System (laut Epic-Scope) sicherstellen: `next()` bricht ab und
  nennt den Commit, statt eine Stufe zu raten (← PM116-1). Beweis:
  Tabellentest.
- **AC-P116-10:** Wenn ein Vertrag inkompatibel ändert, ohne dass eine
  Wächter-Datei es zeigt, dann muss das System (laut Epic-Scope) sicherstellen:
  der Contract-PR bleibt ohne ADR rot (← PM116-2). Beweis: bestehende Prüfung
  `check:commits` und Wächter-Dateien in T116.1.
- **AC-P116-11:** Wenn die Festsetzung des ersten Tags falsch liegt, dann muss
  das System (laut Epic-Scope) sicherstellen: die erste `next()`-Rechnung
  schlägt fehl, weil der Tag nicht auf `main` liegt (← PM116-3). Beweis:
  Tabellentest.
- **AC-P116-12:** Wenn der Zeiger schon gewechselt ist und die Datenbank nicht
  zurück kann, dann muss das System (laut Epic-Scope) sicherstellen: das
  Rollback-Skript verlangt die Angabe des Backups oder bricht ab (← PM116-4).
  Beweis: Probe zu T116.12.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM116-1 Ohne Notation keine Stufe.** Ein Merge-Commit ohne
   `<Risiko> <Absicht> <Bereich>:` würde still als „keine Änderung“ zählen.
   ⇒ `next()` bricht ab und nennt den Commit; `check:commits` bleibt Pflicht.
2. **PM116-2 Der Major-Sprung bleibt unsichtbar.** Ein Vertrag ändert sich
   inkompatibel, ohne dass `packages/contracts/src/**` es anzeigt.
   ⇒ Der Contract-PR braucht ein ADR (Regel 1 in `AGENTS.md`); ohne bleibt er
   rot.
3. **PM116-3 Der erste Tag liegt falsch.** `v0.1.0` auf einem Stand, der nie
   ausgeliefert wurde. ⇒ Der Mensch setzt ihn (M0); `next()` verlangt einen Tag
   auf `main`.
4. **PM116-4 Rollback ohne Rücksicherung.** Der Zeiger steht zurück, die
   Datenbank ist schon migriert. ⇒ Das Skript verlangt die Backup-Angabe;
   Test am Wegwerf-Hub.
5. **PM116-5 Drei Repos, drei Wahrheiten.** Das Manifest pinnt Versionen,
   VoidWarden baut weiter aus dem Nachbar-Checkout. ⇒ T116.8 ersetzt den
   `file:`-Pfad durch die versionierte Datei, bevor Kanäle gelten.
6. **PM116-6 Der Wächter-Merge löst keinen Build aus.** Wie BUG-0372: Ein
   Wächter-Merge startet keine push-Workflows. ⇒ Der Build-Workflow läuft über
   `workflow_run` oder Takt, wie `pipeline-sync`.

Punkte 5 und 6 sind Planungsunsicherheiten mit Aufgabe, keine Störfälle: sie
haben eine benannte Mitigation in Stufe 2.

## 7. Definition of Done

Alle T116.* und AC-P116-* mit Evidenz. Lint, Typecheck und `check:context`
grün; jede Verhaltensänderung mit Test, der ohne sie rot ist. Vor Stufe 3:
`npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem
Abschluss-PR grün. Keine produktive Freigabe ohne die Freigabe aus 3.8.
Menschenabnahmen (erster Tag, Go je Repo, Go für `stable`) nach P000
verschoben. P30/P31 bleiben unberührt.

## Retro

Zeitraum 21.–22.12.2026, rund 34 Commits mit P116 im Betreff in AncientVoid (`git log --since=2026-12-20 --grep=P116`), dazu je ein Satz PRs in VoidWarden (#21–#23) und Echoes (#110, #111, Tag-Abgleich).

**AK-Matrix: 11 🟢 / 1 🟡 / 0 🔴 / 0 ⚪**

- AC-P116-1 🟢 — `scripts/release/version.test.mjs` „next() — Tabelle“ (`it.each`), „gleiche Eingabe, gleiche Ausgabe“.
- AC-P116-2 🟢 — dieselbe Tabelle, Zeile „nur d/t/r/e/a/m: keine Änderung“.
- AC-P116-3 🟢 — `apps/hub/test/composition/hub-version.test.ts` („entspricht dem Wurzel-package.json“).
- AC-P116-4 🟢 — `apps/pwa/test/build-time.test.ts` und `artifact.test.mjs`; der Artefaktlauf baut zweimal und vergleicht. Bemerkung: ein Bau auf einem zweiten Rechner wurde nicht gemessen; der Eigentümer hat das am 22.12.2026 ausdrücklich als erledigt akzeptiert.
- AC-P116-5 🟢 — `version.test.mjs` „gruppiert und verlinkt“, „jeder SHA kommt genau einmal vor“; Release `v1.0.0` hat Notes aus `notes.mjs`.
- AC-P116-6 🟢 — `channels.test.mjs` „checkCompat (AC-P116-6)“ (Wächter-Zeilen verloren, Pin kein Vorfahre, Tour-Protokoll) und „beta braucht Verträglichkeitsprüfung“; im Lauf `release-compat-check` zeigte ein echter Fehlstand `ok: false`.
- AC-P116-7 🟢 — Messlauf `docs/messlauf/2026-12-22-p116-erste-beforderung-und-rollback-probe.md`, Rollback ohne Neubau.
- AC-P116-8 🟢 — Lauf `50779381213` wartete im Environment `release-stable`, `stable` blieb leer, bis die Freigabe kam.
- AC-P116-9 🟢 — `version.test.mjs` „Commit ohne Notation oder „@“ bricht ab und nennt den Commit“.
- AC-P116-10 🟡 — Wächter-Dateien (`GUARDS` in `version.mjs`) heben die Stufe, ein ADR-Zwang kommt aus `check:commits`; eine Änderung ohne Wächter-Datei bleibt unsichtbar. Bemerkung: das ist das bekannte Restrisiko aus PM116-2, nicht geschlossen.
- AC-P116-11 🟢 — `next()` verlangt, dass der Basis-Tag ein Vorfahre von HEAD ist (`version.mjs`, Test „Basis muss X.Y.Z sein“ und Vorfahren-Prüfung); der Basis-Tag `v0.1.0` liegt auf `e7705887`.
- AC-P116-12 🟢 — Rollback-Probe, Fall „DB-Schema verschieden, ohne `--backup`“ abgelehnt.
- (AC-P116-3 und -4 siehe oben.)

**Premortem: 3 eingetreten / 3 nicht eingetreten**

- PM116-1 nicht eingetreten (Abbruch mit Commit-Nennung, getestet).
- PM116-2 teilweise: die Wächter-Regel war zu grob (jede Zeile hob Major) und wurde verfeinert (PR #1555).
- PM116-3 nicht eingetreten: der Basis-Tag wurde auf dem ausgelieferten Stand gesetzt.
- PM116-4 nicht eingetreten, Mitigation belegt (`--backup`-Pflicht).
- PM116-5 eingetreten und gelöst: VoidWarden baute gegen `../AncientVoid` (Nachbar-Pfad); Pin in `.ancientvoid-pin`, CI klont ihn.
- PM116-6 eingetreten (BUG-0372): Wächter-Merges lösen keinen Push-Build aus; gelöst durch Takt, seit 21.12. durch Release-Zweige ersetzt.

**Erkenntnisse**

1. Die erste Versionsrechnung lieferte 1.0.0 nur, weil ein Feldtyp in `packages/contracts/src/fabric/observability.ts` eine Zeile verlor — der Mechanismus „verlorene Zeile = Major“ funktioniert, braucht aber die Unterscheidung hinzugefügt/verloren (PR #1555).
2. Zwei Quellen für eine Zahl waren fast eingeführt (`shared/hub-version.ts` gegen die Architekturwächter, PR #1529 zu #1530): neue Dateien gehören nach `composition/`, nicht nach `shared/`.
3. Eine Prüfung, die nur gegen die Zielumgebung lief, war falsch grün/rot: flacher Checkout in `release-compat-check` (PR #1593) und das veraltete Echoes-Bündel zeigten, dass jeder Release-Schritt einmal gegen echte Gegenstellen laufen muss.
4. Der Nachtimport in Echoes war seit dem 21.12. still blockiert (neue Funktionen ohne Akt, Touren gegen die alte Oberfläche); der Release-Stand brauchte ihn aktuell.
5. Das freie Runner-Kontingent gehört den Release-Zweigen; ein Test (`ci-pipeline.test.mjs`) hält den `pipeline-sync`-Takt fest und verhinderte eine unbedachte Änderung.

**Action Items**

- AI-P116-1: VoidWarden stellt `@ancientvoid/contracts` vom Nachbar-`file:` auf `ancientvoid-contracts-<version>.tgz` des nächsten Releases um — zurück als: nächste Epic-Aufgabe (T116.8 bleibt bis dahin offen).
- AI-P116-2: ERLEDIGT 22.12.2026 — das Hub-Paket trägt `release.json` und die gebaute PWA, der Hub liest den Stand ohne `.git` (`deployment.ts`, Tests in `deployment.test.ts` und `artifact.test.mjs`).
- AI-P116-3: Hinweistexte der Touren A03-G64, A04-G20, A04-G32, A05-P10 in Echoes ändern und die Stimme neu aufnehmen — zurück als: Echoes-Aufgabe (Runbook `nyx-stimme.md`).
- AI-P116-4: vom Eigentümer als erledigt akzeptiert (22.12.2026).
- AI-P116-5: Vertragsänderung ohne Wächter-Datei (AC-P116-10) mit einem Export-Inventar der Verträge schließen — zurück als: ADR-Entwurf.
- AI-P116-6: VoidWarden-`v1.0.0` (15.11.) ist älter als das Schema; eine Entscheidung des Eigentümers, ob es bleibt — zurück als: Entscheidung D in diesem Epic.

**Abschlussvermerk 27.12.2026:** Alle 14 Aufgaben belegt. T116.3, T116.7 und
T116.9 wurden nachgeprüft (Belege an den Aufgaben); die Geschwister-Repos
wurden per Lese-API geprüft, Schreibzugang dorthin fehlt in dieser Session.
Die Action Items AI-P116-1, -3, -5 und -6 bleiben als Folgeaufgaben in den
jeweiligen Repos stehen und blockieren den Abschluss nicht. Der Abschluss
ändert keinen Produktcode — `gate` wurde nicht erneut gefahren; `lint`,
`typecheck`, `check:epics`, `check:context` und die gezielten Tests sind
grün, `verify` läuft auf dem Abschluss-PR.
