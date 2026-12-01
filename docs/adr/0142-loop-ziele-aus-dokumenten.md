# ADR-0142 — Loop-Ziele kommen aus den Dokumenten des Projekts

Status: angenommen (Nutzerauftrag 01.12.2026: „Loops sollen PRD, EPIC, ADR etc. Dokumente
automatisch erkennen, und man sieht sie als Liste mit Suchfunktion") · Bezug: ADR-0140
(Standard statt Freitext), ADR-0141 (der Dark-Lauf zieht selbst), EPIC-P88 T88.8b.

## Kontext

Das Ziel eines `ralph-hub`-Laufs war Freitext („Ziel (Epic, Bug oder neuer Kurzname)"). Wer
`Epic-96` tippt, meint `EPIC-P96` — die Kennung muss man kennen. Aufgaben (`T96.1`) waren nur
mit einem von Hand geschriebenen Auftrag ein Lauf; ADRs und die PRD waren gar keine Ziele. Das
Repo trägt seine Ziele längst: Epics mit ihren Aufgaben, Bugs, ADRs, die PRD.

## Entscheidung

1. **Der Connector erklärt und listet.** `LoopConnector.listTargets?(project)` liefert
   `LoopTarget[]` (`id`, `kind`, `label`, `path`, `done?`); die Art ist der Wortschatz des
   Loops. `LoopOption.kind: "target"` markiert die Ziel-Option; die Contract-Suite verlangt für
   sie `listTargets`.
2. **ralph-hub** liest `epics/` (Epics `EPIC-P<n>` mit jeder Aufgabe `T<n>.<m>` — `done` bei
   `[x]`), `bugs/` (`BUG-<n>`, `done` bei `status: done|wont-fix`), `docs/adr/` (`ADR-<n>`) und
   die PRD (`epics/*PRD*` → `PRD`) — aus dem Checkout des Projekts. Der Lauf selbst arbeitet von
   `origin/<Basis>` (ADR-0141); ein nur lokal vorhandenes Dokument scheitert dort laut
   („Kein Auftrag").
3. **Neue Zielarten.** Ein ADR: Auftrag ist „ADR umsetzen" samt Pfad und gekürztem Text. Eine
   Aufgabe: Auftrag ist die Aufgabenzeile aus ihrem Epic samt der Abnahmekriterien, die sie nennt
   (`→ AC-P96-1/2/5`) — ein Task ist damit ohne getippten Auftrag ein Lauf. `hasTargetFile` kennt
   `docs/adr/` (nach Nummer) und die PRD; `prepare()` prüft Aufgaben per `git grep` auf der Basis.
4. **Hub:** `GET /api/loops/:id/targets?project=` — lesend (Policy `read`), der Pfad nur
   innerhalb der `projectRoots`. Wie `/api/loops` nicht fleet-routbar.
5. **Oberfläche:** Die Ziel-Option bleibt ein Textfeld (neue Kurznamen) und bekommt eine
   einklappbare Liste mit Suche (Kennung, Art, Titel — jedes Wort muss treffen) und Art-Filter;
   Offene vor Erledigten, höchstens 50 Treffer mit Hinweis. Ein Antippen setzt die Kennung ins
   Feld.

## Folgen

- Ein Ziel wird gewählt, nicht erinnert; Tippfehler wie `Epic-96` verschwinden.
- „Ein Task = ein Lauf" braucht keinen von Hand geschriebenen Auftrag mehr.
- Die Liste zeigt den Stand des gewählten Checkouts, nicht der Basis.
- Andere Loops können eigene Ziele listen (Contract-Option); ohne `listTargets` bleibt das Feld.

## Beleg

`packages/loops/ralph-hub/test/ralph-hub.targets.test.ts` (Liste, Aufträge für Aufgabe und ADR,
`hasTargetFile`), `apps/hub/test/modules/loops/loop-targets.test.ts` (Route: lesen, Wurzeln,
Fehlertöne), `apps/pwa/test/features/loops/loop-form.test.ts` (`filterTargets`),
`e2e/specs/ralph-hub.spec.ts` (Liste, Suche, Antippen, Start mit gewählter Kennung).
