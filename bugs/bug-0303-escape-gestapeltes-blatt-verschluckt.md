---
id: BUG-0303
slug: escape-gestapeltes-blatt-verschluckt
status: done
severity: S4
area: pwa
instance: dev
commit: "96312f5d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/525"
epic: ""
created: 2026-11-30
reporter: "Agent (Fund bei EPIC-P91 T91.11)"
---

# BUG-0303 — Zweites Escape nach einem gestapelten Blatt wird verschluckt

## Gesehen

Liegt ein Blatt über einem anderen, schließt das erste Escape das obere. Ein
zweites Escape unmittelbar danach tut nichts; erst das dritte schließt das
untere Blatt.

## Erwartet

Jedes Escape schließt eine Ebene.

## Repro

Test-Hub (Playwright, Projekt `mobile`), Git-Reiter mit Trail-Attrappe wie in
`e2e/specs/git-graph-entire.spec.ts`.

1. Git-Reiter öffnen, „Trails“ antippen (unteres Blatt).
2. Im Band ein Checkpoint-Abzeichen antippen (oberes Blatt mit Details).
3. Escape drücken und warten, bis die Details weg sind.
4. Sofort noch einmal Escape drücken.

**Ergebnis nach Schritt 4:** Das untere Blatt bleibt offen (1,5 s später
geprüft); ein drittes Escape schließt es.

**Häufigkeit:** immer, wenn das zweite Escape ohne Pause folgt (8 von 8). Wartet
man, bis der Fokus zum Abzeichen zurückgekehrt ist, tritt es nicht auf.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Test-Hub von Playwright |
| Commit | `96312f5d` |
| Node-Version | v26.12.0 |
| Adapter | dummy |
| Repro-Weg | PWA |

## Logs

```text
2026-11-29T23:32:02.475Z blatt-nach-zweitem-esc-offen=1
2026-11-29T23:32:03.300Z blatt-nach-drittem-esc-offen=0
2026-11-29T23:32:08.874Z blatt-nach-zweitem-esc-offen=1
2026-11-29T23:32:09.687Z blatt-nach-drittem-esc-offen=0
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/` für `shared/ui/Sheet.tsx` | kein Fall mit zwei Blättern und direkt folgendem Escape |
| E2E | `e2e/specs/git-graph-entire.spec.ts` | grün, weil die Spec auf den zurückgesetzten Fokus wartet |

Rot sein müsste ohne Fix: zwei Blätter, oberes schließen, ohne Wartepunkt
erneut Escape; das untere muss schließen.

## Eingrenzung

`apps/pwa/src/shared/ui/Sheet.tsx`. Vermutung, nicht belegt: Stapeleintrag und
Tastatur-Listener werden erst im Aufräumen des Effekts entfernt; bis dahin
gilt das geschlossene Blatt als oberstes und schluckt das Escape.

## Fix

Ein gemeinsamer Escape-Listener entfernt das oberste Blatt synchron vom Stapel. Die Shortcut-Registry überspringt bereits behandelte Ereignisse. Playwright prüft zwei schnelle Escape-Tasten im verschachtelten Modell-Dialog und die Kürzel-Übersicht über dem Benachrichtigungs-Panel.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
