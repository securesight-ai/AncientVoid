---
id: BUG-0444
slug: fold-innen-chatfeld-nicht-anklickbar
status: in-progress
severity: S2
area: pwa
instance: dev
commit: "7f7b4fe75"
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

Gemessen (Bundle ohne Fix, 832x923, Layout „Zwei übereinander"):

| Messung | vorher | nach dem Fix |
|---|---|---|
| `.composer-input` | 0 | 1 |
| Höhe des Chatfelds | — | 44 px |
| Chatfeld getroffbar (`elementFromPoint`) | nein | ja |
| Verlauf (`.tail-scroll`) | 80 px | 80 px |
| horizontaler Überlauf | 0 | 0 |

Dieselbe Messung bei 832x750 (kürzere Variante): vorher 0 Felder, nach dem Fix 1 Feld
481x44, getroffbar.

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

- `e2e/specs/fold-innen.spec.ts` (neu): bei 832x923 in „Zwei übereinander" und „Vier als Raster"
  — Chatfeld vorhanden, im Bild, getroffbar, mindestens 40 px hoch, kein horizontaler Überlauf;
  zweiter Fall tippt tatsächlich ins Feld und erwartet „Senden" aktiv.
  **Läuft in der Pipeline der PR** (lokale Breitenläufe sind gesperrt), nicht hier ausgeführt.
- `apps/pwa/test/app/workspace/tiles.test.ts` (erweitert): `steuerungFaltet` —
  `npx vitest run apps/pwa/test/app/workspace/tiles.test.ts` → **33 passed (33)**.
- Live-Nachweis rot/grün am laufenden Hub mit jeweils neu gebautem Bundle (siehe Tabelle oben).

## Eingrenzung

`apps/pwa/src/app/workspace/TileWorkspace.tsx:86` las:

```ts
const stacked = ws.layout === "2h" || ws.layout === "2x2" || ws.layout === "1+2";
const compact = stacked && window.innerHeight / 2 < COMPACT_TILE_PX; // COMPACT_TILE_PX = 800
```

`innerHeight / 2 < 800` ist auf jedem Fenster unter 1600 px wahr — Laptop, Tablet, Fold.
In gestapelten Layouts war die Steuerung also **immer** eingeklappt, unabhängig von der
tatsächlichen Kachelhöhe. Die Kachel bekommt aber `(Fensterhöhe − Leiste) / Zeilen` — beim Fold
innen rund 400 px, weit mehr als die 260 px, unter denen Kopf + Eingabezeile nicht mehr
neben den Verlauf passen.

Behoben:

- `apps/pwa/src/app/workspace/tiles.ts`: neue reine Funktion `steuerungFaltet(layout,
  fensterHoehe)` — Zeilen pro Layout, Leistenhöhe 118 px (gemessen), Schwelle 260 px.
- `apps/pwa/src/app/workspace/TileWorkspace.tsx`: faltet nur noch nach dieser Funktion **und
  nie die fokussierte Kachel** (dort wird getippt; ein Chatfeld ohne Eingabe ist nutzlos).
- `apps/pwa/src/app/styles/13-status-and-inventory.css`: `.dock-toggle` und
  `.chat-stream-toggle` bekommen bei `(pointer: coarse)` 44 px Mindesthöhe — ist die Steuerung
  gefaltet, ist dieser Balken der einzige Weg zurück zum Chat.

Bewusste Grenze: Bei sehr kurzen Fenstern (2x2 unter ~640 px Höhe) faltet die nicht
fokussierte Kachel weiterhin; die fokussierte bleibt offen und der Verlauf wird knapp. Das ist
der Kompromiss „Tippen geht immer" gegen „Alles bleibt sichtbar".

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