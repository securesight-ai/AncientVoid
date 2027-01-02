# Issue-Lebenszyklus: Anlegen, Triage, Abarbeiten, Schließen

**Art:** referenz

Standard für GitHub-Issues in `securesight-ai/AncientVoid` (EPIC-P71).
Git/Markdown bleibt SSOT (`bugs/`, `epics/`); der Tracker (GitHub) ist die
Zuweisungs- und Sichtfläche. Die beiden dürfen nicht auseinanderdriften —
dieser Standard ist der Weg dorthin. CI-seitige Details: [`ci-runbook.md`](ci-runbook.md) §7.

## Anlage-Klassen

| Klasse | Anlage-Weg |
|---|---|
| Produkt-Defekt | Skill `bug-report`: `bugs/bug-NNNN-slug.md` (SSOT) + `gh issue create --label bug` + `forge:`-Rückverweis in Datei und Indexzeile |
| CI-Fehler | `nightly-bugs.yml` → `reportFailures`: für `nightly` ein Lauf-Ticket je rotem Lauf (`CI-Bug: nightly`, Marker-Dedup, Spec-Liste aus den JUnit-Artefakten, Zähler der roten Läufe in Folge, Kommentar bei geänderter Spec-Liste); für `pipeline-sync` eine Issue je fehlgeschlagenem Job (Titelpräfix `CI-Bug:`) — automatisch |
| Feature/Epic | `epic-creation` + Tracker-Issue mit `enhancement`-Label und `EPIC-Pn`-Bezug im Titel; die Epic-Statuszeile führt die Issue-Nummer (Muster: EPIC-P61 ↔ #6) |
| Fremd-Report | `.github/ISSUE_TEMPLATE/` (Formulare bug_report.yml, feature_request.yml) → Triage |

## Labels (GitHub und GitLab)

Eine Taxonomie, zwei Foren — Quelle ist `scripts/forge-labels.mjs`; Git/Markdown
bleibt SSOT (`severity:`/`area:` im Frontmatter der Bug-Akte).

| Gruppe | GitHub | GitLab | Herkunft |
|---|---|---|---|
| Typ | `bug`, `enhancement`, `type: epic`, `type: ci-bug` | gleiche Namen, `type::epic` | Anlage-Klasse (s. o.) |
| Schweregrad | `severity: S1`…`S4` | `severity::S1`… (exklusiv) | Akte `severity:` |
| Bereich | `area: pwa`, `area: core`, … | `area::pwa`, … | Akte `area:` (mehrere möglich) |
| Steuerung | `session`, `automerge` | — | Bridge / finish-gate |
| PR: Risiko | `risk: safe` (`.`), `risk: verified` (`^`), `risk: risky` (`!`) | — (MRs nicht mehr in Gebrauch) | PR-Titel, [Commit-Notation](commit-notation.md) |
| PR: Absicht | `intent: feature` (`F`), `bugfix` (`B`), `refactoring`, `docs`, `tests`, `tooling`, `automatisch` | — | PR-Titel |

- `node scripts/forge-labels.mjs defs [--apply]` legt fehlende Label-Definitionen an
  und gleicht Farben an (Trockenlauf ohne `--apply`).
- `node scripts/forge-labels.mjs bugs [--apply]` zieht Labels an Issues nach: `BUG-NNNN`
  im Titel → `severity`/`area` der Akte, `EPIC-Pn` → `enhancement` + `type: epic`;
  CI-Bug-Tickets (`nightly-bugs`) bekommen `type: ci-bug` bei der Anlage —
  **nur hinzufügen, nie entfernen**.
- PR-Labels setzt `pr-labels.yml` beim Öffnen/Umbenennen aus dem Titel (`risk`, `intent`);
  ein Titel ohne Notation bleibt ohne Label. `automerge` bleibt davon unberührt.
- Issue-Formulare (`bug_report.yml`, `feature_request.yml`) fragen Schweregrad und Bereich ab;
  `issue-labels.yml` setzt daraus `severity: …`/`area: …` (Whitelist, nur hinzufügen), auch beim Bearbeiten.
  GitLab kennt keine Formulare; sein Archiv bekommt Labels über `forge-labels.mjs bugs`.
- `node scripts/forge-labels.mjs prs [--apply]` zieht die PR-Labels für bestehende PRs nach
  (einmalig am 20.12.2026 gelaufen); `.github/release.yml` gruppiert GitHubs Release-Notes nach `intent:`.
- Tracker-Audit Klasse **h**: offene `BUG-`/`EPIC-`-Issue ohne Soll-Label (Behebung: `bugs --apply`).
- Zugang über den Vermittler: `FORGE_GITHUB_API=$(av-zugang url github-api)`,
  `FORGE_GITLAB_API=$(av-zugang url gitlab-api)`; `--forge=github|gitlab` schränkt ein.
- Neue Bug-Issues: `gh issue create --label bug --label "severity: S2" --label "area: pwa"`.

## Pflicht-Zuordnung und Triage

Jede offene Issue gehört zu genau einer Klasse und trägt — außer CI-Bugs und
dem Drift-Issue des Tracker-Audits — einen `BUG-NNNN`- oder `EPIC-Pn`-Bezug
(Titel oder erste Body-Zeile). Eine Issue ohne Zuordnung wird zugeordnet oder
mit Begründung geschlossen — nie liegen gelassen.

Triage ist Agenten-/Nutzerarbeit per `gh issue list --state open` (kein
Workflow, kein Auto-Labeling) zu zwei verpflichtenden Zeitpunkten:

1. nach jedem `nightly-bugs`-Bericht-Lauf,
2. vor jedem Epic-Abschluss (dann werden alle Issues des Epics gesichtet).

Im Lauf-Ticket trägt die Triage den Akte-Bezug je Spec-Datei außerhalb des
verwalteten Blocks ein (EPIC-P94 §3.2).

## Abarbeiten und Schließen

- **`Fixes #<nr>` im PR-Body ist Pflicht für jeden PR, der einen Defekt mit
  Tracker-Issue behebt — auch Epic-Task-PRs** (Wurzel von #84: der Fix lief
  über T63.2, nicht über einen `bugfix`-PR, darum blieb die Issue offen).
  GitHub schließt die Issue erst mit Merge des PR. Das gilt auch, wenn der
  `automerge`-Wächter merged: sein Workflow braucht dafür `issues: write` —
  ohne dieses Recht blieb die Issue nach dem Merge ohne Meldung offen
  (BUG-0434, fünfmal gesehen; `scripts/ci-pipeline.test.mjs` hält das Recht fest).
- **Closing-Keywords nur im Fix-PR (EPIC-P94 §3.5):** `Fixes`/`Closes`/`Resolves #n`
  trägt nur der PR, der den Defekt behebt. Planungs-, Doku- und Vorbereitungs-PRs
  verweisen ohne Keyword (`#440`, nicht `Closes #440`) — sonst schließt GitHub die
  Issue, bevor ein Fix vorlag (gesehen: #442 schloss #440 am 26.11. per `Closes`,
  der Fix PR #512 folgte am 29.11.; die Issue wurde erneut geöffnet). Bei einer
  Akte mit mehreren Fix-PRs trägt das Keyword der letzte; `pr-review` prüft das.
- **Auto-Close für CI-Bug-Issues:** Ein abgeschlossener `nightly`-Lauf
  schließt offene CI-Bugs der Jobs, die in diesem Lauf grün waren, mit
  Evidenz-Kommentar (Run-ID, SHA, Job-Link) — `closeResolved` in
  `scripts/ci-pipeline.mjs`, Close-Job in `nightly-bugs.yml`. Ein erneuter
  Fehler erzeugt wie bisher eine neue Issue.
  Das Lauf-Ticket `CI-Bug: nightly` schließt der erste komplett grüne Lauf
  (EPIC-P94 T94.3).
- Ergänzung 30.11.2026: Tickets von Jobs, die ein Lauf nicht mehr kennt
  (umbenannt oder entfernt), schließen sich mit Evidenz.
- **Re-Open:** Falsch geschlossen (z. B. Flake)? `gh issue reopen <nr>` und
  kurz im Issue begründen; der nächste rote Lauf aktualisiert sie.
- Ergänzung 30.11.2026: Der Aggregations-Job `e2e` bekommt kein eigenes Ticket
  neben roten Shards.
- Bug-Dateien (`bugs/`) führen den Fachstand (status, Fix, Tests); die
  Indexzeile in `bugs/README.md` wird mitgeführt.

## Issue-Session-Bridge (EPIC-P73, ADR-0094)

Eine Issue mit dem Label `session` bekommt automatisch eine eigene Hub-Session,
die sie abarbeitet (Outbound-Poll des Hubs, kein Webhook). Das Label ist das
Freigabe-Gate: Labeln braucht Schreibrechte am Repo — erst dann darf der
Issue-Body (als klar abgegrenzter Datenblock, PRD §8.5) zum Session-Prompt
werden. Konfiguration über die `issues`-Sektion der Hub-Config (ADR-0094 §1).

- Die Bridge kommentiert Start und Ergebnis (`succeeded`/`failed`/`timeout`/
  `cancelled`) auf der Issue; Schließen bleibt dem `Fixes #<nr>`-PR überlassen.
- Sync-Marker: Legt die Session zu einem Defekt eine `bugs/bug-NNNN-slug.md`
  an (Skill `bug-report`), tragen Frontmatter und Indexzeile zusätzlich
  `labels:` mit dem Trigger-Label — so hält der SSOT fest, dass die Datei aus
  einer Issue-Session stammt und welcher Tag sie ausgelöst hat.
- CI-Bug-Issues (`nightly-bugs.yml`) bekommen das Label **nicht** automatisch:
  ob Nightly-Fails eigene Sessions starten, ist eine separate Nutzerentscheidung
  (Kosten-/Risikoabwägung), nicht Standard.
- Sichtbar sind Bridge-Zustand und GitHub-Actions-Läufe in der PWA unter
  Automatismen → „Externe Automatismen" (`GET /api/automations/external`).

## Tracker-Audit (EPIC-P94 T94.5)

`scripts/issue-audit.mjs` vergleicht bei jedem abgeschlossenen `nightly`-Lauf
(Job `audit` in `nightly-bugs.yml`, dieselbe Concurrency-Gruppe, Code nur von
`main`) den SSOT (`bugs/`, `bugs/README.md`, `epics/`) mit dem Tracker und
meldet Drift in sieben Klassen:

| Klasse | Fund |
|---|---|
| a | Epic abgeschlossen (Vokabular und Regel K2 aus `scripts/epic-status.mjs`), Tracker-Issue offen |
| b | Akte `open` oder `in-progress`, Issue geschlossen |
| c | Akte `done`, Issue offen (ohne CI-Marker) |
| d | `forge:` ohne Issue-Nummer oder ohne Akte |
| e | offene Akte ohne Issue |
| f | Epic-Statuszeile ohne Tracker-Nummer |
| g | offene Issue ohne Stand (Kommentar oder Body-Änderung) älter als 14 Tage, außer Planungsentwürfen und On-hold |

Die Funde stehen im gepinnten Issue „Tracker-Drift (automatisch)“ (Marker
`<!-- ancientvoid-tracker-drift -->`), das der Job aktualisiert, bei null
Funden mit Evidenz schließt und bei neuen Funden wieder öffnet — nie ein
zweites. Es löst die frühere Hand-Tabelle „Bestand“ ab. **Automatisch
geschlossen wird nur Klasse a** — mit Evidenz-Kommentar und Re-Open-Weg
(`gh issue reopen <nr>`), und nur, wenn kein offener PR das Epic im Titel
führt; scharf seit 02.12.2026 nach zwei Schattenläufen ohne Fehlalarm
(`SCHATTENBETRIEB = false` im Skript, EPIC-P94 T94.5). Bug-Akte-gegen-Issue-Drift
(b–e) wird nie automatisch geschlossen: `done` oder Re-Open ist eine fachliche
Entscheidung. Lokal ohne Schreibzugriff:
`GH_TOKEN=$(gh auth token) GITHUB_REPOSITORY=securesight-ai/AncientVoid node scripts/issue-audit.mjs --dry-run`.

Zuordnung: Epic ↔ Issue über das Token `EPIC-P<n>` im Titel; Akte ↔ Issue über
`BUG-NNNN` am Titelanfang oder `/issues/<n>` in `forge:` (steht der Link nur in
der Indexzeile, gilt er). CI-Bug-Issues, das Drift-Issue und PRs zählen nicht
als Akten-Issue. Der Stand einer Issue (Klasse g) ist der letzte Kommentar aus
der Timeline (`commented`) oder die letzte Body-Änderung (GraphQL
`lastEditedAt` — Body-Edits stehen nicht in der REST-Timeline), nie
`updated_at`: Label, Umbenennung und Zuweisung schieben es ebenfalls. Ist der
Stand nicht lesbar (GraphQL-Fehler), ist das selbst ein Klasse-g-Fund.
Klasse f gilt für Epics ab P71: Die Tracker-Pflicht gilt seit EPIC-P71
(18.11.2026), Epics davor sind kein Fund, sondern gezählter Altbestand.

**Altbestand (Umzug GitLab → GitHub am 16.11.2026, Tracker-Pflicht seit
EPIC-P71):** `forge:`-Links auf `gitlab.com/SiLenT_Tz/…` sind das private
Archiv ohne GitHub-Issue — bei `done`/`wont-fix` kein Drift, bei
`open`/`in-progress` „kein GitHub-Issue“ (Klasse e). Akten ohne Frontmatter
oder mit `created:` vor dem 16.11.2026 unterlagen keiner Tracker-Pflicht: ein
leeres oder nicht-GitHub `forge:` ist bei `done`/`wont-fix` dann kein
Klasse-d-Fund. Der Audit zählt diesen Bestand und weist ihn im Bericht aus —
nichts wird still übersprungen; eine Akte ohne lesbaren Status ist ein Fund
(`unlesbar`).

## Ausnahmen des Tracker-Audits

Ausnahmen sind explizit und begründet; `scripts/issue-audit.mjs` liest diese
Tabelle. Schlüssel ist `EPIC-P<n>`, `BUG-NNNN` oder `#<nummer>`, Klasse ein
Buchstabe b–g (a ist nie zulässig). Eine Ausnahme nimmt den Fund aus der
Zählung; eine Zeile ohne aktuellen Fund ist selbst ein Fund („Ausnahme
veraltet“) — die Ratsche geht nur nach unten. Epics **vor P71** (P0–P70) sind
von Klasse f ausgenommen: Die Tracker-Pflicht gilt seit P71 (18.11.2026); für
sie wird kein Issue nachträglich angelegt.

| Schlüssel | Klasse | Begründung |
|---|---|---|
| EPIC-P71 | f | führt die Tracker-Pflicht selbst ein und ist seit 18.11.2026 umgesetzt — kein offener Rest, kein Issue nachträglich |
| EPIC-P72 | f | abgeschlossen 21.11.2026 in der Übergangszeit nach P71, Checkliste komplett — kein Issue nachträglich |
| EPIC-P73 | f | abgeschlossen 21.11.2026 in der Übergangszeit nach P71 — kein Issue nachträglich |
| EPIC-P75 | f | abgeschlossen 22.11.2026 (Menschen-Abnahme nach P000 verschoben, T000.30) — kein Issue nachträglich |
| EPIC-P79 | f | abgeschlossen 25.11.2026 (Geräteabnahme nach P000 verschoben, T000.38) — kein Issue nachträglich |
| EPIC-P80 | f | abgeschlossen 25.11.2026 (Menschen-Abnahme nach P000 verschoben, T000.37) — kein Issue nachträglich |
| EPIC-P93 | f | abgeschlossen am 30.11.2026 (PR #554), nach der Tracker-Sichtung des Epics; Menschen-Abnahme nach P000 — kein offener Agentenrest, kein Issue nachträglich |
| EPIC-P105 | f | abgeschlossen 21.12.2026; Menschen-Abnahme in P000 (T000.69) — kein Issue nachträglich |
| EPIC-P116 | f | abgeschlossen 27.12.2026 (Restpunkte in den Geschwister-Repos vermerkt) — kein Issue nachträglich |
| EPIC-P122 | f | umgesetzt 22.12.2026 (T122.1–T122.7) — kein Issue nachträglich |
| EPIC-P128 | f | abgeschlossen 29.12.2026 (am Gerät abgenommen, T000.82–T000.86) — kein Issue nachträglich |
| EPIC-P130 | f | abgeschlossen 29.12.2026 (Migration im selben PR) — kein Issue nachträglich |
| EPIC-P132 | f | abgeschlossen 29.12.2026 (PR #2048; Menschen-Abnahme P000 T000.91) — kein Issue nachträglich |
| BUG-0368 | d | erledigt (PR #968); kein Issue nachgetragen |
| BUG-0369 | d | erledigt; Beleg in der Akte — kein Issue nachgetragen |
| BUG-0370 | d | erledigt (PR #957, #960, #1379); kein Issue nachgetragen |
| BUG-0377 | d | erledigt (PR #1077); kein Issue nachgetragen |
| BUG-0378 | d | erledigt (PR #1190, #1199); kein Issue nachgetragen |
| BUG-0379 | d | erledigt (PR #1215); kein Issue nachgetragen |
| BUG-0415 | d | erledigt; Beleg in der Akte — kein Issue nachgetragen |
| BUG-0416 | d | erledigt; Beleg in der Akte — kein Issue nachgetragen |
| BUG-0419 | d | erledigt (eigener Sync-Workflow seit 16.11.2026); kein Issue nachgetragen |
| BUG-0425 | d | erledigt (PR #1468); kein Issue nachgetragen |
| BUG-0427 | d | erledigt (PR #1489); kein Issue nachgetragen |
| BUG-0508 | d | erledigt; Beleg in der Akte — kein Issue nachgetragen |
| BUG-0509 | d | erledigt; Beleg in der Akte — kein Issue nachgetragen |
| BUG-0445 | d | Fix gemergt (`f651681dd`), Geräte-Bestätigung in P000 T000.95 — kein Issue nachgetragen |
| BUG-0510 | d | erledigt (PR #1958) im Zuge von EPIC-P128 — kein Issue nachgetragen |
| BUG-0529 | d | erledigt mit PR #2138 — kein Tracker-Issue |
| BUG-0531 | d | Fix im PR, kein Tracker-Issue |
