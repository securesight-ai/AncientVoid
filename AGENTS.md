# AGENTS.md — Repo-Leitfaden für Coding-Agenten

## Was das ist

AncientVoid: local-first Hub, um Coding-Agenten vom Handy zu
überwachen/steuern. Basis-Dokumente: `epics/` (PRD + Epics P0–P4.5, Planungsentwürfe P5–P12) —
**lesen, bevor Features gebaut werden.** Epic-Gating: P(n) startet erst,
wenn die Exit-Kriterien von P(n-1) grün sind.
Vor Beginn eines Epics den [Startcheck](.claude/skills/epic-creation/SKILL.md#startcheck) für offene PRs und parallele Sessions ausführen.

**On hold (Nutzerentscheid 15.11.2026):** P30 und P31 bleiben ausdrücklich
zurückgestellt. Nicht als nächste Aufgabe empfehlen oder automatisch starten;
Wiederaufnahme nur auf ausdrücklichen Nutzerauftrag. Abhängigkeiten bleiben
bestehen, auch wenn andere Epics oder Vorgänger inzwischen grün sind.

## Architektur-Regeln (nicht verhandelbar)

1. **Contracts first.** Alles, was Komponenten teilen, liegt in
   `@ancientvoid/contracts` und ist öffentlicher API-Stabilität unterworfen.
   Änderungen am Adapter-/Event-/Worker-Contract brauchen ein ADR in
   `docs/adr/`.
2. **Adapter sehen nur `AdapterContext`** (`emit`, `blob`, `spawnWorker`,
   `log`, `signal`, `workdir`, `sessionId`). Keine Hub-Internas, keine
   Imports aus `@ancientvoid/core` oder `@ancientvoid/hub` in Adaptern.
3. **K5-Disziplin:** Payloads ≤ 4 KB; alles Große via `ctx.blob()` auslagern.
   Der EventStore erzwingt es, Adaptern soll es trotzdem nicht egal sein.
4. **K7-Disziplin:** Zustand ist aus JSONL + Snapshot rekonstruierbar. Jede
   neue State-Quelle muss einen Recovery-Pfad haben.
5. **Kein Scope-Creep:** Jedes Feature braucht eine Messlatten-Referenz
   (PRD §9, K1–K10). Epic-Scopes in `epics/EPIC-P*.md` gelten.
6. **Fail loud:** Unbekannte Provider-Formate, Adapter-Ausfälle etc. werden
   als Events/Status sichtbar, nie still gedroppt.
7. **`shared/` ist Anti-Pattern, Grenzen sind erzwungen** ([EPIC-P101](epics/done/EPIC-P101-architektur-feature-schichten.md) §3.2/§3.8): Ausnahmen nur per ADR, Akzeptanz durch einen Menschen; Reviewer ist der eigene Agent oder ein Mensch nach Wahl der Entwicklerin bzw. des Entwicklers (kein CODEOWNERS, Ruleset `main-gate` verlangt keine Freigabe).
   Agenten tragen keine ein, legen nichts Neues in `shared/` an und lockern keine Grenz-/DI-Regel (kein `eslint-disable`) — Bedarf als Issue melden, bis dahin im Feature kopieren.

## Conventions

- Node 22.18+ / 24 / 26+, ESM, TypeScript strict, **kein Build-Schritt für Server-Code**
  (Node strip-types). Deshalb: **keine Parameter-Properties, keine Enums,
  keine Namespaces** — nur strip-taugliche TS-Syntax. PWA baut via Vite.
- Imports mit `.ts`-Endung (`./foo.ts`), `import type` wo möglich.
- npm workspaces; neue Pakete nach `packages/`, Name `@ancientvoid/<name>`.
- Persistenz: `node:sqlite` (keine nativen Module).
- Zeitstempel ISO-8601 UTC. IDs: `crypto.randomUUID()`.
- Kommentare sparsam, auf Deutsch oder Englisch, Warum statt Was.

## Kommandos

> **CI-Geltung (Umzug auf GitHub, 16.11.2026; Laufzeit-Split 16.11.2026):**
> Gehostete CI ist GitHub Actions auf GitHub-gehosteten Runnern: PRs gate
> den schnellen Kern (`.github/workflows/ci.yml`, Job `verify`: schnelle
> Tests, Lint, Typecheck, Build) — Required Check; die volle Messlatte
> (komplette Testsuite inkl. Slow-Liste, E2E, K8) fährt
> `.github/workflows/nightly.yml` auf `ci/full-suite` zweimal täglich
> (04:37/16:37 UTC). Jeder Merge nach `main` synchronisiert den Testbranch
> über den unabhängigen Workflow `pipeline-sync.yml`;
> Fehler erzeugen automatisch GitHub-Bugs (`nightly-bugs.yml`). Die
> lokalen Gates unten bleiben **zusätzlich** und unverändert voll
> verbindlich. Rote CI blockiert;
> ist die Ursache nachweislich nur die Umgebung (z. B. Runner-Flake), wird das
> benannt und einmal neu gestartet — nie als Pass gemeldet. Keine self-hosted
> Runner für das öffentliche Repo (Fork-PRs führen fremden Code aus).
> Details: `docs/ci-runbook.md`.
> Seit 27.12.2026 läuft E2E **nicht mehr in PRs nach `main`**, nur noch im Nightly und auf
> `release/**` ([ADR-0169](docs/adr/0169-e2e-laeuft-im-nightly-nicht-mehr-prs.md)); `e2e-pr` ist dort
> SKIPPED und damit erfüllt. `verify` bleibt Required für alle PRs. Wer Oberfläche oder Abläufe
> ändert, fährt die betroffene Spec vor dem PR lokal.

```bash
npm test                 # vitest: die volle Suite (Tier A + B zusammen)
npm run test:fast        # vitest Tier A: schneller Loop (parallel; ohne die Dateien aus scripts/slow-tests.json)
npm run test:slow        # vitest Tier B: die langsamen Dateien (VITEST_SET=slow, seriell)
npm run test:e2e         # Playwright-E2E-Gate gegen einen echten Hub (docs/testing-e2e.md)
npm run lint             # eslint
npm run typecheck        # tsc --noEmit
npm run check:knip       # Inventar für Dateien, Abhängigkeiten und Exporte (Teil von gate)
npm run gate             # check:* + typecheck + lint + volle Suite + test:e2e
npm run skills:curate    # Skill-Kur: Run-Auswertung, Regeln, Mining (kein LLM; docs/skill-curation.md)
npm run loadtest         # K8: 20 Sessions × 30 ev/s
npm -w @ancientvoid/pwa run build
```

Pflicht vor jedem Commit-Vorschlag: `lint`, `typecheck` und **die Tests, die genau
die geänderte Verhaltensweise prüfen** — Unit-/Route-/Spec-Dateien beim Namen genannt,
rot-dann-grün. Die zugehörige Spec in `e2e/specs/` ist Teil der Änderung, kein
Zusatzprogramm.

**Kein breit laufender Test als Standard (Nutzerentscheid 16.11.2026):** `npm test`
(Tier A), `npm run test:slow`, ein volles `npm run test:e2e` oder ganze Suiten/
Matrizen fahren wir nur auf ausdrücklichen Auftrag. Die volle Messlatte liegt bei
Gate und CI (`ci.yml` schnell, `nightly.yml` vollständig) — dort läuft sie ohnehin.

**Test-Tiers:** Tier A ist `npm run test:fast` (die PR-Gate-Messlatte aus
`ci.yml`; lässt alles weg, was lang ist, Ports bindet oder auf Wanduhr-Zeit
prüft), Tier B ist `npm run test:slow` (genau diese Dateien aus
`scripts/slow-tests.json`, seriell — ~25 min lokal, auf den Hosted-Runnern
deutlich weniger, weil dort Adapter-Suiten sichtbar skippen). `npm test` und
`gate` fahren **beide Tiers zusammen** — nichts fällt still weg. **Im
Arbeitsloop ist der gezielte Fall der Standard, nicht die breite Suite.** Wer
eine Datei auf die Slow-Liste setzt, schreibt die gemessene Dauer in den
Commit (Generator `scripts/gen-slow-tests.mjs`; der Nightly-Lauf schlägt Drift
vor, der Commit bleibt Handarbeit); neue langsame Tests bleiben dort, solange
BUG-0170 offen ist.

## Testing

- Rezept für Agenten: Skill [`write-tests`](.claude/skills/write-tests/SKILL.md)
  (Unit / Integration / E2E, rot-dann-grün, Skip-Muster).
- Unit/Contract-Tests in `packages/*/test/*.test.ts` (vitest, forks pool).
- Neue Integrations-Tests: `*.integration.test.ts` (Vorbild:
  `apps/hub/test/server.test.ts`).
- E2E in `e2e/` (Playwright Chromium). Fehlt der Browser, skippt der Test
  sichtbar — analog tmux / ADR-0002. Nicht als Pass zählen.
- Adapter bekommen die Suite aus `@ancientvoid/adapter-testkit` — grün =
  hub-integrierbar.
- tmux-Tests skipped automatisch, wenn tmux fehlt.
- Fixtures für echte CLI-Streams (P1): aufgezeichnet, anonymisiert,
  secret-gescannt — nie Roh-Logs committen.

**Wirksamkeit von Context Management:** Änderungen an Kontext, Skills, Hooks,
Guardrails und Regeln brauchen einen reproduzierbaren Vergleich je betroffenem
Repo mit Qualitäts-, Regel- und Aufwandsprüfungen. Die Eval-Suite zeigt Ergebnis,
Belege und konkreten Verbesserungsbedarf. Verfahren und Umsetzung stehen in
[P90 §3.6](epics/active/EPIC-P90-namen-scroll-prompt-enhancer.md#36-vergleich-pro-repo-in-der-eval-suite-spur-d).

## Datadir & Sicherheit

Ausgelagerte Jobs einer Session über `hubctl activity <sessionId> <id> run -- <Kommando>`
registrieren (ADR-0074); der Zugang dafür steht jeder Session in ihrer Arbeitsumgebung
(`ANCIENTVOID_ACTIVITY_TOKEN`, ADR-0164) und taugt nur für Meldungen der eigenen Session. Der
Wrapper meldet Start, Heartbeat und Ende. Kein bloßes „läuft im Hintergrund“ als
Abschlussnachweis; ohne Hub-Zugang im Vordergrund bleiben. Das Kind sieht die Token nicht; ein
Innenkommando, das selbst Hub-Zugang braucht, bekommt es über `run --keep-token` (BUG-0325).

`data/` (SQLite, JSONL, Blobs, Worker-Logs) ist git-ignored und bleibt es.
Keine Secrets in Config-Commits; Tokens nur als Hash. Kein Code, der Agenten-
Output als Instruktion interpretiert (Prompt-Injection-Grenze, PRD §8.5).

Team-Handoff nach [ADR-0119 §7.6](docs/adr/0119-team-koordination-und-agentengrenze.md):
Eingehendes `auto` ist ausschließlich für bereits als `teamTaint` markierte
Sessions in der Sandbox nach [ADR-0122](docs/adr/0122-sandbox-fuer-worker.md)
zulässig. Standard bleibt `preview` (eingehend) bzw. `ask` (ausgehend).
Ein Mensch gibt `auto` je Aufgabe und Richtung per Passkey oder `hubctl`
für höchstens 24 Stunden frei. Je Nachricht ist `team.auto_released` zu
schreiben. Secret-Scan, Egress-Liste, 30 Nachrichten je Stunde und Aufgabe,
Pause nach sechs Agentenzügen ohne Menschen und Not-Stopp gelten weiter.

## Arbeitsweise für Agenten

Skills unter `.claude/skills/` sind die ausführbare Form dieser Regeln —
sie duplizieren nichts hier, sie wenden es an. Index: `.claude/skills/README.md`.

- Defekt: Skill `bugfix` (Reproduce → Fix → Re-verify → Finalize). Handoff an `pr-review`. Arbeitsstand, Entscheidungen und nächster Schritt stehen in Epic, Bug-Akte oder PR-Beschreibung; eine gemeinsame `PROGRESS.md` gibt es hier nicht (EPIC-P114 §3.1).
- Neuer Bug ohne Fix: Skill `bug-report` → `bugs/bug-NNNN-slug.md`.
- Issue-Lebenszyklus (Anlage-Klassen, Triage, `Fixes #`-Pflicht für Defekt-PRs, Auto-Close für CI-Bugs): [docs/issues.md](docs/issues.md). Releases, Kanäle, Version aus Git, Rollback: [docs/releases.md](docs/releases.md).
- Vor jedem PR: Skill `gates` (= `npm test && npm run lint && npm run typecheck`, betroffene Packages; bei UI-/Ablauf-Änderungen plus `npm run test:e2e`, vor Epic-Abschluss `npm run gate`) und danach `pr-review` (6 Dimensionen inkl. Future-Fragility: Contract-Bruch, K5/K7-Verletzung, Adapter-Isolation).
- **Wohin neuer Code gehört** ([ADR-0146](docs/adr/0146-feature-schichten-architektur.md)): Features in `apps/hub|pwa/src/features/<f>/{domain,application,infrastructure,presentation}/`, Verdrahtung nur in `composition/` bzw. `app/`, Verträge in `packages/contracts/`, Adapter in `packages/adapters/`. Hub-Topologie: `main.ts`/`index.ts`/`composition/`/`features/`/`shared/` — kein neues `platform/`/`modules/`/`route-context.ts` ([EPIC-P112](epics/done/EPIC-P112-architektur-note-1.md) §3.4). `shared/` nur Allowlist (Regel 7). Details: [`docs/architecture.md`](docs/architecture.md), How-to [`docs/howto-feature-anlegen.md`](docs/howto-feature-anlegen.md). `check:arch` / `check:di` / `check:architektur` prüfen Grenzen und Messlatte N1–N26.
- Commit-Zusammenfassung und PR-Titel: **Commit-Notation** `<Risiko> <Absicht> <bereich>: <Satz>` (`^ F pwa: …`, `. d adr: …`, `! B core: …`) nach [`docs/commit-notation.md`](docs/commit-notation.md) — Risiko nach belegtem Gate/Testumfang, eine Verhaltensänderung pro Commit, PR-Titel nie `@`. Hook `.githooks/commit-msg` und `npm run check:commits` prüfen es.
- Commit/Branch/PR: Skill `git-workflow` — inkl. **fester Kadenz**: Task-Abschluss → commit; Bugfix- oder Epic-Abschluss → commit + push + PR (`gh pr create --base main`). Zwei Maintainer: **jeder merge-t eigene PRs bei grünem `verify` selbst** (Beschluss 08.12.2026: Ruleset `main-gate` ohne `require_code_owner_review` — GitHub erlaubt keine Freigabe des eigenen PRs, die Pflicht hätte beide Seiten blockiert; Umsetzung des Ruleset-Patches durch `SiLenTTz` als Admin). Die andere Person prüft und freigibt weiter, wo es schmerzt: `.github/**`, Abhängigkeits-Pins, ADRs, `scripts/check-*.mjs` (P106: Vertrag 3.5). **Fremde Freigaben nicht entwerten:** Entwertungen von der Autorseite hebeln die Kreuzfreigabe aus; ist eine Freigabe nicht erreichbar, kehrt eine Seite die Autorschaft um und trägt denselben Stand. Ein Agent setzt nie aus eigenem Ermessen eine Freigabe und mergt nie gegen „Changes requested“. **Delegationsvertretung (Nutzerauftrag 08.12.2026):** Wenn die Kreuzfreigabe der anderen Seite im Verzug ist, prüft und erteilt sie der Mensch selbst oder eine eigens beauftragte separate Session mit dessen Zugang — niemals die Bau-Session desselben PRs; die prüfende Session hält das volle pr-review (6 Dimensionen) als Begründung im Review fest. PR bleibt Pflicht-Log. Kein Force-Push, kein Push/Commit auf `main` außerhalb der dokumentierten Bootstrap-Ausnahme. **Merge auf Zuruf: sind die lokalen Gates grün, die der Commit belegt, wird der PR mit `gh pr merge --auto --merge` eingestellt und merge-t sich selbst, sobald `verify` grün ist — ein ausdrückliches Merge-Kommando pro PR ist nicht mehr nötig. Der Merge selbst passiert ausschließlich über `gh pr merge [--auto] --merge` (Merge-Commit mit PR-Titel, kein Squash)/GitHub-UI nach grüner CI — nie über ein lokales `git merge` von einem Feature-Branch nach `main`, auch nicht als Notlösung wenn der Remote gerade nicht erreichbar ist** (dann bleibt der Branch offen und ungelöscht — siehe `git-workflow`, real nötig geworden am 2026-09-18). **Post-Merge:** Source-Branch lokal+remote löschen (`--delete-branch`, `git fetch --prune`); PR-Ziel ist `main` (Epic-Ketten nur kurzlebig) — siehe `git-workflow` und `CONTRIBUTING.md` § Branches and pull requests.
- Wireframes/Mockups/Entwürfe: Skill `mockup` (Stufen-Playbooks), Ergebnis unter `docs/mockups/<id>/`, Prüfung `hubctl mockup verify`, Ansicht in der Seite „Entwürfe“ — [docs/mockup-werkstatt.md](docs/mockup-werkstatt.md).
- Neue Phase: Skill `epic-creation` bzw. Agent `epic-planner` — Vorbild `epics/done/EPIC-P3-adapter-flotte-sprachsuche.md`, Premortem nie überspringen; Störfall-ACs: [`docs/stoerfall-kriterien.md`](docs/stoerfall-kriterien.md).
- **Permanentes Abnahme-Epic:** [`epics/EPIC-000-testsuite-fuer-menschen.md`](epics/EPIC-000-testsuite-fuer-menschen.md) ist die dauerhafte Sammelstelle für alle Menschen-Testabnahmen (Gerätetermine, echte Stimmen/Remotes, Nutzer-Verifikation fester Bugs). Ein Epic schließt zu 100 % autonom ab, sobald Code + automatisierte Tests fertig sind; Menschen-Aufgaben (Geräte-/Live-Abnahme, Echtlauf, Nutzeraufgabe) leben ausschließlich in P000 — im selben PR Eintrag mit `T000.x` anlegen, im Ursprungsepic nur „→ nach P000 verschoben (T000.x)“, abgehakt wird nur in P000 (`check:epics` K4 erzwingt den Verweis). Epics mit reinem Agentenrest bleiben offen.
- **Bild oder Datei geliefert? Immer Link oder Karte dazulassen** — Ergebnis in den
   Arbeitsordner schreiben oder hochladen, Link bzw. Karte im Chat; ein Klick öffnet
   den Viewer. Rezept: [docs/datei-links-fuer-agenten.md](docs/datei-links-fuer-agenten.md).
   Kein Bild als Dateipfad abliefern — auf dem Handy ist ein Pfad nichts wert.
- Tests schreiben: Skill `write-tests`.
- Architekturfragen/Schichten: Skill `architecture-best-practices`.
- Diff wirkt überkonstruiert: Skill `ponytail-review` (Tags `delete`/`stdlib`/`native`/`yagni`/`shrink`, Invarianten via `_shared/ancientvoid-protected-invariants.md`).
- Entire-Integration: Checkpoints der Agent-Sessions laufen über die Git-Hooks mit (privates Repo, nie `.githooks/`-Wrapper-Stand committen) — Details: [docs/entire.md](docs/entire.md).

Kein Branch für nicht angewiesene Arbeit (unter einer stehenden
Autonomie-Anweisung für eine Aufgabe/ein Epic ist ein Branch **pro
Aufgabe** davon gedeckt, siehe `git-workflow`). Self-Merge ist Sache der Entwicklerin bzw. des Entwicklers (kein CODEOWNERS;
Review bei Bedarf durch den eigenen Agenten) — was **nie** zulässig ist: den PR selbst zu
überspringen und stattdessen lokal nach `main` zu mergen. Kein
`--no-verify`-Äquivalent (der `commit-msg`-Hook prüft die Commit-Notation;
der `pre-push`-Hook erzwingt Lint und Typecheck; Tests über die Kommandos oben, das Gate und die GitHub-Actions-CI).

Neue `.md`-Dateien: `docs/` (flach, kein Unterordner-Wildwuchs) oder `epics/`
für Epics. Bewährte Ausnahmen: `docs/adr/` (ADRs), `docs/guide/` (EPIC-P62:
englischer Guide + Inventar), `docs/videos/` (EPIC-P62: Video-Skripte).
Eingefrorene Analysen (Audits, Evaluierungen, Berichte) bekommen
das Datum in den Namen (`JJJJ-MM-TT_*` bzw. `*JJJJ-MM-TT`) — sie sind
referenzfrei zulässig und altern bewusst. ADRs nach `docs/adr/NNNN-*.md`.
Kein `*-STATUS.md`/`*-SUMMARY.md` auf Top-Level. Über Zeilen-Budgets, Links,
Referenzen, Script-Inventar und Frischhalte lebender Dokumente wacht
`npm run check:context` (Regeln: [docs/check-context.md](docs/check-context.md)).

## Definition of Done (repo-weit, P0-Standard)

Tests + Lint + Typecheck grün; neue Komponenten haben Contract-Bezug;
Messlatten-Verletzungen werden als Testfehler sichtbar; kein TODO ohne
Epic-Referenz.

<!-- entire-agent:begin -->
Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->


<!-- BEGIN learning-agents -->
## Learning loop

This project keeps what it learns in four places. That way nothing is tried twice, and nothing that works is changed without a reason.

| Place | Question | When to write |
|---|---|---|
| `PROGRESS.md` (or `docs/PROGRESS.md`) | Where are we now? | at the end of the work. One page, overwrite it |
| `sim/` | What has been tried? | before and after every test. Delete nothing |
| `docs/adr/` | Which decision applies? | when an adopted result must hold for future work |
| `.agents/skills/` | How is it done? | when adopted steps will be needed again |

This section is complete: you do not need to open `sim/RULE.md` (the same text) or read the script `sim/sim_index.py`.

**When:** whenever something is to be improved, measured or debugged. Not for small things such as typos, renames or plain documentation.

**Steps:**
1. **Look it up:** read `PROGRESS.md` and `sim/INDEX.md` first, then only the matching problem files, ADRs and skills. Do this again whenever the model, tool or data changes, and check
   whether earlier results still apply. Repeat a failed attempt or go against an ADR only for a new reason, and state that reason.
2. **Open a problem** if none matches: `python sim/sim_index.py --new "Problem with its suspected cause" --area X`. Fill in the suspected cause in the new file.
3. **Write down the expectation before testing.** It follows from the hypothesis: "If X is the cause, change Y should lead to Z." Z must be checkable, ideally a number, for
   example "at most 11 errors, currently 22". Without any basis, write "unknown, first measurement" instead of guessing. Do not change it afterwards.
4. **Test,** then record the result and the decision. Failures too.
5. **Keep what was adopted.** Ask both questions; for a small fix the answer is usually no:
   - Does it set a rule for future work, such as an architecture, tool, model or limit? Then `python sim/sim_index.py --adr "The decision" --from P0001`.
   - Will the same steps be needed again, for example "when the next file arrives, do this"? Then `python sim/sim_index.py --skill "what it does" --from P0001`. Steps belong in a skill, not in
     `PROGRESS.md` or only in your answer. If a skill for this exists, improve that one instead.
   - The command links the new file and the problem file to each other. Replace every TODO in the new file.
6. **Finish:** update `status` (open, solved or superseded) and `updated` in the problem file, rebuild the index with `python sim/sim_index.py` (never edit `INDEX.md` by hand) and overwrite `PROGRESS.md`: where things
   stand, what comes next, with the problem number.

**Every attempt has these fields:**
```
- V1 2026-12-22
  - **Context:** model, tool, data
  - **Change:** what exactly
  - **Why:** the reason for trying
  - **Hypothesis:** the cause this test checks
  - **Expected (before the test):** a checkable outcome, ideally a number
  - **Result:** only after the test
  - **Decision:** adopted, rejected or open
  - **Evidence:** file, commit or measurement
```

If a problem turns out to be the wrong question, set `status: superseded` and put the new number in `superseded_by`. If a decision no longer applies, write a new ADR and set the old one to
"superseded by" with its number.

**Precedence:** if a task forbids reading other files, for example in a blinded evaluation, neither read nor write any of these places.
<!-- END learning-agents -->

## Lokale Suche (Suchmaschine auf diesem Rechner)

Eine eigene Suchmaschine läuft auf diesem Rechner als Behälter, nur lokal erreichbar: `http://127.0.0.1:8888` (JSON über `?format=json`).
Benutze sie für jede Web- und Bildersuche; ferne Suchdienste sind die Ausnahme.

- Befehl: `suche [--bilder] [--art KATEGORIE] [--json] WÖRTER …` in `~/.local/bin` — drei Anläufe, klare Meldung, Exit-Code 3 bei Unerreichbarkeit.
- unmittelbar: `curl -s 'http://127.0.0.1:8888/search?q=TEXT&format=json'`, Bilder zusätzlich mit `&categories=images`.
- Ausfall: `docker start searxng`; Einstellungen in `~/srv/searxng/settings.yml`; der Behälter startet nach Neustart selbst (`--restart unless-stopped`).
