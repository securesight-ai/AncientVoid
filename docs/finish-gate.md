# Abschluss-Wächter: `npm run finish-gate`

**Art:** how-to

„Fertig" ist ein Exit-Code, kein Urteil. Ein Pull Request gilt erst als
abgeschlossen, wenn **jede** Check-Zeile auf dem aktuellen Head grün ist — der
Required Check `verify` genauso wie der informative `e2e-pr` (PR #669 ging mit
rotem `e2e-pr` durch `main` und ließ eine Spec rot). Eine Aufgabe im Epic wird
erst mit Beleg abgehakt. Der Agent entscheidet das nicht; das Skript tut es,
deterministisch, ohne LLM: `gh` + `git`.

## Drei Befehle

```bash
npm run finish-gate -- check --pr 674            # Exit 0 = fertig · 1 = missing-Liste
npm run finish-gate -- merge --pr 674            # check, dann Auto-Merge; bei Rot kein Merge
npm run finish-gate -- tick  --pr 674 --epic P96 --tasks T96.14,T96.16
```

`check` liest `gh pr view --json …` und bewertet: PR offen, Basis `main`,
`MERGEABLE` (ein `UNKNOWN` direkt nach einem Push wird einmal nachgefragt),
`verify` grün, keine Check-Zeile mit `FAILURE`/`CANCELLED`/`TIMED_OUT`, nichts
Ausstehendes. `SKIPPED` gilt nicht. Die Ausgabe ist eine Liste mit Check und
Link — genau das, was noch fehlt; `--json` für Maschinen. `--allow-failed name`
ist ein benannter Ausnahmeantrag (Runner-Flake, siehe `docs/ci-runbook.md`),
kein Standard.

`merge` ist `check` mit anschließendem `gh pr merge --auto --merge
--delete-branch`. Der Merge passiert also erst, wenn GitHub den Required Check
grün sieht — und nur, wenn das Skript vorher alles andere grün gesehen hat.

`tick` setzt nach dem Merge den Beleg im Epic: aus `- [ ] **T96.14** …` wird
`- [x] **T96.14** … Beleg: <PR-URL> @<Merge-SHA>`. Das passiert in einem
Wegwerf-Worktree von `origin/main` als eigener Docs-PR mit Auto-Merge — das
Checkout des Aufrufers bleibt unberührt, und auf `main` wird nie direkt
committet. Stand und Epic-Datei kommen beide aus diesem Worktree: Liegt das
Checkout des Aufrufers hinter `main`, bleiben die Belege, die dort schon
gesetzt sind, unverändert. Vor dem Merge gibt es keinen Beleg (das Skript
bricht ab).

**`tick` dauert länger als `check` und `merge`** ([#1225](https://github.com/securesight-ai/AncientVoid/issues/1225)):
Der Push des Docs-PR läuft durch den pre-push-Hook (Lint, Typecheck,
`check:arch`, `check:di`), und dafür installiert das Skript die Abhängigkeiten
im Wegwerf-Worktree echt (`npm ci --no-audit --no-fund`). Ein geliehener
`node_modules` des Aufrufers zeigt mit seinen Workspace-Links in dessen
Arbeitsbaum — der Typecheck sieht dort jede Klasse doppelt, der Push scheitert.
Rechne mit einigen Minuten und mit Platz für eine volle Installation im
Temp-Verzeichnis (am 14.12.2026 gemessen: `npm ci` 6 s bei warmem Cache, der
Hook rund 75 s, rund 0,5 GB). Scheitert ein `git`- oder `gh`-Aufruf, zeigt das
Skript die letzten 20 Zeilen seiner Ausgabe je Kanal — bei einem roten Hook
steht die Ursache dort, nicht in der ersten Zeile.

**Bekannte Einschränkung** (BUG-0364, offen): Schlägt der Push trotzdem fehl,
bleibt der Ast `docs/beleg-<epic>-pr-<n>` im Repo des Aufrufers zurück, und ein
Wiederholungsaufruf für dieselbe PR scheitert an „a branch named … already
exists“. Dann den Ast von Hand löschen (`git branch -D`) und erneut aufrufen.

## Im Pipeline-Betrieb: Label `automerge`

Ein PR mit dem Label **`automerge`** braucht keinen Menschen und keinen Agenten
am Merge-Knopf: `automerge.yml` prüft ihn nach jedem Ende der `ci`-Workflow-Läufe (`workflow_run`)
und beim Setzen des Labels mit `finish-gate merge --pending-ok --ignore gate` —
den eigenen Check lässt er beiseite, er ist während der Prüfung ausstehend. Solange Checks
laufen, wartet er; ist alles grün, stellt er den Auto-Merge; ist etwas rot,
meldet der Lauf es und es wird nicht gemerged. Der Wächter läuft dabei in der
Version von `main`, nicht in der des PRs.

Das Label ist die Freigabe „darf alleine mergen, wenn alles grün ist". Seit
16.12.2026 setzt `automerge.yml` es selbst, wenn ein Nicht-Draft-PR gegen `main`
geöffnet wird oder bereit wird (`opened`, `reopened`, `ready_for_review`). Opt-out:
den PR als Draft öffnen oder das Label entfernen (ein späteres Entfernen setzt der
Wächter nicht erneut, nur ein neues `opened`/`reopened`/`ready_for_review`). Fork-PRs
bekommen das Label nicht (kein Schreibrecht) und brauchen es von Hand. `gh pr merge --auto` allein genügt
nicht: es wartet nur auf den Required Check, und so gingen #669 und #680 mit
rotem `e2e-pr` durch `main`.

**Ein Wächter-Merge löst keine `push`-Workflows aus** (BUG-0372), weil der
Wächter mit dem Token des Laufs merged. `pipeline-sync` gleicht das über
seinen Takt nach (alle zehn Minuten). Verknüpfte Issues (`Fixes #n`) schließen
nach einem Wächter-Merge nicht von selbst und werden bei Bedarf von Hand
geschlossen.

## Regel K3 in `check:epics`

Ein Epic, das die Zeile `**Abschluss-Wächter:** finish-gate` trägt, darf
Aufgaben (Zeilen mit `**T<n>.<m>**`) nur mit `Beleg: <PR-URL> @<40-hex>`
abgehakt haben. `npm run check:epics` meldet sonst Drift `K3` — und `verify`
wird rot, also repariert der Loop es („zurück auf `[ ]`"). DoD- und
Startchecklisten-Punkte ohne Task-Kennung brauchen keinen Beleg. Epics ohne
die Zeile bleiben unberührt (Opt-in; Altlasten werden nicht rückwirkend rot).

## Im Dark-Lauf (`ralph-hub`)

- Regel 8 im Prompt: der Agent hakt nichts selbst ab und schreibt keinen Beleg.
  Was erledigt ist, steht in der State-Datei (`tasks_done`).
- Nach dem Merge ruft der Hub `finish-gate tick` mit PR, Epic und den
  erledigten Aufgaben aus der State-Datei — im Projekt-Checkout, mit dem
  `gh` des Hub. Das Ergebnis steht als `loop.evidence` im Verlauf (`ok: true`
  mit Docs-PR, oder `ok: false` mit Grund). Fehlt das Skript im Projekt oder
  scheitert der Aufruf, bleibt es bei der Notiz — der Merge selbst steht.
  Der Hub gibt dem Aufruf 240 s (`COMMAND_TIMEOUT_MS * 2`); `npm ci` und
  pre-push-Hook müssen hineinpassen.
- Hat der Agent trotzdem abgehakt, wird `check:epics` im PR rot; seit
  [PR #682](https://github.com/securesight-ai/AncientVoid/pull/682) nennt die
  Check-Run-Annotation den Guard (`check:epics ist rot`), und der
  Reparatur-Agent bekommt sie als Grund.

## Was der Wächter nicht entscheidet

Ob die Acceptance Criteria *inhaltlich* erfüllt sind, messen die Gates nicht
(`gates`-Skill). Der Wächter erzwingt, dass die Messung stattgefunden hat,
bevor etwas „fertig" heißt; die inhaltliche Prüfung bleibt `pr-review`. Für
Fabric-Projekte ist das Release-Gate (`packages/core/src/modules/fabric/release-gate.ts`)
die Generalisierung: Evidence auf dem integrierten Kandidaten, Trust-Domain
statt Best-of.
