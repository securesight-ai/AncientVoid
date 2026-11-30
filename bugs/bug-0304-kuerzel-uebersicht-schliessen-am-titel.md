---
id: BUG-0304
slug: kuerzel-uebersicht-schliessen-am-titel
status: done
severity: S4
area: pwa
instance: dev
commit: "a9780b75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/547"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Nutzer (Meldung 30.11.2026); Repro Agent"
---

# BUG-0304 — Kürzel-Übersicht: die Schließen-Taste klebt am Titel statt rechts oben im Eck

## Gesehen

In der Kürzel-Übersicht (`?`) steht die ✕-Taste ohne Abstand direkt rechts neben dem
Titel „Tastatur-Kürzel“ und ist mit 40 px deutlich höher als die 15 px hohe Textzeile —
sie steht in der Titelzeile statt rechts oben in der Ecke des Blatts. (Nutzer-Meldung:
„überlappt den Titel“.)

## Erwartet

Die Schließen-Taste sitzt rechts oben in der Ecke des Blatts, vom Titel getrennt — so
wie die ✕-Taste des Neue-Session-Modals und der Werkzeugfläche.

## Repro

Test-Hub (Playwright, Projekt `tablet`, 800×1280), Commit `a9780b75`, kein Adapter
nötig — die Übersicht ist rein clientseitig.

1. Übersicht (Start) öffnen.
2. `?` drücken (Shift+/).

**Ergebnis nach Schritt 2:** Titel bei x = 106–204 px, Taste bei x = 204–239 px
(Abstand 0 px), rechter Blattrand bei 708 px — die Taste liegt 470 px vom rechten
Rand entfernt. Gleiches Bild auf `mobile` (412 px breit, Abstand 235 px) und
`desktop` (1280 px breit, Abstand 503 px).

**Häufigkeit:** immer (3 von 3 Playwright-Projekten)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Test-Hub von Playwright (`e2e/support/hub.ts`) |
| Commit | `a9780b75` |
| Node-Version | v26.13.1 |
| Adapter | keiner |
| Repro-Weg | PWA |

## Logs

Kein Serverbezug. Messung der Kopfzeile im Browser (Wegwerf-Spec, nicht committet):

```text
tablet   row.display=block  Titel x=106  w=98  h=15   Taste x=204  w=34 h=40  Abstand=0  Taste→Blattrand=470
mobile   row.display=block  Titel x=27   w=102 h=16   Taste x=129  w=36 h=41  Abstand=0  Taste→Blattrand=235
desktop  row.display=block  Titel x=325  w=105 h=17   Taste x=430  w=37 h=43  Abstand=0  Taste→Blattrand=503
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/shortcuts.spec.ts` („?-Kürzelübersicht“) | grün — die Spec prüft nur, dass Einträge sichtbar sind, nicht die Lage der Schließen-Taste |

Rot sein müsste ohne Fix: `tablet` und `desktop`, Übersicht öffnen — die Schließen-Taste
(`aria-label` „Kürzel-Übersicht schließen“) liegt im rechten Randbereich des Blatts und
überlappt den Titel nicht.

## Eingrenzung

`apps/pwa/src/shared/shortcuts/CheatSheet.tsx:58–63`: Der Kopf ist ein `div.row` mit
inline `justify-content: space-between; align-items: center`. Für `.row` gilt im Blatt
keine Regel (nur `.session-card .row`, `.tile-divider.row` und ähnliche), die Zeile ist
ein Block — Titel und `Button` fließen inline. Seit dem Umzug auf den Sheet-Baustein
(EPIC-P63 T63.8) hat die Übersicht keinen Kopf-Baustein; das Neue-Session-Modal trägt
einen eigenen (`new-session-modal-head` mit `tool-pane-close`,
`apps/pwa/src/features/new-session/NewSessionModal.tsx`). Ob die Zeile je eine
Flex-Regel hatte, ist nicht geklärt.

## Fix

Die Kopfzeile der Kürzel-Übersicht richtet Titel und Schließen-Taste per Flexbox an gegenüberliegenden Rändern aus. Der Abstand und die Lage der Taste werden in `e2e/specs/shortcuts.spec.ts` gemessen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
