# EPIC-P91 — Dark-Factory-Loops: Ralph und pstack ohne Mensch, Auto-Merge bei Grün, Entire-Trails neben Git

**Status:** abgeschlossen am 1.1.2027 (T91.1–T91.7 und T91.9–T91.18 erledigt, 21 ACs gegen ihre benannten Tests grün, Retro unten) · T91.8/AC-P91-6: ausdrücklich bis zum Go vertagt (DoD §7) — Go und Budget für die pstack-Eval-Serie bei der Entwicklerin, nach P000 verschoben (T000.93); Sichtabnahmen am Gerät: T000.42 und T000.52 · **Phase:** P91 · **Dauer:** 3–4 Agenten-Wochen (Schätzung) zuzüglich Messzeit für Spur B · **Abhängigkeit:** keine blockierende (Quer-Epic wie P84–P90). Baut auf P19/ADR-0038 (Loop-Contract), P54/ADR-0110 (`ralph-hub`), ADR-0113 (Review-Rolle), P41 (Automationen), P73 (Issue-Session-Bridge), P90 Spur D (`repoVariant`) und der Entire-Anbindung (PR #487, [docs/entire.md](../docs/entire.md)) auf. P30/P31 bleiben On hold und unberührt. · **Tracker:** [#566](https://github.com/securesight-ai/AncientVoid/issues/566)

Quelle: Nutzeraufträge vom 29.11.2026 —
„Wir brauchen in den Loops Ralph und pstack; beides darf dort ohne Human in
the Loop als Dark Factory laufen. Das müssen wir an der Stelle einfach nur
sauber trennen.“ · „Ja [auch ohne Menschen starten], inklusive Auto-Merge,
wenn alles grün ist. Das hilft z. B., wenn automatisch Bugs angelegt werden
oder Gates fehlschlagen.“ · „Wie wir Entire einbinden und die Trails visuell
schick darstellen können, so gut wie möglich neben der Git-Seite, sodass man
immer alles im Überblick behalten kann.“
Vorarbeit: pstack-Analyse vom 29.11.2026 (Konzeptphase; Stand pstack 0.15.49,
`cursor/plugins/pstack`, MIT).

## 0. Bestand (gelesen am 29.11.2026)

| Ort | Heute | Bedeutung für P91 |
|---|---|---|
| `packages/loops/ralph-hub/src/index.ts` | `modes: ["goal-gate"]`, `riskyModes: []`, `gates: ["verify"]`, `asks: "none"`; Ende bei `wartend` = Menschen-Gate | Dark-Modus fehlt; Abschluss endet heute immer beim Menschen |
| [ADR-0110](../docs/adr/0110-ralph-im-hub.md) §5 | Branch `ralph/<target>`, kein Push/Merge ohne Anweisung | wird für den Dark-Modus per Nachtrag geändert, nicht für `goal-gate` |
| [ADR-0038](../docs/adr/0038-loop-dark-factory.md) | `dark` ist riskante Betriebsart, Start nur Mensch mit Bestätigung | Automationsstart braucht eine neue, eng begrenzte Policy-Zeile |
| `packages/contracts/src/approvals/policy.ts:133` | `loops.start`: nur `human`; `agent`/`bridge`/… `deny` | bleibt für HTTP so; neu nur ein interner Automations-Akteur |
| `packages/core/src/modules/automations/` | Ziele `script` / `session` / `swarm` | Ziel `loop` fehlt |
| `apps/hub/src/main.ts:186ff` | Review-Sessions starten intern mit Akteur `loop-review` | Muster für einen internen Akteur ohne HTTP-Öffnung |
| [AGENTS.md](../AGENTS.md) (Commit/PR) | Self-Merge über `gh pr merge --auto --merge` nach grünem `verify` zulässig | Merge-Weg existiert; der Dark-Loop nutzt genau diesen |
| `aspark-factory` | `riskyModes: ["autonomous","dark"]`, `gates: policy|review|ci|merge` | Vorbild für Gate-Anzeige |
| `apps/pwa/src/features/git-graph/` + `packages/core/src/modules/git-graph/build.ts` | Commit-Graph mit Lanes, Refs, Datei-Klick | Andockpunkt für Checkpoints und Trails |
| Entire CLI | `entire checkpoint list --json`, `entire trail list/show/timeline --json`, Commit-Trailer `Entire-Checkpoint: …` | Daten sind maschinenlesbar; Trailer erlaubt Zuordnung ohne Netz |

## 1. Ziel

1. **Dark Factory ohne Mensch, sauber getrennt.** Ralph-Loops dürfen in einer
   eigenen Betriebsart `dark` vom Ziel bis zum Merge laufen, auch per
   Automation gestartet (z. B. wenn die Issue-Bridge einen Bug anlegt oder ein
   Gate auf `main` fehlschlägt). Interaktive Sessions, Repo-Skills und die
   Menschen-Policy bleiben unverändert.
2. **pstack als Arbeitsweise im Loop, nicht im Repo.** pstack (gepinnt) wird
   als Loop-Profil nur für die Agenten-CLI eines Loops geladen; Ralph bleibt
   die einzige Schleife, der Connector die einzige Merge-Instanz. Die Wirkung
   wird durch die Eval-Suite belegt, bevor das Profil Standard wird.
3. **Entire im Überblick.** Neben dem Git-Graphen sieht man je Commit den
   Agenten-Checkpoint und je Branch den Trail samt Timeline — inklusive der
   Dark-Läufe —, damit der Stand jederzeit nachvollziehbar ist.

## 2. Scope (In / Out)

### In
- Betriebsart `dark` in `ralph-hub` (riskant, eigene Gates), ADR-0110-Nachtrag.
- Merge-Gate im Connector: PR anlegen, `gh pr merge --auto --merge`, nur bei
  grünem `verify` + Review-Rolle (ADR-0113) + grüner CI.
- Automationsziel `loop` mit internem Akteur `automation`, der **nur**
  `loops.start` mit `ralph-hub`/`dark` auf freigegebenen Projekten darf
  (Allowlist in der Hub-Config); Auslöser „Bug angelegt“ und „Gate rot auf main“.
- Loop-Profil `pstack`: gepinnte Version, nur im Loop-Workdir/Agenten-Aufruf,
  Sperrliste für pstack-Playbooks mit eigener Schleife oder eigenem Merge.
- Eval-Arm Ralph-dark ohne/mit pstack über `repoVariant` (P90 §3.6).
- Entire-Anbindung im Hub (CLI, Ansicht read-only) und Trail-/Checkpoint-Ansicht
  neben dem Git-Graphen; Dark-Läufe als Trail verknüpft.
- Not-Aus: globaler Schalter „Dark Factory aus“, Tageslimit an Läufen/Merges.
- Autonomie (Nutzerauftrag 30.11.2026): Läufe überstehen Neustarts, reparieren
  rote Gates selbst, lassen sich wieder aufnehmen, übergeben oder neu starten,
  und prüfen das Ergebnis gegen die Anforderung
  ([ADR-0133](../docs/adr/0133-dark-factory-autonom.md)).

### Out
- Dark-Modus für andere Loop-Connectoren (aSPARK hat eigenen, securesight
  bleibt Mensch-gesteuert).
- pstack in interaktiven Sessions oder unter `.claude/skills/`.
- Merges ohne grünes `verify`, Force-Push, Push auf `main`, Squash.
- Öffnung von `loops.start` für `agent:`/`bridge:`-Token oder HTTP ohne Mensch.
- Entire-Review-/Eval-Agents auf Entire-Sandboxes (kostenpflichtig,
  Nutzerentscheid 28.11.2026); CI bleibt GitHub Actions.
- Schreibende Entire-Aktionen aus der PWA (approve/merge eines Trails) —
  Anzeige zuerst; Schreiben ist ein späterer Auftrag.

## 3. Design-Details

### 3.1 Trennung (die eine Regel)
| Ebene | Interaktiv | Dark-Loop |
|---|---|---|
| Wer startet | Mensch | Mensch (mit Bestätigung) oder Automation (`automation`-Akteur, Allowlist) |
| Wer schleift | — | nur `ralph-hub` (P40: eine Lifecycle-Autorität) |
| Arbeitsweise im Zug | Repo-Skills | Repo-Skills, optional Profil `pstack` |
| Wer merged | Mensch bzw. `--auto` nach Commit-Gates | nur der Connector, nie der Agent |
| Sichtbarkeit | Session | Session + Abzeichen `dark · <profil>` + Trail |

### 3.2 Dark-Ablauf
`goal-gate`-Zyklus wie heute → `wartend` → Review-Rolle (ADR-0113) →
Connector: Push `ralph/<target>`, `gh pr create`, `gh pr merge --auto --merge`
→ Warten auf `verify` mit Zeitlimit → `merged` (Ende 1) oder `blocked` mit
Grund (Ende 2). Jeder Schritt als kompaktes `loop.*`-Event (K5), Zustand im
K7-Cursor, damit ein Hub-Neustart keinen zweiten PR erzeugt.

### 3.3 Automationsstart
Neues Automationsziel `{ kind: "loop", loop: "ralph-hub", mode: "dark",
profile?, target }`. Auslöser: Zeitplan (P41) oder Ereignis „Bug angelegt“
(P73-Bridge schreibt `bugs/bug-NNNN-*.md`) bzw. „verify rot auf main“.
Dedupe: pro Ziel höchstens ein offener Dark-Lauf. Tageslimit und Not-Aus in
der Hub-Config; beides fail loud in der Laufhistorie.

### 3.4 pstack-Profil
Profil = gepinnte pstack-Revision + Ladeweg nur für den Agenten-Aufruf dieses
Loops (genauer Mechanismus per Spike T91.5; Claude-Code-Plugin). Prompt-Zusatz:
`poteto-mode` ja; Playbooks `autopilot-full`, `autopilot-stack`, `shipping`,
`babysit`, `autonomous-run` gesperrt (sie würden eine zweite Schleife bzw.
einen zweiten Merge-Weg aufmachen). Cursor-only-Schritte werden laut
übersprungen (pstack-Harness-Doku).

### 3.5 Entire-Ansicht neben Git
- **Zuordnung ohne Netz:** `buildGitGraph` liest den Trailer
  `Entire-Checkpoint:` mit → jeder Commit-Punkt trägt ein Checkpoint-Abzeichen.
- **Anreicherung mit Netz:** Hub-Modul `entire` ruft read-only
  `entire trail list|show|timeline --json` und `entire checkpoint explain`
  auf, mit Cache und Zeitlimit; ohne CLI/Login: sichtbarer Hinweis
  „Entire nicht verbunden“, der Git-Graph bleibt voll nutzbar.
- **Darstellung:** Git-Graph links, rechts eine Trail-Spalte: je Branch ein
  Trail-Band (Intent, Status, Review-Befunde, Approvals) und eine vertikale
  Timeline, deren Einträge auf die Commit-Zeilen im Graphen ausgerichtet
  sind (gleiche Zeilenhöhe/Lane-Farbe). Klick auf Checkpoint → Session-
  Zusammenfassung, Token, betroffene Dateien. Dark-Läufe tragen ihr
  Loop-Abzeichen im Band. Handy: Trail als Blatt unter dem Graphen.

## 4. Aufgaben

- [x] **T91.1** ADR: Dark-Betriebsart für `ralph-hub` (Nachtrag zu ADR-0110 §5),
  interner Akteur `automation` (Policy-Zeile, Allowlist), Merge nur durch den
  Connector. → AC-P91-1, AC-P91-3 — Beleg:
  [ADR-0129](../docs/adr/0129-dark-factory-ralph-connector-merge.md) (Doku, kein Test)
- [x] **T91.2** `ralph-hub`: Modus `dark` (`riskyModes`, Gates
  `verify|review|ci|merge`), Start-Formular mit Bestätigung, Abzeichen.
  Test: `packages/loops/ralph-hub/test/ralph-hub.test.ts`. → AC-P91-1 —
  Beleg: `ralph-hub.dark.test.ts` „AC-P91-1: Trennung“; Bestätigung und
  Abzeichen ohne PWA-Änderung (bestehende `loop-form.test.ts`,
  `loop-view.test.ts` an `riskyModes` bzw. `loop.info {mode}`), Sichtprüfung P000
- [x] **T91.3** Merge-Gate im Connector mit `gh`-Attrappe: PR, `--auto --merge`,
  Zeitlimit, `blocked` mit Grund, kein doppelter PR nach Neustart (K7).
  Tests: `ralph-hub.test.ts`, `e2e/specs/ralph-hub.spec.ts`. → AC-P91-2 —
  Beleg: `ralph-hub.dark-ci.test.ts`, `ralph-hub.dark-merge.test.ts`,
  `ralph-hub.dark-k7.test.ts`; `e2e/specs/ralph-hub.spec.ts` „Mensch startet
  dark mit Bestätigung → alle Gates grün, genau ein Merge durch den Connector
  (AC-P91-2)“. Alles mit `gh`- und Agenten-Attrappen; echter Probelauf: P000
- [x] **T91.4** Automationsziel `loop` + Akteur `automation` + Auslöser
  „Bug angelegt“/„verify rot auf main“, Dedupe, Tageslimit, Not-Aus.
  Tests: Automations-Service-Tests, Policy-Tabellentest (`agent:` bleibt deny).
  → AC-P91-3, AC-P91-4 — Beleg AC-P91-3: `policy.test.ts` „policy table — Dark
  Factory“, `automations-dark.test.ts`, `dark-wiring.test.ts`; AC-P91-4:
  `modules/dark-factory/factory.test.ts`, `triggers.test.ts`,
  `dark-events.test.ts`, `automation.test.ts` „Dark-Automationen“; K7:
  `dark-recovery.test.ts` und `ralph-hub.spec.ts` „„Bug angelegt“ startet per
  Automation; Hub-Neustart in der CI-Wartezeit ergibt keinen zweiten PR“.
  Auslöser nur gegen Attrappen belegt
- [x] **T91.5** Spike: pstack nur für einen Loop laden (Claude-Code-Plugin,
  gepinnte Revision), ohne `.claude/skills/` und Nutzer-Config zu berühren;
  Ergebnis als Abschnitt im ADR. → AC-P91-5 — Beleg:
  [ADR-0129](../docs/adr/0129-dark-factory-ralph-connector-merge.md) §7
- [x] **T91.6** Profil `pstack` im Start-Formular und Automationsziel,
  Playbook-Sperrliste, Fingerprint (Version + Profil) im Lauf.
  Test: Profiltest (Plugin im Loop da, im Repo-Root nicht); `check:skills` unverändert. → AC-P91-5 —
  Beleg: `ralph-hub.pstack.test.ts` „AC-P91-5: pstack gekapselt“;
  `automation.test.ts` „Profil pstack ist optional am Loop-Ziel“
- [x] **T91.7** Korpus mit Spielraum nach oben (pilot-6: 104/105 bestanden):
  3–5 Aufgaben mit Regressionsfalle bzw. Kontextbedarf, Start rot/Referenz grün.
  Test: `scripts/eval/corpus.test.mjs`. → AC-P91-6 —
  Beleg: `dark-worktree`, `finish-gate-evidence`, `loop-notify-status`,
  `loop-session-title` in `scripts/eval/corpus.json` (Schema-Max 25)
- [ ] **T91.8** Eval-Serie Ralph-dark ohne/mit pstack als `configurationFingerprint` — ausdrücklich bis zum Go vertagt (DoD §7, Abschluss 1.1.2027): Go und Budget bei der Entwicklerin, nach P000 verschoben (T000.93); nach Go eigener Auftrag.
  (Harness und Modell fest, ≥ 5 gepaarte Wiederholungen, Primärmetrik vorab);
  nur auf ausdrückliches Go und mit Budget. Vorbereitung:
  [2026-12-02-p91-pstack-eval-vorbereitung.md](../docs/messlauf/2026-12-02-p91-pstack-eval-vorbereitung.md)
  (`repoVariant` vergleicht eine Datei — pstack ist Loop-Profil, ADR-0129 §7).
  → AC-P91-6
- [x] **T91.9** Git-Graph liest `Entire-Checkpoint`-Trailer; Abzeichen je Commit.
  Test: `packages/core/test/modules/git-graph/build.test.ts`. → AC-P91-7 —
  Daten belegt durch `build.test.ts` „T91.9: Entire-Checkpoint-Trailer je
  Commit, ohne Netz“ (ADR-0132); Abzeichen in der PWA durch
  `trail-view.test.tsx` „Checkpoint-Abzeichen (AC-P91-7)“ und
  `e2e/specs/git-graph-entire.spec.ts` „AC-P91-7/-8: ohne Entire-Login bleiben
  Abzeichen und Git-Seite nutzbar“
- [x] **T91.10** Hub-Modul `entire` (read-only CLI, Cache, Zeitlimit,
  „nicht verbunden“-Zustand) + Route. Test: Modultest mit CLI-Attrappe. → AC-P91-7, AC-P91-8
  — Beleg: `modules/entire/service.test.ts` (darin „AC-P91-8: …“),
  `entire.integration.test.ts` (ADR-0132). `trail show`/`timeline` nur gegen
  aus dem CLI-Quelltext abgeleitete Fixtures: es gab keinen echten Trail (P000)
- [x] **T91.11** PWA: Trail-Spalte neben dem Git-Graphen (Band, Timeline,
  Checkpoint-Details, Loop-Abzeichen), Handy-Blatt; Layout belegt per
  `layout-beweis`. Test: e2e-Spec für Git-Seite mit Trail-Fixture. → AC-P91-7, AC-P91-9
  — Beleg: `e2e/specs/git-graph-entire.spec.ts` („AC-P91-7/-9: Spalte rechts
  neben dem Graphen …“, „AC-P91-9: am Handy liegt der Trail im Blatt …“,
  „AC-P91-8: hängt Entire, steht der Graph trotzdem sofort“),
  `apps/pwa/test/features/git-graph/{trail-model,entire-load}.test.ts`,
  `trail-view.test.tsx`. Verbunden nur gegen die Attrappe
  `e2e/support/bin/entire`. Geometrie (Playwright, 29.11.2026): Desktop
  1280×720, Fläche 734 px, Spalte 264 px rechts des Commit-Texts, Eintrag 4 px
  unter der Zeilenoberkante in Spurfarbe, Spurfläche = Zeilenhöhe (vorher
  44 px bei 63 px Zeile), Band an der Zeile gedeckelt auf 288 px, Spaltenkopf
  207 px; Handy 412×839, Blatt-Inhalt x 7–405, kein Querrollen.
  Geräteabnahme: [T000.42](../EPIC-000-testsuite-fuer-menschen.md)
- [x] **T91.12** Dark-Läufe als Trail verknüpfen (`entire trail link` bzw.
  `create`) — nur wenn Entire verbunden; sonst laut übersprungen. → AC-P91-8
  — Beleg: `ralph-hub.dark-trail.test.ts` (darin „AC-P91-8: …“),
  `modules/entire/service.test.ts` „T91.12: …“,
  `modules/dark-factory/factory.test.ts` „T91.12: Trail zum Lauf“, e2e
  `ralph-hub.spec.ts` (Geräteabnahme offen). Schreiben freigegeben
  per Nutzerentscheid 29.11.2026 (ADR-0132 Nr. 9); `trail create`/`link` nur
  gegen Attrappe (P000)

- [x] **T91.13** Läufe überstehen Neustart und Absturz (mit und ohne tmux),
  `goal-gate` eingeschlossen (BUG-0298); Wächter um die Schleife. → AC-P91-10 —
  Beleg: `modules/loops/dark-recovery.test.ts` „Recovery wartender
  Loop-Läufe“, `ralph-hub.resume.test.ts` „AC-P91-10: goal-gate übersteht den
  Neustart (BUG-0298)“, `ralph-hub.dark-autonomy.test.ts` „Wächter: …“
- [x] **T91.14** Selbstreparatur roter Gates, begrenzt durch
  `maxRepairAttempts`; nie bei Not-Aus, Merge am Connector vorbei oder nach der
  Merge-Freigabe. → AC-P91-11 — Beleg: `ralph-hub.dark-autonomy.test.ts`
  „AC-P91-11: Selbstreparatur“
- [x] **T91.15** Angehaltene Läufe: „Weiter“, „Übergeben“, neuer Start mit
  `weiterführen`/`neu beginnen`. → AC-P91-12 — Beleg:
  `ralph-hub.resume.test.ts` „AC-P91-12: …“, `modules/handover/handover.test.ts`
  „ADR-0133: …“, `modules/dark-factory/factory.test.ts` „ADR-0133:
  Wiederaufnahme und Vorgänger“, `e2e/specs/ralph-hub.spec.ts` „rotes CI → der
  Lauf repariert, hält an, und „Weiter“ führt ihn zum Merge (AC-P91-11/12)“
- [x] **T91.16** Anforderung rein, geprüftes Ergebnis raus: Auftrag aus Text,
  Epic oder Bug, festgehaltene Abnahmekriterien, Review-Urteil je Kriterium.
  → AC-P91-13 — Beleg: `ralph-hub.dark-autonomy.test.ts` „AC-P91-13:
  Anforderung → geprüftes Ergebnis“. Nur mit Agenten-Attrappe; ob ein echtes
  Modell gut plant und prüft, zeigt erst der Probelauf (P000)

- [x] **T91.17** Push-Ablehnung wird nachgearbeitet, rote CI-Jobs werden je
  Push einmal neu angestoßen, Protokolle bleiben vollständig. → AC-P91-14 —
  Beleg: `ralph-hub.dark-autonomy.test.ts` „pre-push-Hook lehnt ab …“,
  „CI-Wackler …“, „direkt nach dem Neuanstoß …“. Nur mit `gh`-Attrappe
  (ADR-0133 Nachtrag)
- [x] **T91.18** Ist die Basis weitergelaufen und passt der Branch nicht mehr
  konfliktfrei hinein, holt der Agent sie in den Branch; die Review prüft die
  Änderungen des Laufs gegenüber der aktuellen Basisspitze. → AC-P91-15 —
  Beleg: `ralph-hub.dark-base.test.ts` „AC-P91-15: Basis weitergelaufen“,
  Regression „außerhalb des Connectors“ in `ralph-hub.dark-merge.test.ts`.
  Nur mit `gh`- und Agenten-Attrappe (ADR-0133 Nachtrag)

Reihenfolge: T91.1 → T91.2 → T91.3 → T91.4 (Spur A). T91.5 → T91.6 → T91.7 →
T91.8 (Spur B, T91.8 nur mit Go). T91.9 → T91.10 → T91.11 → T91.12 (Spur C,
unabhängig von A/B bis auf T91.12).

## 5. Acceptance Criteria

- **AC-P91-1 (Trennung):** Ein `goal-gate`-Lauf endet weiterhin bei `wartend`
  ohne Push/Merge; nur `dark` geht weiter. Interaktive Sessions laden kein
  pstack, `.claude/skills/` ist unverändert (Inventartest grün).
- **AC-P91-2 (Merge nur bei Grün):** Ein Dark-Lauf merged nur, wenn `verify`,
  Review-Rolle und CI grün sind; jeder rote Pfad endet als `blocked` mit
  benanntem Gate. Kein Merge durch den Agenten selbst (Test: Agenten-Attrappe
  ruft `gh pr merge` → Lauf bricht laut ab).
- **AC-P91-3 (Policy eng):** `loops.start` bleibt für `agent:`/`bridge:`/
  `fleet:`/`display:`/`companion:` `deny`; der Akteur `automation` darf nur
  `ralph-hub` + `dark` auf Projekten der Allowlist.
- **AC-P91-4 (Bremsen):** Not-Aus stoppt neue Dark-Starts sofort; Tageslimit
  und Dedupe greifen und stehen in der Laufhistorie.
- **AC-P91-5 (pstack gekapselt):** Version gepinnt und im Lauf-Fingerprint;
  gesperrte Playbooks werden nicht ausgeführt; fehlt das Plugin, endet der
  erste Zug mit `loop.broken`.
- **AC-P91-6 (Beleg vor Standard):** Das Profil `pstack` wird erst Standard
  für Dark-Läufe, wenn die Serie „verbessert“ oder „kein messbarer Mehrwert
  bei weniger Tokens“ ergibt; sonst bleibt es wählbar, aber aus.
- **AC-P91-7 (Überblick):** Commits mit Entire-Trailer zeigen ihr
  Checkpoint-Abzeichen auch ohne Netz; mit Entire-Verbindung zeigt die
  Git-Seite je Branch Trail, Status und Timeline, ausgerichtet am Graphen.
- **AC-P91-8 (Ohne Entire nutzbar):** Ohne CLI/Login bleibt die Git-Seite
  voll nutzbar und zeigt „Entire nicht verbunden“; kein Fehler, kein Hänger.
- **AC-P91-9 (Gerät):** Handy-Darstellung (Blatt) und Desktop (Spalte) sind
  geometrisch belegt; die Sichtabnahme am Gerät ist nach
  [P000](../EPIC-000-testsuite-fuer-menschen.md) verschoben.

- **AC-P91-10 (Neustart):** Nach Hub-Neustart oder Absturz läuft jeder offene
  Loop-Lauf weiter, ohne zweite Review und ohne zweiten PR; beendete Läufe
  rühren nichts an.
- **AC-P91-11 (Selbstreparatur):** Ein heilbares rotes Gate führt höchstens
  `maxRepairAttempts` Mal zu Nacharbeit oder neuer Review; Not-Aus,
  Merge-Versuche und freigegebene Merges werden nie repariert.
- **AC-P91-12 (Nie verloren):** Ein angehaltener Lauf lässt sich wieder
  aufnehmen (durch alle Bremsen), übergeben (der Dark-Lauf endet dabei) oder
  am selben Ziel weiterführen bzw. neu beginnen.
- **AC-P91-13 (Anforderung erfüllt):** Ohne Auftrag beginnt nichts; gemergt
  wird nur, wenn die Review jedes festgehaltene Abnahmekriterium bestätigt.

- **AC-P91-14 (Selbstheilung am Rand):** Ein abgewiesener Push bei
  erreichbarem Remote führt zu Nacharbeit; ein einmaliger CI-Fehlschlag führt
  ohne Reparaturversuch zum Merge.
- **AC-P91-15 (Basis weitergelaufen):** Ein Konflikt mit der weitergelaufenen
  Basis führt zu einem Arbeitszug, der sie in den Branch holt; gemergt wird erst
  der gelöste, erneut geprüfte Stand — nie im Konflikt, nie nach der
  Merge-Freigabe. Commits des Laufs auf der Basis bleiben „außerhalb des
  Connectors“.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P91-16:** Wenn ein fehlerhafter Auslöser viele Dark-Läufe startet, dann muss der Hub Dedupe, Tageslimit, Not-Aus und Allowlist greifen lassen und ohne Review-Rolle nicht mergen (← PM91-1). Beweis: AC-P91-2/4-Tests; Policy-Tabellentest.
- **AC-P91-17:** Wenn die Tests eine Dark-Änderung nicht abdecken, dann muss die Review-Rolle den fehlenden Testanker ablehnen und der Lauf ohne Merge enden (← PM91-2). Beweis: Review-Rolle-/Diff-Limit-Tests; Repo-Regel Bugfix→roter Test.
- **AC-P91-18:** Wenn ein pstack-Playbook eigene Merges oder Loops neben Ralph anstößt, dann muss die Sperrliste greifen und der Lauf mit `loop.broken` bzw. hartem Abbruch enden (← PM91-3). Beweis: AC-P91-2/5-Tests.
- **AC-P91-19:** Wenn Upstream pstack-Namen ändert, dann muss der gepinnte Fingerprint den Lauf ablehnen, bis ein neuer `repoVariant`-Vergleich freigegeben ist (← PM91-4). Beweis: Pin-/Fingerprint-Test.
- **AC-P91-20:** Wenn Entire-CLI oder -Login fehlt bzw. die API zu langsam ist, dann muss die Git-Seite offline nutzbar bleiben und „Entire nicht verbunden“ zeigen, ohne Fehlerhang (← PM91-5). Beweis: AC-P91-7/8-Tests.
- **AC-P91-21:** Wenn der Akteur `automation` um weitere Aktionen erweitert werden soll, dann muss der Policy-Tabellentest rot werden, bis ein ADR die Erweiterung dokumentiert (← PM91-6). Beweis: AC-P91-3 Policy-Tabellentest.


## 6. Premortem

**Ende P91, gescheitert. Warum?**

1. **PM91-1 Merge-Lawine:** Ein fehlerhafter Auslöser startet viele Dark-Läufe, die
   kleine, „grüne“ aber falsche Änderungen mergen. Mitigation: Dedupe pro
   Ziel, Tageslimit, Not-Aus, Allowlist, Review-Rolle als Pflicht-Gate.
2. **PM91-2 Grün ist nicht richtig:** Tests decken die Änderung nicht ab. Mitigation:
   Review-Rolle prüft Testanker je Aufgabe; Bugfixes brauchen einen Test,
   der ohne Fix scheitert (Repo-Regel); Diff-Größenlimit für Dark-Merges.
3. **PM91-3 Zwei Schleifen:** pstack-Playbooks treiben eigene Merges/Loops neben
   Ralph. Mitigation: Sperrliste gegen gepinnte Version, Test (AC-P91-2/-5).
4. **PM91-4 pstack-Drift:** Upstream ändert Namen schnell (0.15.x). Mitigation:
   Pin + Fingerprint; Update nur als neuer `repoVariant`-Vergleich.
5. **PM91-5 Entire als Abhängigkeit:** CLI/Login fehlt, API langsam. Mitigation:
   Trailer-Zuordnung offline, Cache, Zeitlimit, „nicht verbunden“-Zustand.
6. **PM91-6 Policy-Aufweichung schleicht sich ein:** Der Akteur `automation` wird
   später für mehr benutzt. Mitigation: Policy-Tabellentest listet seine
   einzige erlaubte Aktion; jede Erweiterung braucht einen ADR.

## 7. Definition of Done

- T91.1–T91.7 und T91.9–T91.18 erledigt, AC-P91-1…5, -7…8 und -10…15 je durch
  benannten Test belegt; T91.8/AC-P91-6 entweder mit Serienbericht oder
  ausdrücklich bis zum Go vertagt.
- ADR gemergt; [docs/loops.md](../docs/loops.md), [docs/entire.md](../docs/entire.md)
  und `docs/configuration.md` (Not-Aus, Limits, Allowlist) nachgezogen.
- Gate grün (gezielte Tests + lint/typecheck); Geräteabnahme in P000.
- Retro angehängt.

## Retro (1.1.2027)

Zeitraum 29.11.2026 – 1.1.2027 · 21 gemergte PRs mit P91-Bezug im Titel (Entwurf #490/#491 am
29.11.; Bau #516, #518, #539, #555 und ADR-0133 am 30.11.; Störfall-Nachtrag #730 am 3.12.) ·
Abgleich gegen die 21 ACs (15 + sechs Störfall-ACs), die sechs Premortem-Risiken und den
Git-Verlauf. Nachweis am 1.1.2027 auf dem Baum von `dff45e0f5`: die 29 im Epic benannten
Testdateien mit Vitest (335 Tests grün) und `e2e/specs/{ralph-hub,git-graph-entire}.spec.ts`
ohne Retry (14 bestanden; „AC-P91-7/-9: Spalte rechts neben dem Graphen“ ist im Projekt
`mobile` bestimmungsgemäß übersprungen und im Projekt `desktop` grün). Während der Phase
entstandene und behobene Defekte: BUG-0298, BUG-0334, BUG-0337 bis BUG-0341, BUG-0348,
BUG-0369 — alle `done`.

### AK-Matrix

```text
AC-P91-1:  🟢 — Beleg: ralph-hub.dark.test.ts „AC-P91-1: Trennung“; ralph-hub.pstack.test.ts „Plugin liegt
                        im Loop-Run, nicht im Repo-Root und nicht in .claude/skills; Fingerprint im Lauf“
AC-P91-2:  🟢 — Beleg: ralph-hub.dark-ci.test.ts, ralph-hub.dark-merge.test.ts, ralph-hub.dark-k7.test.ts;
                        e2e/specs/ralph-hub.spec.ts „Mensch startet dark mit Bestätigung → alle Gates grün,
                        genau ein Merge durch den Connector (AC-P91-2)“
AC-P91-3:  🟢 — Beleg: packages/contracts/test/approvals/policy.test.ts „policy table — Dark Factory
                        (EPIC-P91 T91.4, ADR-0129 §5)“; loops/dark-wiring.test.ts; automations-dark.test.ts;
                        Spec „„Bug angelegt“ startet per Automation … (AC-P91-3, K7)“
AC-P91-4:  🟢 — Beleg: dark-factory/factory.test.ts (Dedupe, Tageslimit, Not-Aus), triggers.test.ts,
                        automations/dark-events.test.ts
AC-P91-5:  🟢 — Beleg: ralph-hub.pstack.test.ts „AC-P91-5: pstack gekapselt“ (drei Fälle, darunter „fehlt
                        das Plugin, endet der erste Zug mit loop.broken“); contracts automation.test.ts
                        „Profil pstack ist optional am Loop-Ziel“
AC-P91-6:  ⚪ bewusst vertagt — Beleg: DoD §7 („ausdrücklich bis zum Go vertagt“); Korpus und Vorbereitung
                        stehen (scripts/eval/corpus.json: dark-worktree, finish-gate-evidence,
                        loop-notify-status, loop-session-title; Messlauf 2026-12-02-p91-pstack-eval-
                        vorbereitung.md). pstack bleibt wählbar und aus — AI-P91-1, P000 T000.93
AC-P91-7:  🟢 — Beleg: git-graph/build.test.ts „T91.9: Entire-Checkpoint-Trailer je Commit, ohne Netz“;
                        pwa git-graph/trail-view.test.tsx „Checkpoint-Abzeichen (AC-P91-7)“; Spec
                        „AC-P91-7/-9: Spalte rechts neben dem Graphen …“
AC-P91-8:  🟢 — Beleg: entire/service.test.ts („AC-P91-8: …“, „T91.12: …“), entire.integration.test.ts;
                        ralph-hub.dark-trail.test.ts „AC-P91-8: …“; Spec „AC-P91-8: hängt Entire, steht der
                        Graph trotzdem sofort“
AC-P91-9:  🟢 — Beleg: Spec „AC-P91-9: am Handy liegt der Trail im Blatt …“; Geometrie vom 29.11.2026
                        (T91.11). Sichtabnahme am Gerät: P000 T000.42
AC-P91-10: 🟢 — Beleg: loops/dark-recovery.test.ts „Recovery wartender Loop-Läufe“; ralph-hub.resume.test.ts
                        „AC-P91-10: goal-gate übersteht den Neustart (BUG-0298)“; Spec „… Hub-Neustart in
                        der CI-Wartezeit ergibt keinen zweiten PR“
AC-P91-11: 🟢 — Beleg: ralph-hub.dark-autonomy.test.ts „AC-P91-11: Selbstreparatur“; Spec „rotes CI → der
                        Lauf repariert, hält an … (AC-P91-11/12)“
AC-P91-12: 🟢 — Beleg: ralph-hub.resume.test.ts „AC-P91-12: …“; sessions/handover.test.ts „ADR-0133: …“;
                        dark-factory/factory.test.ts „ADR-0133: Wiederaufnahme und Vorgänger“
AC-P91-13: 🟢 — Beleg: ralph-hub.dark-autonomy.test.ts „AC-P91-13: Anforderung → geprüftes Ergebnis“
                        (Agenten-Attrappe; echtes Modell: P000 T000.52)
AC-P91-14: 🟢 — Beleg: ralph-hub.dark-autonomy.test.ts „pre-push-Hook lehnt ab …“, „CI-Wackler …“
AC-P91-15: 🟢 — Beleg: ralph-hub.dark-base.test.ts „AC-P91-15: Basis weitergelaufen“; Regression
                        „außerhalb des Connectors“
AC-P91-16: 🟢 — Beleg: triggers.test.ts „außerhalb der Allowlist läuft kein Befehl; der Grund ist sichtbar“;
                        factory.test.ts (Dedupe, Tageslimit, Not-Aus); dark-merge.test.ts (kein Merge ohne
                        Gates); Policy-Tabelle (AC-P91-3). Kein Vorfall dieser Art in bugs/
AC-P91-17: 🟢 — Beleg: ralph-hub.test.ts „BUG-0259/ADR-0113: blockierte Review beendet den Lauf laut
                        (Level 2)“; ralph-hub.dark-slices.test.ts „ein Slice über 20 000 Zeilen endet
                        blocked, ohne PR“; Repo-Regel Bugfix → roter Test
AC-P91-18: 🟡 — Beleg: ralph-hub.pstack.test.ts „Fingerprint bindet Version und Revision“ (gepinnte
                        Sperrliste) und „Prompt nennt poteto-mode und die Sperrliste“. Die Sperrliste
                        wirkt als Text im Prompt; ein mechanischer Abbruch, wenn ein Playbook
                        trotzdem einen Loop anstößt, ist nicht belegt. Merges neben dem Connector fängt
                        der Wächter aus AC-P91-2 (Regression „außerhalb des Connectors“) — AI-P91-2
AC-P91-19: 🟢 — Beleg: ralph-hub.pstack.test.ts „Fingerprint bindet Version und Revision“ (0.15.49,
                        40-stellige Revision); ein Update ist eine Code-Änderung, der Fingerprint steht je
                        Lauf („… Fingerprint im Lauf“)
AC-P91-20: 🟢 — Beleg: entire/service.test.ts und entire.integration.test.ts („nicht verbunden“,
                        Zeitlimit); Spec „AC-P91-7/-8: ohne Entire-Login bleiben Abzeichen und Git-Seite
                        nutzbar“
AC-P91-21: 🟢 — Beleg: policy.test.ts „policy table — Dark Factory (…)“; EPIC-P96 erweiterte den Akteur
                        für Dark Fabric nur mit ADR-0143 — zweite Tabelle „Dark Fabric Child-Admission“
```

19 🟢 · 1 🟡 · 0 🔴 · 1 ⚪

### Premortem

Keines der sechs Risiken trat als Störfall ein. Drei verdienen einen Satz:

- **PM91-2 (Grün ist nicht richtig):** Nicht als falscher Merge eingetreten, aber am Rand: Der
  Reparatur-Agent sah den Fehler nicht (BUG-0341) und ein Lauf verbrannte Züge an Menschen-Gates
  (BUG-0338). Beides behoben; `maxRepairAttempts` und die Sichtbarkeit des Fehlers sind getestet
  (AC-P91-11).
- **PM91-3 (Zwei Schleifen):** Nicht eingetreten — die Sperrliste ist aber nur Prompt-Text
  (AC-P91-18 🟡).
- **PM91-6 (Policy-Aufweichung):** Der Akteur wurde erweitert (EPIC-P96, Dark Fabric) — mit
  ADR-0143 und einer zweiten Policy-Tabelle, so wie das Risiko es verlangt.

### Erkenntnisse

1. **Der Bau lag an einem Tag, das Geradeziehen dauerte eine Woche.** Beleg: #516, #518, #539,
   #555 und ADR-0133 am 30.11.; danach neun Defekte an den Rändern eines echten Laufs
   (Checkout-Zustand BUG-0334, Betriebsart unter Last BUG-0337, Menschen-Gates BUG-0338,
   Meldungsflut BUG-0339/0340, Recovery BUG-0298). Lehre: Attrappen belegen die Gates, nicht den
   Zustand eines echten Checkouts — deshalb der Probelauf am echten Ziel (T000.52).
2. **Entire-Trails sind ausschließlich gegen Attrappen belegt.** Beleg: T91.10 und T91.12 („es gab
   keinen echten Trail“, `trail create`/`link` nur gegen die Attrappe `e2e/support/bin/entire`).
   Die Sichtabnahme mit echtem Trail bleibt offen (T000.42).
3. **Der Störfall-Nachtrag von EPIC-P98 kostete keinen neuen Code.** Beleg: #730; AC-P91-16…21
   zeigen auf vorhandene Tests, eine Lücke wurde erst bei der Retro sichtbar (AC-P91-18).
4. **pstack bleibt wählbar und aus.** Beleg: `parseProfile` (Vorgabe `none`), AC-P91-6 ⚪; die Serie
   lief nicht, weil Go und Budget fehlen — nicht, weil der Vergleich nicht vorbereitet wäre.

### Action Items

```text
AI-P91-1: Eval-Serie Ralph-dark ohne/mit pstack (T91.8, AC-P91-6) nach ausdrücklichem Go und mit
          Budget als eigener Auftrag fahren; Vorbereitung vom 2.12.2026 ist weiter gültig
          — zurück als: P000 T000.93 (Entscheidung), danach neuer Auftrag
AI-P91-2: Vor einem Go für pstack klären, ob die Sperrliste mechanisch wirken muss (Playbook stößt
          einen Loop an): heute nur Prompt-Text — zurück als: Prüfauftag in P000 T000.93
AI-P91-3: Dark-Factory-Probelauf mit echtem Agenten gegen ein freigegebenes Ziel, Not-Aus und
          Abzeichen — zurück als: P000 T000.52
AI-P91-4: Entire-Trails am Gerät mit echtem Trail (Handy, PC) — zurück als: P000 T000.42
```
