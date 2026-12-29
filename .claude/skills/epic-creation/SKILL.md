---
name: epic-creation
description: Scaffoldet neue EPIC-Pn-Dateien nach dem bestehenden Muster (Ziel/Scope/Design-Details/Aufgaben/AC/Premortem/DoD). Aktiv bei „neues Epic", „P5 planen", „Feature planen". Kein epic.yaml, kein PM-Board — Git/Markdown ist SSOT.
---

# Skill: epic-creation

Querschnitts-Regeln: [`AGENTS.md`](../../../AGENTS.md) ("Epic-Gating: P(n)
startet erst, wenn die Exit-Kriterien von P(n-1) grün sind"). Feinscoping
einer einzelnen Aufgabe innerhalb eines Epics: [`concept-phase`](../concept-phase/SKILL.md).

## Zweck

Eine neue Phase (`EPIC-Pn`) wird nach dem in diesem Repo bereits etablierten,
schlanken Schema angelegt — kein 8-Schritt-Apparat, kein separates Manifest.
Vorbild: [`epics/done/EPIC-P3-adapter-flotte-sprachsuche.md`](../../../epics/done/EPIC-P3-adapter-flotte-sprachsuche.md)
(reichste Struktur bisher).

## Wann benutzen (Trigger)

- „neues Epic", „P5 planen", „Feature-Phase aufsetzen".

**Nicht:** Story-/Task-Feinscoping innerhalb einer bestehenden Phase
(`concept-phase`); Bugfix (`bugfix`).

## Hard Rules

- ✅ Premortem **nie überspringen** — auch bei „kleinen" Phasen.
- ✅ Epic-Gating: neue Phase referenziert die Exit-Kriterien der vorigen.
- ✅ Jede Aufgabe hat eine Messlatten-Referenz, wo eine existiert (K1–K10, PRD §9).
- ❌ Kein `epic.yaml`, kein PM-Board-Manifest, keine G1–G9-Liefergarantien —
  das ist Prozess-Overhead für dieses Repo, nicht die bestehende Praxis.
- ❌ Keine leere Phasen-Datei als Platzhalter.

## Das 7-Abschnitt-Schema

```markdown
# EPIC-Pn — <Titel>

**Status:** offen · **Phase:** Pn · **Dauer:** <Schätzung> · **Abhängigkeit:** P(n-1) grün

## 1. Ziel
## 2. Scope (In / Out)
## 3. Design-Details
## 4. Aufgaben (Checkliste T<n>.<m>)
## 5. Acceptance Criteria (AC-Pn-k)
## 6. Premortem (Failure-Modi + Mitigation)
## 7. Definition of Done
```

Vorlagenzeilen für Störfall-Paarung (Satzmuster und If–then-Form **nur** in
[`docs/stoerfall-kriterien.md`](../../../docs/stoerfall-kriterien.md) — hier
keine Muster-Zitate):

```markdown
## 6. Premortem
1. **PMn-1 ⟨Kurzname⟩:** ⟨Failure⟩. ⇒ ⟨Mitigation⟩.
   (oder: Planungsunsicherheit, kein Störfall — Begründung in einem Halbsatz)

## 5. Acceptance Criteria
- **AC-Pn-k:** <If–then-Satz laut Doku> (← PMn-1). Beweis: <Test|Spec|Sichtung>.
```

Review-Checkliste (kein Gate, AC-P98-1): Jeder Premortem-Punkt hat entweder
eine If–then-AC mit Rückreferenz und Beweis **oder** die ausdrückliche
Einordnung „Planungsunsicherheit, kein Störfall". Fehlt beides, nachtragen —
`scripts/epic-status.mjs --check` schlägt dafür nicht an.

## Startcheck

Vor dem Start eines Epics kurz PR-Stand und parallele Arbeit prüfen.

```bash
gh pr list --state open --limit 200 --json number,baseRefName,headRefName,isDraft,mergeStateStatus,autoMergeRequest
node apps/hubctl/src/cli.ts sessions
git worktree list
```

- Relevante PRs gegen `main` zuordnen. Bei belegten lokalen Gates Auto-Merge
  aktivieren und `verify` prüfen. Bei einem Stack Basis und Reihenfolge
  festhalten. Vor Integration muss der gegen `main` gerichtete PR alle
  vorgesehenen Änderungen mit grünem `verify` abdecken.
- Laufende Sessions und ihre Worktrees mit dem Scope abgleichen. Unabhängige
  Arbeit läuft parallel. Überlappende Änderungen oder fehlende Abhängigkeiten
  zuerst abstimmen. Ist Hub oder GitHub nicht erreichbar, bleibt der jeweilige
  Befund offen.
- Im Startvermerk kurz festhalten, welche PRs eingearbeitet sind, welche
  auf CI warten und welche Sessions denselben Bereich bearbeiten.

## Phasen/Prozess

1. **Startcheck und vorige Phase prüfen** — Exit-Kriterien/DoD von `EPIC-P(n-1)-*.md`
   tatsächlich grün? Sonst: Epic-Gating verletzt, nicht anlegen.
2. **Datei anlegen** unter `epics/EPIC-Pn-<kebab-titel>.md`, Schema oben
   ausfüllen. `epics/done/EPIC-P3-adapter-flotte-sprachsuche.md` als Formatvorbild
   nehmen (Design-Details-Unterabschnitte, nummerierte AC, 4-Punkt-Premortem).
   **Scope prüfen:** Jede Funktion in „In“ braucht einen benannten Nutzer und einen belegten Fall,
   sonst steht sie mit Grund in „Out“ (Skill `anti-over-engineering`). Passt sie nicht in den
   Ein-Satz-Kern des betroffenen Werkzeugs, wird sie ein eigenes kleines Werkzeug (Skill
   `standalone-tool-check`). Beide Ergebnisse stehen im Epic.
3. **Premortem**: mindestens 3–4 realistische Failure-Modi mit Mitigation —
   nicht generisch, sondern spezifisch für diese Phase.
4. **`epics/README.md`** aktualisieren (neue Phase verlinken, Status).
5. **E2E-Gate in die DoD**: jede DoD nennt „`npm run gate` lokal grün;
   GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün;
   jede neue UI-Funktion/jeder Ablauf mit Spec in `e2e/specs/`“. Rote CI
   allein wegen der Umgebung wird benannt, nie als Pass gezählt.
   Geltung: [`docs/testing-e2e.md`](../../../docs/testing-e2e.md).
6. **Erreichbarkeit als Teil der DoD**: ein Feature, das technisch fertig,
   aber nirgends registriert/erreichbar ist (z. B. ein Adapter, der nicht in
   `hub.config.json`/der README-Status-Matrix auftaucht), zählt nicht als
   done.
7. **Menschen-Abnahmen delegieren (seit 2026-11-18):** Braucht ein
   Acceptance-Kriterium einen Menschen (Gerät, echte Stimme, echten Remote,
   Nutzerauge), gehört der Punkt in das dauerhafte Sammel-Epic
   `EPIC-000-testsuite-fuer-menschen.md` (Eintragsformat dort, §3); das
   Epic schließt zu 100 % autonom mit Code + automatisierten Tests und trägt
   nur noch den Delegationsvermerk „→ nach P000 verschoben (T000.x)“ — der
   P000-Eintrag gehört in denselben PR (Format dort, §3); `check:epics` K4
   verlangt den Verweis und den Eintrag. P000 selbst öffnet nie.
8. **Issue-Verknüpfung als Teil der DoD (seit EPIC-P71):** Jeder Defekt-Task-PR
   trägt `Fixes #<nr>` im Body (auch Epic-Task-PRs), die Epic-Statuszeile führt
   ihre Tracker-Issue, und vor dem Abschluss werden alle Issues des Epics
   gesichtet/ggf. geschlossen — Lebenszyklus: `docs/issues.md`.

## Output-Format

```text
Epic: EPIC-Pn <titel>
Datei: epics/EPIC-Pn-<slug>.md
Abhängigkeit: EPIC-P(n-1) — <grün|offen>
Aufgaben: <n>
Premortem: <n> Failure-Modi
Index aktualisiert: epics/README.md <ja|nein>
```

## Determinismus-Checkliste

- [ ] Alle 7 Abschnitte vorhanden.
- [ ] Beim Abschluss: Statuszeile und Checkboxen auf echten Stand, `epics/README.md` nachgezogen, `npm run check:epics` grün.
- [ ] Premortem nicht übersprungen.
- [ ] Premortem-Punkte haben IDs (`PMn-k`); Störfälle haben If–then-AC mit `← PMn-k` und Beweis — sonst „Planungsunsicherheit" (siehe [`stoerfall-kriterien.md`](../../../docs/stoerfall-kriterien.md)).
- [ ] Abhängigkeit zur Vorphase explizit genannt.
- [ ] Kein `epic.yaml`, kein PM-Board-Bezug.

## Verweise

- [`docs/stoerfall-kriterien.md`](../../../docs/stoerfall-kriterien.md) — EARS-Muster und Paarung
- [`concept-phase`](../concept-phase/SKILL.md)
- [`retro`](../retro/SKILL.md)
- Agent: [`.claude/agents/epic-planner.md`](../../agents/epic-planner.md)
