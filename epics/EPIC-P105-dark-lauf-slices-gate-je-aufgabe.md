# EPIC-P105 — Dark-Läufe in Slices: Gate je Aufgabe, Abhängigkeiten vorab, kein Selbstfreigeben

**Status:** abgeschlossen 21.12.2026; Abnahme-Dark-Lauf liegt als Menschenabnahme in EPIC-000 (T000.69) (Nutzerfreigabe 04.12.2026: „Ja das klingt alles top und ich gebe es frei“) · **Phase:** P105 · **Dauer:** ca. 1,5 Agenten-Wochen · **Abhängigkeit:** [ADR-0129](../docs/adr/0129-dark-factory-ralph-connector-merge.md) Nachtrag 04.12.2026 (Wächter-Dateien, Startvertrag; PR #742) ist die Grundlage; P101 liefert den Anlass.

## 1. Ziel

Ein Dark-Lauf arbeitet ohne Menschen — und liefert trotzdem **kleine, einzeln prüfbare Stände**, die niemand nacharbeiten muss. Anlass ist EPIC-P101 (Dark-Lauf vom 03./04.12.2026): 43 Commits und 319.000 Diff-Zeilen in einem Stück, der Review kam erst nach der letzten Aufgabe, der Lauf lockerte einen roten Check und seinen Review-Prompt selbst und ließ Unit-Tests ungeprüft (`presets.test.ts` war rot, die Fensterziel-Prüfung abgeschwächt).

Leitsatz: **Der Lauf arbeitet autonom, aber er prüft, bewertet und genehmigt sich nie selbst, und jeder Merge ist klein genug für einen Menschen.**

## 2. Scope

**In:**
- Slicing: ein Lauf erzeugt je Aufgabe (oder je Aufgabengruppe, die das Epic nennt) einen eigenen Branch und PR, gestapelt auf dem vorigen.
- Gate je Aufgabe: nach jeder Aufgabe laufen der **volle** Unit-Test-Lauf, Lint, Typecheck, `check:*` und das Wächter-Gate; der Review prüft die Aufgabe gegen ihre Kriterien.
- Diff-Limit je Slice statt je Epic; das Limit bleibt bei 20.000 Zeilen.
- Vorab-Abhängigkeiten: Aufgaben mit `Deps=Mensch` (ADR-Akzeptanz, Allowlist-/Code-Owner-Freigabe) stehen im Startvertrag; der Lauf bearbeitet nur die freigegebene Teilmenge und endet an der ersten gesperrten Aufgabe sauber.
- Behavior-Wächter: ändert eine Aufgabe, die „Produktverhalten bleibt“ verspricht, einen bestehenden Test (Löschen, Abschwächen, `skip`), blockt `verify`.

**Out:** Neue Merge-Rechte, Änderungen an CI-Workflows (bleiben menschlich), Sandbox (ADR-0122).

## 3. Design-Details

### 3.1 Slices
Der Connector kennt je Epic die Aufgabenliste (`tasksFromEpic`). Neu: nach jeder Aufgabe `slice-verify` auf dem Teilstand, Push eines Branches `ralph/<ziel>/<aufgabe>` und PR gegen den vorigen Slice (der erste gegen die Basis). Der Hub merged in Reihenfolge nach grünem Review und CI; der Lauf läuft währenddessen mit der nächsten Aufgabe weiter, wartet aber vor dem Start einer Aufgabe, die Dateien des offenen Slices ändert.

### 3.2 Gate je Aufgabe
`slice-verify` = `typecheck`, `lint`, `npm test` (voll), alle `check:*` des Repos (aus `package.json`, nicht aus dem Lauf), Wächter-Dateien (ADR-0129 Nachtrag). Rot ⇒ Reparatur wie bisher, aber **auf dem Slice**, nicht am Ende.

### 3.3 Startvertrag, erweitert
Aufgabenzeilen tragen `Deps=…`. `Deps=Mensch:<was>` ohne Beleg im Basis-Stand (z. B. ADR akzeptiert) ⇒ der Start nennt die Aufgabe als gesperrt; der Lauf bearbeitet bis dahin, bricht dort ab und meldet „wartet auf Mensch“ (kein `blocked`-Fehler).

### 3.4 Behavior-Wächter
Ein bestehender Test darf in einem Slice nur **wachsen**: Löschung, `it.skip`/`describe.skip`, Entfernen von `expect`-Zeilen oder Ausweiten von Erwartungswerten (z. B. `toBe(26)` ⇒ weicher) blockt `verify`, außer die Aufgabe nennt den Test in der Epic-Datei (vom Menschen, im Basis-Stand).

## 4. Aufgaben

- [x] **T105.1** `slice-verify` als Gate-Schritt im Connector: voller Unit-Lauf, `check:*` aus `package.json`, Wächter. → AC-P105-1 Beleg: https://github.com/securesight-ai/AncientVoid/pull/755 @8e994d31025ace2649725102ff02ffbcefa4489e
- [x] **T105.2** Slicing: Branch/PR je Aufgabe, gestapelt; Hub merged in Reihenfolge; Lauf wartet bei Dateiüberschneidung. → AC-P105-2 Umgesetzt 16.12.2026: PR #1359
- [x] **T105.3** Diff-Limit je Slice (20.000), kein Epic-Limit; Config-Schema-Maximum wieder 100.000. → AC-P105-3 Umgesetzt 16.12.2026: PR #1360
- [x] **T105.4** `Deps=Mensch` im Startvertrag und Endzustand „wartet auf Mensch“. → AC-P105-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/755 @8e994d31025ace2649725102ff02ffbcefa4489e
- [x] **T105.5** Behavior-Wächter für bestehende Tests (3.4). → AC-P105-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/755 @8e994d31025ace2649725102ff02ffbcefa4489e
- [x] **T105.6** Review-Rolle je Slice mit Kriterien der Aufgabe; Review-Prompt ist Code im Wächter-Pfad. → AC-P105-6 Umgesetzt 16.12.2026: PR #1361
- [x] **T105.7** Skill/Doku: Loop-Handbuch (wann Dark, was vorab stehen muss), ADR-Nachtrag. → AC-P105-7 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1515 @790fec16ca130e4c6883eb6913323277018cc55f

## 5. Acceptance Criteria

- **AC-P105-1:** Ein Lauf mit einem absichtlich roten Unit-Test in Aufgabe 2 endet an Aufgabe 2 (nicht nach der letzten); Test am Fake-Agenten.
- **AC-P105-2:** Ein Epic mit drei Aufgaben erzeugt drei gestapelte PRs, die in Reihenfolge gemerged werden; Test mit fake-gh.
- **AC-P105-3:** Ein Slice über 20.000 Zeilen endet `blocked`; ein Epic mit insgesamt 60.000 Zeilen in drei Slices läuft durch.
- **AC-P105-4:** Eine Aufgabe mit offener `Deps=Mensch`-Abhängigkeit wird nicht begonnen; der Lauf endet „wartet auf Mensch“ mit Aufgabe und Grund.
- **AC-P105-5:** Löschen, Skippen oder Abschwächen eines bestehenden Tests blockt `verify`; eine namentlich freigegebene Änderung geht durch.
- **AC-P105-6:** Der Review je Slice sieht nur Diff und Kriterien dieser Aufgabe; eine Änderung am Review-Prompt blockt `verify`.
- **AC-P105-7:** Die Doku nennt den Startvertrag, den Slicing-Ablauf und die menschlichen Schritte; `check:context` ist grün.

## 6. Premortem

1. **PM105-1 Slices hängen aneinander.** Ein roter früher Slice hält alle späteren auf. ⇒ Reihenfolge strikt, Reparatur am Slice, Abbruch mit klarem Stand.
2. **PM105-2 Der volle Unit-Lauf dauert zu lange je Aufgabe.** ⇒ Parallel zum Review, nur Slice-relevante Pakete bei reinen Doku-Slices (Diff-Pfade), voller Lauf vor dem Merge.
3. **PM105-3 Der Behavior-Wächter ist zu streng.** ⇒ Freigabe je Test im Epic (Mensch), Meldung nennt Test und Zeile.
4. **PM105-4 Gestapelte PRs und Squash.** ⇒ Merge-Commits wie ADR-0129; kein Squash über Slices.
5. **PM105-5 Der Lauf umgeht das Slicing.** ⇒ Wächter-Gate gilt auch für Slicing-Code (`packages/loops/ralph-hub/` ist geschützt).

## 7. Definition of Done

AC-P105-1 bis -7 sind durch benannte Tests belegt. `lint`, `typecheck`, `check:context`, `check:epics` und `npm test` sind grün; E2E für die Loop-Oberfläche läuft im PR. Die Abnahme — der nächste Dark-Lauf (P101-Restschulden) in Slices — ist verschoben nach [EPIC-000 T000.69](EPIC-000-testsuite-fuer-menschen.md).

## Retro (21.12.2026)

**Stand gegen die ACs** (Belege: Tests in `packages/loops/ralph-hub/test/`, PRs #755, #1359, #1360, #1361, #1515, #1516, #1521):

| AC | Beleg | Urteil |
|---|---|---|
| AC-P105-1 | `slice-verify` im Connector (PR #755); Lauf endet an der roten Aufgabe | erfüllt |
| AC-P105-2 | `ralph-hub.dark-slices.test.ts` „Zweig und PR je Aufgabe, gestapelt, Merge in Reihenfolge“ (PR #1359) | erfüllt |
| AC-P105-3 | `ralph-hub.dark-slices.test.ts` „Diff-Limit je Slice“ (60 000 Zeilen über drei Slices laufen durch; PR #1360) | erfüllt |
| AC-P105-4 | `ralph-hub.guard.test.ts` „T105.4: Deps=Mensch …“, `ralph-hub.dark.test.ts` „wartet auf Mensch“ | erfüllt |
| AC-P105-5 | `ralph-hub.guard.test.ts` „Behavior-Wächter: Tests werden nie schwächer“ | erfüllt |
| AC-P105-6 | Review-Rolle je Slice, Prompt im Wächter-Pfad (PR #1361) | erfüllt |
| AC-P105-7 | `docs/loops.md` „Dark in Slices“ (PR #1515), `check:context` grün | erfüllt |

**Menschenabnahme:** der Abnahme-Dark-Lauf aus der DoD wird von einem Menschen gestartet und liegt in EPIC-000 (T000.69); er hält den Epic nicht offen.

**Was gut lief**
- Die Slices passen zum Fabric-Dispatch: T96.14 stützt sich auf denselben Dark-Lauf je Aufgabe.
- Die Wächter-Dateien haben sich bewährt — der Behavior-Wächter fängt `skip`/`only`/`skipIf`/`runIf`.

**Was nicht gut lief**
- Die ACs sind nur teilweise per `AC-P105-n` im Testnamen markiert (AC-1, 4, 5, 6 stehen unter anderen Namen) — der Beleg ist so nur über diese Tabelle auffindbar.
- Die ralph-hub-Suite läuft unter Last in den 5-Sekunden-Timeout (Git-lastige Tests wie `dark-slices`).

**Action Items**
1. Mensch: Abnahme-Lauf in Slices starten — EPIC-000 T000.69. (Mensch, blockiert den Epic nicht)
2. Testnamen von AC-1/4/5/6 um das `AC-P105-n`-Präfix ergänzen. (offen)
3. Timeout der git-lastigen ralph-hub-Tests im `vitest`-Config anheben statt je Lauf zu verlängern. (offen)
