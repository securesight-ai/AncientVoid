---
id: P0006
title: Main-Sync hält auf jede ungesicherte Datei, auch wenn der Merge sie nicht berührt
status: open
area: hub
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0006: Main-Sync hält auf jede ungesicherte Datei, auch wenn der Merge sie nicht berührt

**Suspected cause:** `MainSyncEngine.apply` übersprang bei jeder Zeile von
`git status --porcelain`, ohne zu fragen, ob der Merge diese Pfade mitbringt. Behoben mit
BUG-0480; offen ist der Nachweis am laufenden Hub.

## Attempts

- V1 2026-12-27
  - **Context:** omp mit GLM-5.4; Ereignisjournals des laufenden Hubs `9bd87fbeb`, Zeitraum
    2026-12-24T00:49Z bis 2026-12-27T08:25Z.
  - **Change:** Nur Messung: `workspace.main_sync_skipped` nach Grund zählen, `dirty-worktree`
    nach den Pfaden im Detail gruppieren.
  - **Why:** Der Nutzer sieht Main-Sync kaum ankommen; zuerst messen, woran es hakt.
  - **Hypothesis:** Die Übersprünge entstehen überwiegend an Dateien, die `origin/main` gar
    nicht mitbringt (unvertrackte Ablage, Hook-Wrapper).
  - **Expected (before the test):** Vorhergesagt aus der Messung vom 26.12. (131 Übersprünge in
    den letzten 2000 Ereignissen von 18 Sessions, 70 davon `?? output/`, 61 Hook-Wrapper): im
    größeren Fenster mehr Übersprünge als erfolgreiche Merges, mindestens die Hälfte davon nur
    wegen `?? output/` oder `.githooks/`.
  - **Result:** Bestätigt. 464 Übersprünge mit `dirty-worktree` in acht Sessions, 31
    erfolgreiche Merges. 124 nur `?? output/`, 149 nur die beiden Hook-Wrapper, 191
    ungesicherte Änderungen an Quelltext.
  - **Decision:** übernommen — Prüfung auf „was der Merge mitbringt“ umgestellt.
  - **Evidence:** `bugs/bug-0480-main-sync-haelt-nur-was-im-weg-steht.md`, „Logs“.

- V2 2026-12-27
  - **Context:** omp mit GLM-5.4; vitest; `MainSyncEngine` mit echtem Git; Code von `main`
    plus fünf neue bzw. geschärfte Fälle in `main-sync-engine.test.ts`.
  - **Change:** Nur Tests: unvertrackte Datei, die der Merge mitbringt; geänderte Datei, die er
    mitbringt; vorgemerkte Änderung; unberührte Dateien bei Fast-Forward und bei echtem Merge.
  - **Why:** V1 sagt wie oft, nicht ob git den Merge wirklich durchlässt.
  - **Hypothesis:** git lässt unberührte ungesicherte Dateien durch und verweigert nur, was der
    Merge anfasst.
  - **Expected (before the test):** Ohne Fix die zwei „unberührt“-Fälle rot (übersprungen statt
    angewendet); mit Fix alle fünf grün und die Dateien unverändert.
  - **Result:** Ohne Fix vier von fünf rot (die zwei „unberührt“-Fälle; zwei haltende mit der
    `git status`-Zeile statt des Pfads im Detail). Mit Fix grün, die ungesicherten Stände
    stehen danach unverändert.
  - **Decision:** übernommen.
  - **Evidence:** PR zu #1819.

- V3 2026-12-27
  - **Context:** omp mit GLM-5.4; Playwright gegen den E2E-Hub, Handy- und Desktop-Projekt.
  - **Change:** Keine neue Zeile: `e2e/specs/main-sync-session.spec.ts` und
    `e2e/specs/main-sync-settings.spec.ts` auf dem Fix.
  - **Why:** Der Hinweis und das Einmischen in der PWA dürfen sich nicht ändern.
  - **Hypothesis:** Die zwei Specs sind vom Fix nicht berührt.
  - **Expected (before the test):** 10 bestanden, 2 übersprungen (Desktop-only im Handy-Projekt).
  - **Result:** Wie erwartet.
  - **Decision:** bestätigt.
  - **Evidence:** PR zu #1819.

Offen: der Nachweis am laufenden Hub nach dem Rollout (dann `status: solved`).
