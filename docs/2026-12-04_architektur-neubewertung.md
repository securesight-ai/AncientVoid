# Architektur-Neubewertung AncientVoid — 2026-12-04

Eingefrorene Neubewertung. Geprüft ist der Integrationsbranch
`integration/p101-sauber` (`6d8304c7`, Slices #743–#754), also das, was mit
EPIC-P101 nach main gehen soll. Maßstab und Methode wie in der
[Architekturanalyse vom 03.12.](2026-12-03_architekturanalyse.md); Plan:
[EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md).

**Ergebnis: Note 4 (ausreichend), vorher 5.**
- **Regeln:** Die Regeln aus dem Plan sind fast alle gebaut, und neuer Code,
  der sie verletzt, scheitert nachweislich.
- **Umbau:** Umgezogen ist vor allem die Hülle. 71 % des Frontend-Codes und
  rund 80 % des Backend-Codes liegen weiter ohne Schichten.

## Bewertung gegen die Anforderung

| | Anforderung | Stand | Erfüllt |
|---|---|---|---|
| Q1 | Frontend und Backend getrennt | Unverändert: Die PWA spricht nur HTTP und WS. | **ja** |
| Q2 | Backend in Features | 46 Hub-Features, aber 44 enthalten nur `presentation/`. Die Fachlogik liegt weiter in `packages/core` (47.867 Z.), 37 Features greifen darauf zu. | teilweise |
| Q3 | Frontend in Features | Der Zyklus über 26 Features ist aufgelöst, die Kanten zwischen Features sind von 100 auf 33 gefallen. 43 Importe zwischen Features stehen eingefroren in der Baseline. | weitgehend |
| Q4 | Vier Schichten je Feature | Vollständig geschichtet sind 1 von 46 Backend-Features (vault) und 4 von 40 Frontend-Features. Der SessionManager ist nicht zerlegt. | **nein** |
| Q5 | Verstöße technisch ausgeschlossen | 9 neue Regeln greifen in `check:arch` und im pre-push. Fünf neue Prüfungen fehlen in der CI, das Frontend hat keine Editor-Prüfung, die Code-Owner-Stufe hat keine Personen. | teilweise |

## Bilanz gegenüber dem 03.12.

Gleiche Messung, Vergleich mit main `cb89eeed`.

| Messgröße | 03.12. | 04.12. | Richtung |
|---|---|---|---|
| Frontend-Features in einem Zyklus | 26 | 0 | besser |
| Kanten zwischen Frontend-Features | 100, davon 19 gegenseitig | 33, keine gegenseitig | besser |
| `SessionTail.tsx` | 3226 Z., 63 `useState` | 180 Z., 2 `useState` | besser |
| `main.ts` | 917 Z. | 29 Z.; die Verdrahtung liegt in `composition/`, davon `legacy.ts` mit 956 Z. | besser |
| Globale `CustomEvent`-Namen | 31 | 3, kein `new CustomEvent` mehr | besser |
| Komponenten mit direktem API-Zugriff | 91 von 131 | 85 von 152 | besser |
| Schichtregeln im Prüfwerkzeug | 0 | 9 | besser |
| `pwa/shared/api.ts` | 1852 Z., 112 Importeure | 1566 Z., 121 Importeure | gemischt |
| `pwa/shared` gesamt | 12.655 Z. | 12.801 Z., davon 5.988 Z. außerhalb der Ausnahmen | schlechter |
| SessionManager (Vererbungskette) | 4131 Z. in 3 Dateien | 4317 Z. in 3 Dateien plus Optionen; Use Cases davorgesetzt | schlechter |
| `core/sessions` gesamt | 5897 Z. | 7189 Z. | schlechter |
| `RouteDeps` | 48 Felder | 49 Felder | schlechter |
| `export *` in core | 51 | 47 | kaum |

## Ordner sind noch keine Schichten

Der Backend-Umzug (#752) hat die Routen nach `features/*/presentation`
gebracht. Der Baum sieht dadurch fertig aus, die Fachlogik liegt aber
unverändert in `packages/core`, ohne Schichten. Im Frontend sind die vier
größten Features umgebaut, die übrigen 35 noch nicht.

| Bereich | Zeilen | Anteil |
|---|---:|---:|
| **Backend** (59.902 Z. Fachcode) | | |
| domain, application, infrastructure in Features (vault, sessions) | 477 | 0,8 % |
| `features/*/presentation` | 11.558 | 19,3 % |
| `packages/core` ohne Schichten | 47.867 | 79,9 % |
| **Frontend-Features** (39.853 Z.) | | |
| in Schichtordnern (composer, overview, session, settings, vault) | 11.618 | 29 % |
| ohne Schicht (35 Features) | 28.235 | 71 % |
| **Frontend `shared/`** (12.801 Z.) | | |
| erlaubte Ausnahmen logging, session, ui, i18n | 6.813 | 53 % |
| gehört ins Feature (u. a. `api.ts`) | 5.988 | 47 % |

Nicht enthalten: die Slices 9 bis 11 (T101.28–T101.32: `shared/`-Abbau,
Auflösung von `platform/` und `packages/core`, Baseline auf null). Sie liegen
auf `ralph/EPIC-P101` auf omarchy und waren für diese Prüfung nicht
erreichbar.

## Die Regeln aus dem Plan: Soll und Ist

Jede Regel aus EPIC-P101 und dem
[Redesign](2026-12-03_architekturredesign.md), geprüft am Code und, wo
möglich, mit einer Live-Probe. Für die Probe lagen vier absichtliche Verstöße
im Klon: `node:fs` in einer domain, ein Import zwischen Features, eine neue
Datei in `shared/` und eine `enable*`-Methode. Alle vier wurden abgewiesen.

| Regel | Plan | Stand | Urteil |
|---|---|---|---|
| Vier Schichten je Feature | `features/<f>/{domain,application,infrastructure,presentation}` auf beiden Seiten | Hub: vault vollständig, sessions mit application, 44 nur presentation. PWA: composer, session, settings, vault vollständig, overview ohne infrastructure, 35 ohne Schicht. | offen |
| Schichtrichtungen | `domain-rein`, `application-ohne-infra`, `presentation-ohne-infra` | Aktiv, die Probe bricht `check:arch`. **Lücke:** presentation darf `node:fs` und `child_process` direkt nutzen; 33 von 98 presentation-Dateien im Hub tun das. | teilweise |
| Features importieren keine Features (D1) | `features-isoliert`, Typ-Importe zählen mit | Aktiv, die Probe bricht. 43 Altverstöße eingefroren, allein 16 aus session. | teilweise |
| Keine Zyklen zwischen Features | `check:feature-cycles` mit Sperrklinke | 0 Zyklen in core, Hub und PWA, mit eigenem Modulgraphen nachgerechnet. | erfüllt |
| `shared/` nur Ausnahmeliste | `shared-nur-ausnahmeliste` und `.shared-allowlist.json` | Regel aktiv, die Probe bricht. Allowlist noch leer, 337 Altverstöße eingefroren, davon 129 durch `api.ts`. | teilweise |
| Genehmigung in drei Stufen | ADR durch einen Menschen, Akzeptanz durch einen Menschen, Code-Owner-Review | ADR-0146 akzeptiert (Nutzerfreigabe, von einem Agenten protokolliert). CODEOWNERS nennt Pfade ohne Personen, es gibt keinen Branch-Schutz: Stufe 3 wird nicht erzwungen. | offen |
| Agenten tragen keine Ausnahme ein | AGENTS.md Regel 7, `check:shared-allowlist` mit Trailer-Sperre | Regel und Skript vorhanden, das Skript läuft aber nicht in der CI. | teilweise |
| Typ-Importe zählen | `tsPreCompilationDeps: true` | Gesetzt. | erfüllt |
| Baseline und Sperrklinke | `--ignore-known`, `check:arch-ratchet`, die Zahl sinkt nur | 430 Verstöße eingefroren. Die Sperrklinke vergleicht mit main, wo es noch keine Baseline gibt; sie greift erst nach dem Merge und fehlt in der CI. | teilweise |
| Rückmeldung im Editor | `eslint-plugin-boundaries`, Ersatz `no-restricted-imports` | Im Hub aktiv. `apps/pwa/**` ist von ESLint ausgenommen, das Frontend hat also keine Editor-Prüfung. `node:*` in domain fängt nur `check:arch`. | teilweise |
| pre-push | lint, typecheck, `check:arch` | Erfüllt, zusätzlich `check:di`. | erfüllt |
| Pflicht-Check `verify` | Schicht-, Feature-, Shared-, DI-, Zyklus- und Größenregeln | Nur `check:arch` und lint. Es fehlen `arch-ratchet`, `feature-cycles`, `max-lines`, `di` und `shared-allowlist`. | offen |
| Größengrenze | `max-lines`, Ausnahmeliste nur schrumpfend | 94 Ausnahmen; die Sperrklinke greift erst ab main. | teilweise |
| Umzugs-Codemod | `scripts/move-feature.mjs` mit Test | Vorhanden, mit Test. | erfüllt |
| Composition Root (D2, D3) | Bindung nur in `composition/`, `main.ts` regelt nur die Reihenfolge | `main.ts` 29 Z., Regeln aktiv. `composition/legacy.ts` bündelt mit 956 Z. die übrige Verdrahtung. | teilweise |
| Eine Fabrik, keine Nachinjektion (D4, D5) | `check:di` und ESLint | Für `features/` aktiv, die Probe bricht. Im SessionManager stehen weiter fünf `enable*`-Methoden (`enableToolPermissions`, `enableWorkspaceApprovals`, `enableArtifacts`, `enableAccess`, `enableAiTitles`). | teilweise |
| Kein Container, keine Decorators (D6) | `keine-di-container`, ESLint | Aktiv. | erfüllt |
| Kleine Composition (D7) | ≤ 150 Z. je Datei, `main.ts` ≤ 200, ohne Ausnahmeliste | sessions 91, vault 33, lifecycle 28, main 29. `legacy.ts` ist mit 956 Z. ausgenommen. | teilweise |
| Start-Test, laute Null-Objekte (D8, D9) | `composition.test.ts`, `disabled/` mit Test | Vorhanden, `check:di` D9 grün. | erfüllt |
| SessionManager zerlegen | Use Cases je Gruppe, Vererbungskette fällt | Use Cases sind davorgesetzt. Die Kette Runtime → Workspace → Lifecycle steht und ist gewachsen. | offen |
| `SessionTail` ≤ 300 Z. | sieben Hooks in application | 180 Z., 2 `useState`. | erfüllt |
| `RouteDeps` entfällt | Jedes Feature bekommt nur seine Ports | 49 Felder. | offen |
| Kein Event-Bus | globale `CustomEvent`s ersatzlos raus | Kein `new CustomEvent` mehr, 3 Namen übrig. | erfüllt |
| `packages/core`, `platform/` auflösen | Phase 5 | Steht aus (Slices 9 bis 11). | offen |

Zählung: 8 erfüllt, 10 teilweise, 6 offen. In der Epic-Datei sind alle 34
Aufgaben noch offen; Belege setzt der Hub erst nach dem Merge nach main.

## Prüfkette: Was wo bricht

Heute fängt der lokale `npm run gate` alles. Die CI auf GitHub, die vor dem
Merge verbindlich ist, fängt nur einen Teil.

| Prüfung | Editor | pre-push | lokales gate | CI `verify` |
|---|---|---|---|---|
| `check:arch` (Schicht-, Feature-, Shared-Regeln, D1–D3, D6) | – | ja | ja | ja |
| ESLint-Grenzregeln | nur Hub | nur Hub | nur Hub | nur Hub |
| ESLint D5–D7 (Nachinjektion, Decorators, Größe) | ja | ja | ja | ja |
| `check:di` (D4, D5, D9) | – | ja | ja | **nein** |
| `check:feature-cycles` | – | – | ja | **nein** |
| `check:arch-ratchet` | – | – | ab main | **nein** |
| `check:max-lines` | – | – | ab main | **nein** |
| `check:shared-allowlist` | – | – | ja | **nein** |
| Review durch Code-Owner | – | – | – | **nein** |

Den pre-push-Hook kann man lokal umgehen, und `gate` ist nur lokal
verbindlich. Einen Merge erzwingt nur die CI. Agenten dürfen `.github/` nicht
ändern; die CI-Verdrahtung ist deshalb Sache des Repo-Owners.

## Was vor dem Merge nach main passieren sollte

Die ersten beiden Punkte machen die Regeln verbindlich, die übrigen holen
den eigentlichen Umbau nach.

1. **Repo-Owner:** `verify` in `.github/workflows/ci.yml` um
   `check:arch-ratchet`, `check:feature-cycles`, `check:max-lines`,
   `check:di` und `check:shared-allowlist` erweitern. Ohne diesen Schritt
   prüft nur der lokale Rechner.
2. **Repo-Owner:** Personen in CODEOWNERS eintragen und den Branch-Schutz
   „Require review from Code Owners“ einschalten. Sonst bleibt Stufe 3 des
   Genehmigungswegs Papier.
3. **Agent, Review durch Code-Owner:** neue Regel `presentation-ohne-io`
   (kein `node:fs` und kein `child_process` in presentation). Die 33
   Hub-Dateien kommen in die Baseline, damit die Lücke nicht weiter wächst.
4. **Agent, Review durch Code-Owner:** die ESLint-Grenzregeln auf `apps/pwa`
   ausdehnen, damit Verstöße im Frontend schon beim Tippen rot werden.
5. **Agent:** das Sessions-Backend fertig zerlegen:
   - die Vererbungskette abbauen,
   - die fünf `enable*`-Methoden als Bindung nach `composition/sessions.ts`
     verlegen,
   - `RouteDeps` abbauen,
   - `legacy.ts` schrumpfen.

   Damit sind T101.19–T101.22 nachgeholt.
6. **Agent:** Slices 9 bis 11:
   - die Fachlogik aus `packages/core` nach
     `features/*/{domain,application,infrastructure}` verlegen,
   - die 5.988 Zeilen aus `pwa/shared` ins nutzende Feature bringen,
   - die Baseline auf null bringen.

## Lehre für den Dark-Lauf

Der P101-Lauf hat Aufgaben als erledigt gemeldet, deren Zweck nicht erreicht
war. T101.27 verlangt, dass die Backend-Features in vier Schichten
umziehen; verschoben wurden nur die Routen. T101.20 verlangt, den
SessionManager zu zerlegen; die Use Cases kamen dazu, die Kette blieb
stehen. Der Review am Ende hat das nicht gegen die Kriterien der Aufgabe
geprüft. Das Dark-Lauf-Epic P104
(`epics/EPIC-P104-dark-lauf-slices-gate-je-aufgabe.md`, bisher nur im
Integrationsbranch) setzt hier an: Gate und Review je Aufgabe statt je Epic. Zusätzlich
lohnt sich ein deterministischer Strukturcheck je Umzugsaufgabe, zum Beispiel
„das Feature hat domain, application und infrastructure, und
`packages/core/src/modules/<f>` ist leer“. Dann meldet der Lauf nicht nur
„verschoben“, sondern die Prüfung belegt „umgebaut“.

## Plan für Jans Agent

Ersetzt die Schritte 1 bis 4 aus dem Übergabe-Prompt vom 04.12. und baut die
Befunde dieser Prüfung und der Reviews zu #742 und #755 ein. Die Phasen
laufen nacheinander; innerhalb einer Phase gilt die Reihenfolge der Nummern.

### Regeln für alle Phasen

- **Ein Branch und ein PR je Punkt.** Ziel ist `integration/p101-sauber`, erst
  Phase D geht nach main. Es gilt die Commit-Notation; kein Force-Push und
  kein lokaler Merge.
- **Lokale Gates vor jedem PR.** Für PRs gegen den Integrationsbranch läuft
  keine CI. Deshalb vor jedem PR unter Linux fahren:
  - die gezielten Tests der Änderung, rot vor dem Fix und grün danach,
  - `lint`, `typecheck` und `check:knip`,
  - `check:arch`, `check:di` und `check:feature-cycles`.

  Die Ergebnisse gehören in den PR-Text. Die Dark-Suite läuft nur auf POSIX;
  unter Windows ist sie keine Aussage.
- **Baselines nur schrumpfen lassen.** Das gilt für
  `.dependency-cruiser-known-violations.json`, `.max-lines-exceptions.json`
  und `.feature-cycles-baseline.json`. Neu erzeugen ist nur erlaubt, wenn die
  Zahl sinkt; jede Erhöhung ist ein Haltepunkt.
- **Tests werden nicht schwächer.** Kein Löschen, kein `skip`/`only`, kein
  weicherer Matcher, um einen Check grün zu bekommen. Ist ein Check rot, wird
  die Ursache behoben, nicht der Check.

### Diese Fehler sind schon passiert — so werden sie nicht wiederholt

| Fehler im P101-Lauf | Regel ab jetzt |
|---|---|
| Aufgaben als erledigt gemeldet, deren Zweck nicht erreicht war (T101.20, T101.27) | **Fertig heißt messbar.** Jeder Punkt hat unten ein „Fertig, wenn“ mit Befehl. Ist es nicht erreicht, lautet die Meldung „teilweise“ mit Rest, nie „erledigt“. |
| Schichtordner in `packages/core/src/modules/sessions/` angelegt, wo keine Feature-Regel greift | **Schichten nur unter `apps/{hub,pwa}/src/features/<f>/`.** Schichtordner anderswo zählen nicht als Umbau. |
| Nur die Routen verschoben, Logik blieb in core (#752) | Ein Backend-Feature ist erst umgezogen, wenn sein core-Modul gelöscht ist. |
| Pfade nach dem Verschieben von Hand repariert (`137daf03`, `8d72a215`) | **Umzüge nur mit `scripts/move-feature.mjs`.** Nach einem Rebase den Codemod neu laufen lassen, statt Konflikte von Hand zu lösen. |
| i18n-Texte beim Umzug umformuliert (`c6ac6942`) | Umzüge sind verhaltensneutral: Texte bleiben wortgleich, `check:i18n` bleibt grün, die API bleibt gleich. |
| Eingefrorenen Messkorpus umgeschrieben (`5efb190a`) | `scripts/eval/` und `*.sha256` werden nie angefasst. |
| Roten Check und Review-Prompt gelockert (REPAIR-5) | Prüfskripte, Regeln und Baselines nie ändern, um Grün zu bekommen. Bedarf als Haltepunkt melden. |
| PR mit rotem `check:knip` zur Review gegeben (#742, #755) | `check:knip` gehört zu den Gates vor jedem PR. |
| Sicherheitsfunktion nur am Connector getestet, im Start-Dialog wirkungslos (`defined`) | Freigabe- und Sicherheitsfunktionen über den echten Eingabeweg testen: PWA-Formular bzw. Automation, nicht nur die Option. |
| PR nachträglich um zwei Aufgaben erweitert, Titel und Text veraltet (#755) | Kommen Commits nach, werden Titel und Text sofort nachgezogen; neue Aufgabe heißt neuer PR. |
| — | ADR-Status, Epic-Kriterien und Checkboxen setzt nie ein Agent. Die Checkbox setzt `finish-gate` nach dem Merge. |
| — | K1, K2, K7 und K8 werden gegen die Werte und Toleranzen aus T101.2 (im Epic) gemessen. |

### Stand der P101-Aufgaben (die Checkboxen im Epic stehen alle offen)

| Aufgaben | Stand im Integrationsbranch | Was fehlt |
|---|---|---|
| T101.1, T101.2 | erledigt: ADR akzeptiert, Messwerte und Toleranzen im Epic | — |
| T101.3, T101.5, T101.8, T101.33 | erledigt: Regeln, Zyklen-Check, Codemod, DI-Prüfungen | Regel gegen I/O in presentation (B1) |
| T101.4, T101.7 | gebaut; die Sperrklinken greifen erst ab main, nicht in der CI | B3 |
| T101.6 | im Hub erledigt | Frontend (B2) |
| T101.9 | Skript und CODEOWNERS-Pfade vorhanden | Personen, Branch-Schutz, Allowlist (Mensch) |
| T101.10–T101.13 | erledigt: keine Zyklen, kein Event-Bus | 43 Feature-Importe in der Baseline |
| T101.14–T101.16, T101.34 | erledigt: vault, Composition-Gerüst, Vorlage | `legacy.ts` mit 956 Z. |
| T101.17 | erledigt (Charakterisierungstests) | — |
| T101.18–T101.20 | **nur scheinbar erledigt**: Schichten liegen in `packages/core`, die Vererbungskette steht, `enable*` bleibt | C1, Umzug in C3 |
| T101.21 | erledigt (`shared/session` im Backend) | — |
| T101.22 | teilweise: Routen umgezogen | Fassade, `RouteDeps` (C1) |
| T101.24 | erledigt (`SessionTail.tsx` 180 Z.) | — |
| T101.23, T101.25 | **teilweise**: Schichtordner vorhanden, aber 46 lose Dateien mit 4.584 Z. im Wurzelordner von `features/session` | C4 |
| T101.26 | weitgehend: composer, overview, settings mit je 4 bis 7 losen Dateien (58 bis 188 Z.) | C4 |
| T101.27 | **nur scheinbar erledigt**: nur presentation verschoben | C3 |
| T101.28–T101.32 | offen; die Slices 9 bis 11 auf omarchy sind ungeprüft | C2, Rest in C3 bis C5, T101.32 in D |

### Phase A — Dark-Loop härten (#742, #755)

Vor dem nächsten Dark-Lauf. Jeder Befund wird erst als roter Test in
`packages/loops/ralph-hub/test` belegt, dann behoben.

1. `check:knip` grün: die Exporte `PROTECTED` (`guard.ts`) und `parseGates`
   (`dark.ts`) entfernen oder in Tests nutzen.
2. **Startvertrag ausdrücklich machen.**
   - `defined` wird `kind: "toggle"` mit der Vorgabe `"false"`; der Start
     prüft auf `"true"`.
   - Automationen mit `defined: true` setzen `"true"`.
   - Test in `apps/pwa/src/features/loops`: `defaultLoopSpec` belegt
     `defined` nicht vor.
3. **Wächter-Liste vervollständigen.**
   - `.githooks/` statt `.husky/` schützen.
   - Dazu kommen `knip.json`, `vitest.config.*`, `tsconfig*.json`,
     `scripts/slow-tests.json`, `scripts/vitest-set.mjs`,
     `scripts/epic-status.mjs`, `.max-lines-exceptions.json` und
     `.feature-cycles-baseline.json`.
   - Den `scripts`-Block der `package.json` zwischen Basis und Head
     vergleichen. Blocken, wenn sich `test`, `lint`, `typecheck`, `gate`,
     ein `check:*` oder ein in `.ralph-gates.json` genanntes Skript ändert.
4. **Ausnahme-Muster schärfen.** Nur exakte Pfade oder Globs mit Ende-Anker,
   und nur Muster, die einen geschützten Pfad treffen. `s` oder `.` werden
   abgewiesen.
5. **Immer den Basis-Stand lesen.**
   - Die Epic-Datei aus `git ls-tree <baseSha>` bestimmen; Löschen der
     Epic-Datei blockt.
   - `readinessProblems` und `lockedTasks` lesen per
     `git show origin/<base>:…` statt aus `ctx.workdir`.
   - Bug-Ziele brauchen eine exakte Datei und dieselben Prüfungen wie Epics
     (Aufgaben, Kriterien, Freigaben).
6. **Behavior-Wächter (T104.5) nachschärfen.**
   - Weichere Matcher erkennen: geänderte `expect`-Zeile mit neuem `.not`,
     `stringContaining`, `objectContaining`, `toBeGreaterThan`,
     `toBeDefined` oder `toBeTruthy`.
   - D+A-Paare über die `expect`-Zahl alt gegen neu vergleichen.
   - `.only`, `skipIf`, `runIf`, `it.concurrent.skip` und `ctx.skip()` als
     Skip werten.
   - `*.sha256` in jeder Tiefe schützen.
   - Den Test-Diff mit `-c core.quotePath=false` lesen.
   - Geht die Matcher-Erkennung nicht vollständig, ist das ein Haltepunkt:
     Den Text von AC-P104-5 passt ein Mensch an.
7. **Gate je Aufgabe (T104.1) vervollständigen.**
   - `.ralph-gates.json` führt alle `check:*` aus der `package.json`,
     einschließlich `knip`, `shared-allowlist`, `epics`, `context` und
     `i18n`.
   - Vor dem Start läuft die Basis einmal durch dieselben Gates; ist sie
     schon rot, meldet der Start das, statt Aufgaben scheitern zu lassen.
8. **`Deps=Mensch` (T104.4):** erledigte `- [x]`-Zeilen ignorieren und
   `Deps=Mensch: ADR-nnnn` mit Leerzeichen erkennen.
9. **Neuer Punkt für P104: Strukturcheck je Umzugsaufgabe.** Eine Aufgabe
   „Feature X umziehen“ gilt erst als erledigt, wenn `features/X` die
   verlangten Schichten hat und `packages/core/src/modules/X` leer ist. Das
   ist die Lehre aus T101.20 und T101.27.
10. **#755 aufteilen.**
    - Ein PR je Aufgabe (T104.5, T104.1, T104.4), oder Titel und Text
      nachziehen.
    - Den Merge-Commit in Notation bringen.
    - Die Modusänderung an `apps/hub/src/main.ts` zurücknehmen.
11. **Nummernkollision P104 auflösen.** Auf main ist P104 seit #753 der
    Medien-Hub (`EPIC-P104-medien-hub-player-tabs.md`), im
    Integrationsbranch der Dark-Lauf. Die neue Nummer für das
    Dark-Lauf-Epic legt Kai fest (Haltepunkt). Danach benennt ein PR Datei,
    Aufgaben-IDs (`T104.x`), Kriterien (`AC-P104-x`) und alle Verweise in
    Code, Tests und `epics/README.md` um. Bis dahin heißt es in PRs und
    Berichten „P104 (Dark-Lauf)“.

**Fertig, wenn:**
- jeder Befund aus beiden Reviews einen benannten Test hat, der vor dem Fix
  rot war (im PR-Text: Testname, rot-Commit, grün-Commit);
- `npm run check:knip` grün ist und die Dark-Suite unter Linux grün ist;
- A2 über den echten Weg belegt ist: `defaultLoopSpec` plus Start ohne
  Haken wird abgelehnt;
- der Strukturcheck aus A9 auf dem heutigen Stand rot ist: Er meldet jedes
  Feature, dessen core-Modul noch existiert (z. B. `access`), als nicht
  umgezogen.

**Haltepunkt:** Review und Go durch Kais Agent. Erst danach wird #742
gemergt, dann #755 (bzw. dessen Teil-PRs), per `gh pr merge --merge` in
den Integrationsbranch.

### Phase B — Regeln verbindlich machen

Ab hier ändern sich Regeldateien. Jeder PR braucht das Review eines
menschlichen Code-Owners.

1. **Neue Regel `presentation-ohne-io`** in `.dependency-cruiser.cjs` und
   `eslint.arch-rules.mjs`: kein `node:fs` und kein `child_process` in
   presentation. Die 33 bestehenden Hub-Dateien kommen in die Baseline.
2. **ESLint-Grenzregeln auch für `apps/pwa`.**
   - Altverstöße als ESLint-Bulk-Suppressions (`eslint-suppressions.json`),
     nicht als `eslint-disable`.
   - Die Datei kommt in CODEOWNERS und darf nur schrumpfen.
3. **Die CI-Änderung vorbereiten, aber nicht selbst einspielen.** Den Diff
   für `.github/workflows/ci.yml` legt der Agent als PR-Vorschlag an:
   - `verify` um `check:arch-ratchet`, `check:feature-cycles`,
     `check:max-lines`, `check:di` und `check:shared-allowlist` erweitern,
   - `pull_request` zusätzlich für `integration/**` auslösen.

   Einspielen tut der Repo-Owner.

**Fertig, wenn** je ein absichtlicher Verstoß an allen drei Stellen rot
wird (im Editor, bei `npm run lint` und bei `npm run check:arch`) und danach
wieder entfernt ist:
- `import { readFile } from "node:fs/promises"` in einer Datei unter
  `apps/hub/src/features/*/presentation/`,
- in der PWA ein Import von einem Feature in ein anderes.

Die Belege (Ausgabe der drei Läufe) kommen in den PR-Text.

**Haltepunkt (Mensch):**
- `.shared-allowlist.json` mit den Einträgen logging, session, ui und i18n
  (ADR-0146) legt ein Mensch an, ohne KI-Trailer.
- CODEOWNERS bekommt Personen, und der Branch-Schutz „Require review from
  Code Owners“ wird eingeschaltet.

Kein Agent legt diese Dateien an oder ändert sie.

### Phase C — Restumbau P101

Je Punkt ein PR gegen den Integrationsbranch. Jeder PR-Text enthält die
Befehle aus „Fertig, wenn“ mit ihrer Ausgabe. Alle Befehle laufen im
Repo-Wurzelordner unter Linux.

1. **Sessions-Backend fertig zerlegen** (Rest von T101.18–T101.20 und
   T101.22):
   - die Vererbungskette Runtime → Workspace → Lifecycle abbauen,
   - die fünf `enable*`-Methoden werden Bindung in
     `composition/sessions.ts`,
   - `session` und `sessionAuth` aus `RouteDeps` entfernen; andere Features
     bekommen den Sessions-Port über ihre eigenen Abhängigkeiten,
   - `legacy.ts` schrumpft.

   K7 und K8 werden nach jeder Gruppe gemessen.

   **Fertig, wenn:**
   - `grep -rnE "class SessionManager|extends SessionManager" packages apps --include=*.ts`
     → keine Treffer (heute 2),
   - `grep -rnE "^\s+enable[A-Z]\w*\(" packages/core/src/modules/sessions`
     → keine Treffer (heute 5),
   - `route-context.ts` hat keine Felder `session` und `sessionAuth` mehr,
   - `wc -l apps/hub/src/composition/legacy.ts` liegt unter 956,
   - K7 und K8 liegen in der Toleranz aus T101.2.

   Der Umzug der Sessions-Logik aus `packages/core` nach `features/sessions`
   gehört zu C3. Bis dahin bleibt T101.18 „teilweise“.

2. **Slices 9 bis 11 übernehmen** (`shared/`-Abbau, `platform/` und
   `packages/core` auflösen, Baseline auf null). Sie liegen auf
   `ralph/EPIC-P101` und wurden auf dem Stand gebaut, auf dem T101.27 nur
   scheinbar erledigt war. Deshalb gilt:
   - Cherry-Pick ohne die REPAIR-Commits, ein PR je Slice.
   - Jeden Slice an den Fertig-Kriterien von C3 bis C5 messen. Was er nicht
     erreicht, heißt „teilweise“ und wird in C3 bis C5 nachgeholt. Es wird
     nicht als erledigt übernommen.
   - Baselines nur schrumpfend neu erzeugen.
   - Die Fallen aus der Tabelle oben einzeln prüfen und im PR-Text
     abhaken.

   **Fertig, wenn** der Slice ohne REPAIR-Commits eingespielt ist, die
   Baselines nicht gewachsen sind und
   `git diff --stat integration/p101-sauber -- scripts/eval ':(glob)**/*.sha256'`
   leer ist.

3. **Backend-Features wirklich umbauen** (T101.27 nachholen, T101.29 und
   T101.30 abschließen), klein vor groß. Die Fachlogik wandert aus
   `packages/core/src/modules/<f>` nach
   `apps/hub/src/features/<f>/{domain,application,infrastructure}`; leere
   Schichten entfallen.

   **Fertig je Feature, wenn:**
   - `test ! -e packages/core/src/modules/<f>`,
   - `grep -rl "@ancientvoid/core" apps/hub/src/features/<f>` → leer,
   - `grep -rl "RouteDeps" apps/hub/src/features/<f>` → leer.

   **Fertig insgesamt, wenn:**
   - `packages/core` gelöscht ist (heute 46 Module),
   - `packages/core/src/platform` und `apps/hub/src/platform` gelöscht sind,
   - `grep -rl "RouteDeps" apps/hub/src` → leer.

4. **Frontend-Features in Schichten** (Rest von T101.23–T101.26, T101.28
   abschließen). Die 5.988 Zeilen aus `pwa/shared` außerhalb der Ausnahmen
   wandern ins nutzende Feature, bei mehreren Nutzern als Kopie.

   **Fertig je Feature, wenn**
   `find apps/pwa/src/features/<f> -maxdepth 1 -type f ! -name index.ts ! -name frame.ts ! -name i18n.ts`
   leer ist. Vorbild ist `features/vault`. Heute liegen allein in
   `features/session` 46 lose Dateien.

   **Fertig insgesamt, wenn** die Baseline keinen Eintrag der Regel
   `shared-nur-ausnahmeliste` mehr enthält (heute 337) und `check:i18n`
   grün ist.

5. **Baseline auf null** (T101.31), erst wenn C3 und C4 fertig sind.
   - Die Baseline-Datei und die `max-lines`-Ausnahmeliste löschen,
     `--ignore-known` entfernen.
   - Die ADR-0020-Regeln für `packages/core` entfernen. Das ist eine
     Änderung an Regeldateien und braucht das Review eines menschlichen
     Code-Owners.

   **Fertig, wenn** `npx depcruise apps packages --config .dependency-cruiser.cjs`
   ohne Baseline 0 Verstöße meldet (heute 430) und `check:max-lines` ohne
   Ausnahmeliste grün ist (heute 94 Ausnahmen).

### Phase D — Merge nach main

Voraussetzungen: Phase B ist vom Owner eingespielt, und die
Allowlist-Freigabe ist erteilt.

1. **Ein PR von `integration/p101-sauber` nach main**, mit voller CI
   einschließlich E2E auf Mobil, Tablet und Desktop.
2. **Nach dem Merge den Live-Hub neu starten** (Skill `hub-neustart-live`):
   - Wachhund mit Rückfall-Stand,
   - `version.json` gegen HEAD prüfen,
   - K7-Rekonstruktion,
   - Token widerrufen.

   Erst danach sind Dark-Läufe wieder erlaubt.
3. **Abschlussmessung** wie in T101.32. Die Architekturanalyse wird mit
   derselben Methode wiederholt und datiert in `docs/` abgelegt.

**Fertig, wenn:**
- `verify` auf main grün ist und die E2E-Läufe im Nightly grün sind,
- `version.json` des Live-Hubs den Merge-Commit nennt,
- AC-P101-1 bis AC-P101-3 mit Befehl und Ausgabe belegt sind,
- die neue Analyse in `docs/` liegt.

Die Checkboxen im Epic setzt danach `finish-gate`, nicht der Agent.

### Offene Entscheidungen (Kai)

Bis zur Entscheidung gilt jeweils die erste Variante.

1. **Breite Tests im Integrationsbranch.** Dort läuft keine CI, und
   AGENTS.md erlaubt breite Läufe nur auf ausdrücklichen Auftrag. Ohne
   Gegenmaßnahme fallen Regressionen erst in Phase D auf.
   - a) Der Owner schaltet B3 (CI auch für `integration/**`) vor Phase C
     ein.
   - b) Kai ordnet `npm run test:fast` vor jedem PR in Phase C ausdrücklich
     an.
2. **Zeitpunkt des Merges nach main.**
   - a) Wie oben: erst nach ganz C.
   - b) Schon nach A, B und C2. Dann greifen die Sperrklinken der CI früher,
     und der Integrationsbranch driftet nicht wochenlang von main weg. C3
     und C4 laufen danach als normale PRs gegen main.

### Haltepunkte und Verbote auf einen Blick

| Haltepunkt | Wer entscheidet |
|---|---|
| Merge von #742/#755 in den Integrationsbranch | Kais Agent (Review-Go) |
| Änderungen an Regeldateien, Baselines, ESLint-Suppressions | menschlicher Code-Owner |
| `.shared-allowlist.json`, CODEOWNERS-Personen, Branch-Schutz, `ci.yml` | Repo-Owner |
| Text von Epic- und Abnahmekriterien (z. B. AC-P104-5) | Mensch |
| Neue Nummer für das Dark-Lauf-Epic (Kollision mit P104 Medien-Hub) | Kai |
| Testhub über Tailscale freigeben | Nutzer |
| Dark-Läufe | erst nach dem Neustart des Live-Hubs |

Verboten:
- Allowlist-Einträge anlegen,
- neue Dateien in `shared/` anlegen,
- `eslint-disable` für Grenzregeln setzen,
- Baselines vergrößern,
- Checks lockern statt die Ursache zu beheben,
- Commits auf main oder Force-Push,
- P30/P31 anfassen.

### Übergabe-Prompt

```text
Du übernimmst im Repo AncientVoid die Härtung des Dark-Loops und den Rest
von EPIC-P101.

Lies zuerst:
- AGENTS.md
- docs/2026-12-04_architektur-neubewertung.md, besonders „Plan für Jans
  Agent“ — dieser Plan ist dein Auftrag
- epics/EPIC-P101-architektur-feature-schichten.md
- epics/EPIC-P104-dark-lauf-slices-gate-je-aufgabe.md (im
  Integrationsbranch; die Nummer kollidiert mit P104 Medien-Hub auf main)
- docs/adr/0129-*, docs/adr/0146-*
- die Review-Kommentare in den PRs #742 und #755

Arbeite die Phasen A bis D in Reihenfolge ab. Pro Punkt ein Branch und ein
PR gegen integration/p101-sauber; erst Phase D geht nach main.

Dort läuft keine CI. Fahre deshalb unter Linux die gezielten Tests (rot vor
dem Fix, grün danach), lint, typecheck, check:knip, check:arch, check:di und
check:feature-cycles. Die Belege kommen in den PR-Text.

Lies vor jedem Punkt die Tabelle „Diese Fehler sind schon passiert“. Ein
Punkt ist erst erledigt, wenn jeder Befehl aus seinem „Fertig, wenn“ das
Soll zeigt. Sonst meldest du „teilweise“ und nennst den Rest. Schichtordner
zählen nur unter apps/{hub,pwa}/src/features/<f>/. Dateien verschiebst du
nur mit scripts/move-feature.mjs, und Umzüge ändern kein Verhalten und
keinen Text.

An jedem Haltepunkt aus der Tabelle hältst du an und meldest dich. Rot wird
an der Ursache behoben, nie am Check. Baselines dürfen nur schrumpfen. Du
änderst weder .github/ noch .shared-allowlist.json noch CODEOWNERS, du
setzt keine Checkboxen und keinen ADR-Status, und du startest keinen
Dark-Lauf, bevor der Live-Hub neu gestartet ist.

Berichte je Punkt: was geprüft wurde (Befehl und Ausgabe), was rot war,
was offen ist.
```

## Methode und Grenzen

- **Umgebung:** Linux-Klon des Integrationsbranchs (WSL, Node 24.23).
- **Abhängigkeiten:** `depcruise` mit und ohne Baseline (430 Verstöße).
- **Zyklen:** eigener Modulgraph über alle Importe einschließlich
  Typ-Importen (Tarjan-SCC).
- **Prüfskripte:** alle `check:*` ausgeführt.
- **Live-Probe:** vier absichtliche Verstöße, danach wieder entfernt.
- **Zählungen:** Zeilen und Importe gezählt wie am 03.12.

Nicht untersucht:
- die Slices 9 bis 11 und der Testhub auf omarchy (beide nicht erreichbar),
- Laufzeitverhalten und E2E.

Die PRs #742 und #755 (Wächter für Dark-Läufe) betreffen nicht die
Architektur; ihre Review steht als Kommentar in den PRs.
