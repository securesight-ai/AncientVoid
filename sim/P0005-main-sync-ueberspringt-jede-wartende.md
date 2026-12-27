---
id: P0005
title: Main-Sync überspringt jede wartende Session mit fortbestehendem Worker (session-busy: Session ist idle)
status: open
area: hub
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0005: Main-Sync überspringt jede wartende Session mit fortbestehendem Worker (session-busy: Session ist idle)

**Suspected cause:** `mainSyncSessionWaiting` zählt `persistentWorker` als offene Arbeit. Eine
Session im RPC- oder ACP-Modus hat zwischen den Zügen immer einen fortbestehenden Worker und
gilt so nie als wartend. Behoben mit BUG-0479; offen ist der Nachweis am laufenden Hub.

## Attempts

- V1 2026-12-27
  - **Context:** omp mit GLM-5.4; laufender Hub `9bd87fbeb`; lesendes Token, `GET /api/sessions`;
    Ereignisjournals seit dem 24.12.2026.
  - **Change:** Nur Messung: lebende Sessions nach Status, fortbestehendem Worker und
    Arbeitsordner zählen; `workspace.main_sync_skipped` auszählen.
  - **Why:** Der Nutzer meldet „Skipped (session-busy: Session ist idle …)“ — Status und Grund
    widersprechen sich.
  - **Hypothesis:** Die Wartend-Prüfung hält fortbestehende Worker für offene Arbeit; betroffen
    sind nur Sessions mit einem solchen Worker.
  - **Expected (before the test):** Mindestens eine Session mit `idle`, `persistentWorker: true`
    und isoliertem Arbeitsordner; im Verlauf ein Überspringen mit „Session ist idle“.
  - **Result:** Bestätigt. Acht lebende Sessions; zwei `claude`-Sessions sind `idle` mit
    `persistentWorker: true` und Worktree. Im Journal der meldenden Session vom
    2026-12-26T20:29:32Z: `session-busy`, „Session ist idle“.
  - **Decision:** übernommen — Ursache in `session-main-sync.ts` gesucht und entfernt.
  - **Evidence:** `bugs/bug-0479-main-sync-ueberspringt-wartende-session.md`, „Logs“ und
    „Eingrenzung“.

- V2 2026-12-27
  - **Context:** omp mit GLM-5.4; vitest; Code von `main` plus neuer Test; echter
    Git-Arbeitsordner; SessionManager mit Attrappen-Adapter, dessen Worker den Zug überlebt.
  - **Change:** Nur Test: `apps/hub/test/features/workspace/main-sync-session-manager.test.ts`,
    „BUG-0479 — wartende Session mit fortbestehendem Worker“.
  - **Why:** V1 zeigt die Wirkung am Hub, nicht die Stelle; der Test soll die Stelle fassen.
  - **Hypothesis:** Zählt der fortbestehende Worker nicht als offene Arbeit, wartet die Session,
    der Merge läuft und der Worker überlebt ihn.
  - **Expected (before the test):** Ohne Fix rot (der Kandidat wartet nicht, Apply springt
    über); mit Fix `applied`, danach `idle` und `persistentWorker: true`.
  - **Result:** Wie erwartet. Ohne Fix: „expected false to be true“ (1 rot, 7 übersprungen);
    mit Fix grün.
  - **Decision:** übernommen.
  - **Evidence:** PR zu #1818.

Offen: der Nachweis am laufenden Hub nach dem Rollout (dann `status: solved`).
