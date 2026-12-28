---
id: BUG-0444
slug: fold-innen-chatfeld-nicht-anklickbar
status: done
severity: S2
area: pwa
instance: dev
commit: "abed50521"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1707"
epic: ""
created: 2026-12-27
reporter: Kai (Hands_on, Galaxy Z Fold 7 aufgeklappt)
---

# BUG-0444 — Auf dem aufgeklappten Galaxy Z Fold 7 verschwindet das Chatfeld in den gestapelten Kachel-Layouts

## Gesehen

Kai meldet: „auf der Größe meiner Galaxy Z Fold 7 aufgeklappt ist das Chatfeld nicht
anklickbar und da sind Anzeigefehler".

Nachgestellt am laufenden Hub (`127.0.0.1:7373`) in der Viewport-Größe des Fold-Innendisplays:
Sobald ein gestapeltes Kachel-Layout steht („Zwei übereinander" oder „Vier als Raster"), gibt es
**kein Chatfeld mehr** — kein Eingabefeld, kein Senden-Knopf. Vom Verlauf blieben 80 px, der
Rest der Kachel ist Session-Kopf. Der einzige Weg zurück ist ein 32 px hoher Balken mit ▴
(„Steuerung einblenden") mitten in einer fremden Symbolzeile (👁 ✕ ▴) — auf Touch leicht zu
übersehen, und unter der 44-px-Regel des Breiten-Specs.

## Erwartet

Das Chatfeld ist dort erreichbar, wo die Session offen ist — auch auf einem 832x923 großen
Innendisplay. Eingeklappt wird die Steuerung nur, wenn der Kachel wirklich zu wenig bleibt.

## Repro

1. Hub starten, PWA öffnen, eine Session in einer Kachel.
2. Viewport auf **832x923** setzen (Fold 7 innen, hergeleitet — siehe Umgebung).
3. In der Kachel-Leiste „Zwei übereinander" (oder „Vier als Raster") wählen.
4. `document.querySelectorAll(".composer-input")` → **0 Treffer** (vor dem Fix),
   `elementFromPoint` in der Mitte der Kachel trifft keinen Eingabfeld-Knoten.

Gemessen am laufenden Hub (832x923, Layout „Zwei übereinander“):

| Messung | vorher | nach dem Fix |
|---|---|---|
| Auslöser „Steuerung einblenden“ | 417x32 px, Text nur `▴` | 417x32 px (Zeiger), Text `▴ Steuerung einblenden` |
| … auf Berührung (`pointer: coarse`) | 32 px | 44 px Mindesthöhe |
| Chatfeld vor dem Tipp | 0 | 0 (P18-Premortem 3 bleibt) |
| Chatfeld nach einem Tipp | — | 1, 44 px, im Bild, `elementFromPoint` trifft es |
| horizontaler Überlauf | 0 | 0 |

Der ganze Weg ist der Test: Kachel wählen → Balken antippen → Chatfeld ist da und benutzbar.

## Umgebung

- Gerät: Samsung Galaxy Z Fold 7 (SM-F966BDBBEUB), Innendisplay aufgeklappt.
- Quelle der Größe: Samsung-Specsseite
  <https://www.samsung.com/de/smartphones/galaxy-z-fold7/specs/> — „Displayauflösung in Pixel
  (Hauptdisplay) 2.184 x 1.968 (QXGA+)", 8,0 Zoll Dynamic AMOLED 2X.
- CSS-Viewport abgeleitet: die App behandelt den Fold innen selbst als 832 px breit
  (Kommentar in `apps/pwa/src/app/styles/41-tablet.css`: „Galaxy Z Fold innen ist hoch und
  832 px breit"). Im Verhältnis des Panels (1968:2184) ergibt das **832x923**. Gemessen wurde
  zusätzlich bei 832x750 — der Defekt tritt in beiden Höhen auf.
- Hub `127.0.0.1:7373`, Adapter pi, Basis-Commit `f671cb9b2`.
- Ausgemessen im Browser (agent-browser), nicht auf dem echten Gerät: Die Meldung hängt an der
  Fensterhöhe, nicht am Gerät — auf jedem Fenster unter 1600 pxHeight tritt sie auf.

## Logs

Keine — rein Layout/Render-Verhalten, keine Server-Fehler.

## Tests

- `e2e/specs/fold-innen.spec.ts` (neu): bei 832x923 in „Zwei übereinander“ und „Vier als Raster“ —
  Auslöser vorhanden und **beschriftet**, auf Berührung ≥ 44 px (geprüft nur, wenn die Seite
  `pointer: coarse` meldt), kein horizontaler Überlauf; danach ein Tipp und das Chatfeld ist im
  Bild und getroffbar. Zweiter Fall tippt tatsächlich ins Feld („Senden“ aktiv).
  **Läuft in der Pipeline der PR** (lokale Breitenläufe sind gesperrt).
- Live-Nachweis am laufenden Hub, 832x923: Auslöser-Text `▴ Steuerung einblenden` (im Testbrowser
  Englisch, weil dessen Sprache en ist), 32 px bei Zeiger; nach dem Tipp Chatfeld 44 px, im Bild,
  getroffbar.
- `npm run typecheck` grün, `npx eslint` über die geänderten Dateien: 0 Fehler.

## Eingrenzung

Die Faltung selbst ist **gewollt**: P18-Premortem 3 („Half-height tiles: every tile folds its
controls“) ist durch `e2e/specs/workspace-tiles.spec.ts` abgesichert, und die Regel in
`TileWorkspace.tsx:86` (`stacked && innerHeight / 2 < COMPACT_TILE_PX`) hält diese Zusage auf
jedem Fenster unter 1600 px ein — auch auf dem Fold.

Der Defekt lag daran, dass der einzige Weg zurück nicht zu finden war:

- `SessionDockPanel.tsx` zeigte im gefalteten Zustand nur ein `▴` — ohne Wort, in einer Zeile mit
  👁 (Beobachten) und ✕ (Ausblenden), 32 px hoch und damit unter der 44-px-Regel.
- Auf einem Touch-Gerät ist das ein 32 px hoher, nameloser Strich zwischen zwei fremden Symbolen.
  „Chatfeld nicht anklickbar“ ist genau das.

Behoben:

- `SessionDockPanel.tsx`: der Balken trägt jetzt seinen Namen mit (`▴ Steuerung einblenden`).
- `13-status-and-inventory.css`: `.dock-toggle` und `.chat-stream-toggle` bekommen bei
  `(pointer: coarse)` 44 px Mindesthöhe.

Verworfen (erste Fassung dieses Branches, von der Pipeline abgelehnt): Die Faltung an der echten
Kachelhöhe zu messen (`steuerungFaltet`, Schwelle 260 px) und die fokussierte Kachel nie zu
falten. Shard 3 lief rot — `workspace-tiles.spec.ts` AC-P18-2 („jede Kachel faltet“) und
P18-Premortem 1 („Kachel 3 startet gefaltet“) sind ausdrückliche Zusagen, und 2560x1440 gibt
661 px hohe Kacheln, die falten sollen. Diese Änderung ist zurückgenommen; der Versuch steht in
`sim/P0001` als V1.

Bewusste Grenze: Nach dem Tipp bleibt in einer gestapelten Kachel wenig Verlauf übrig (gemessen
80 px), weil der Session-Kopf rund 180 px frisst. Das ist der nächste Schritt, nicht dieser.

## Handoff

Pull Request: https://github.com/securesight-ai/AncientVoid/pull/1708
Issue: https://github.com/securesight-ai/AncientVoid/issues/1707

Offen und gemessen, **nicht** in dieser Akte behoben:

- Der Session-Kopf frisst in einer gestapelten Kachel rund 180 px von ~400 px (Zeilen: Titel +
  Stop/⋮, ⧉/×, Chips, Werkzeug-Reiter). Der Verlauf bleibt dadurch auch nach dem Fix bei 80 px.
  Eine kompakte Kopfzeile für kurze Kacheln wäre der nächste Schritt — sie kostet Funktion
  (Chips, Reiter), deshalb nicht nebenbei entschieden.
- Zielgrößen unter 44 px in der Seitenleiste bei 832x923: Tabs `sessions`/`Projects`/`Hosts`,
  `Archiv (24)`, `Found` je 29 px, `Actions for …` 18 px, „⟨ Liste einklappen" 27 px.
- Die Meldung „1 windows ist no longer open" (Popout) liegt über der Kachel-Leiste und
  verdeckt die Layout-Knöpfe; Formulierung zudem wirr.

## Abschluss

Fix gemergt mit #1708, Issue #1707 geschlossen.
