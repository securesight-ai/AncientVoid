---
id: BUG-0445
slug: fold-innen-tastatur-schliesst-sich
status: done
severity: S2
area: pwa
instance: dev
commit: ""
forge: ""
epic: ""
created: 2026-12-24
reporter: Kai (Hands_on, Galaxy Z Fold 7 aufgeklappt)
---

# BUG-0445 — Auf dem Fold-Innendisplay kommt die Tastatur beim Antippen des Chatfelds und schließt sich sofort wieder

## Gesehen

Kai meldet: „wenn ich das voll[d]oppelt ausgeklappt habe und dann den Chatfenster reintippe,
die Tastatur einmal kurz kommt und sofort wieder zu klappt".

Damit ist das Feld zwar erreichbar (BUG-0444 ist behoben: der Falt-Balken heißt und ist 44 px
hoch), aber_tippen ist darauf praktisch unmöglich — die Bildschirmtastatur verschwindet,
sobald sie da ist.

## Erwartet

Ein Tipp auf `.composer-input` setzt den Fokus, die Tastatur bleibt offen, getippte Zeichen
landen im Feld.

## Repro

1. Galaxy Z Fold 7 aufgeklappt (Innendisplay 2184×1968 px → 832×923 CSS-Pixel), PWA installiert.
2. Session öffnen, im Chatfeld antippen.
3. Beobachtet: Tastatur fährt hoch und fällt sofort wieder weg.

## Umgebung

- Hub `127.0.0.1:7373`, Stand `f651681dd` (`consistent: true`, Bundle `index-Bol5YbSS.js`),
  gemessen am 24.12.2026.
- Gerät: Galaxy Z Fold 7 (SM-F966B), Innendisplay 8", QXGA+; Viewport-Meta der PWA trägt
  `interactive-widget=resizes-content` (`apps/pwa/index.html:5`, ADR-0087) — die Taste
  verkleinert dadurch den **Layout**-Viewport, nicht nur das Sichtfenster.

## Emulationsversuche (Ergänzung — der Bug ist in der Desktop-Emulation **nicht** sichtbar)

Der Befund lässt sich in der Desktop-Emulation **nicht** reproduzieren. Gemessen wurde mit
Mutation-Observer, `blur`/`focus`-Zählern und `visualViewport`-Listenern:

| Versuch | Ergebnis |
|---|---|
| Synthetischer Touch-Klick (`pointerdown`/`pointerup`/`click`) + `focus()` auf `.composer-input` | Fokus bleibt TEXTAREA über 1500 ms, `blur` 0, Knotenersetzungen 0, `visualViewport`-resize 0 |
| Viewport auf 832×550 verkleinert (Simulation der Tastatur) | Feld bleibt (63 px, top 422, im Bild), Fokus bleibt, 1 resize-Event, `blur` 0 |
| Flow „Steuerung falten (`▾` → `▴ Show controls`) → einblenden → sofort ins Feld tippen" | Composer kommt zurück (44 px), Fokus bleibt, kein Remount |

## Ursache (belegt am Gerät, 24.12.2026)

Sonde `?debug=fokus` (Fokus-, Resize- und Mutation-Log mit Zeitstempel), 8 von 8 Läufen
identisch:

```
FOCUS IN   TEXTAREA.composer-input
window-resize hoehe=458                     <- Tastatur, Layout-Viewport 827 -> 458
FOCUS OUT  TEXTAREA.composer-input -> BODY
ENTFERNT: Container mit .composer-input  <-  Ziel DIV#app
window-resize hoehe=827                     <- Tastatur ist schon zu
```

Kette: Die Viewport-Meta trägt `interactive-widget=resizes-content` (ADR-0087, für das
Terminal gewählt). Die Tastatur verkleinert dadurch den **Layout**-Viewport von 827 auf
458 px (zweiter Lauf: 502). `WIDE` ist `(min-width: 700px) and (min-height: 521px)`
(`apps/pwa/src/app/main.tsx:99`) — 458 < 521, also kippt `wide` auf false und `Main`
rendert statt des breiten den schmalen Baum. Der ganze Zweig unter `#app` wird gerissen
(`ENTFERNT … Ziel DIV#app | Kette BODY < HTML`), der Fokus geht auf BODY, und Chrome
schließt die Tastatur. Die Emulationsläufe oben waren deshalb leer: ohne echte Tastatur
gibt es keinen Layout-Resize unter 521 px.

**Zweiter Befund (Lauf 08:15:35–08:16:07) — warum der erste Fixversuch nicht reichte:**

```
08:16:05.152  pointerdown auf TEXTAREA.composer-input    <- KEIN FOCUS IN
08:16:05.324  window-resize hoehe=458
08:16:05.339  FOCUS OUT TEXTAREA.composer-input -> BODY
08:16:05.343  ENTFERNT: Container mit .composer-input  <-  Ziel DIV#app
```

Der erste Fixversicherte den Schutz an `focusin`. War die Tastatur aber schon einmal
dabeig und fiel zwischendrin zu (08:16:02.542), während der Fokus im Feld bleibt, dann
feuert ein zweiter Tipp auf dasselbe Feld **kein** `focusin` — der 3-s-Schutz war nach
29 s abgelaufen, der Umbau kam und riss den Baum weg.

Ausgeschlossen (gemessen, nicht geraten): generisches Layout ohne App (flackert nicht),
Standalone-Modus (im Chrome-Tab ebenfalls), Frontdisplay und PC (dort kein Befund),
`blur()`/globales `preventDefault` im Code, Falt-Balken (BUG-0444), `COMPACT_TILE_PX`
(`TileWorkspace.tsx:86`: bei 827→413 und 458→229 beide `true`, kein Wechsel).

## Fix

Das Layout darf nicht nach Tastaturhöhe umbauen — das Terminal darf es (ADR-0087 Punkt 1
gilt unverändert). Deshalb:

- `apps/pwa/src/shared/session/tastatur-schutz.ts` (neu): modulweiter Zeitstempel,
  `FELD_SCHUTZ_MS = 3000`, `installiereTastaturSchutz()` verdrahtet `focusin` **und**
  `pointerdown` (Capture). `pointerdown` liegt im Geräte-Log 172 ms vor dem Resize und
  deckt damit beide Fälle: frisches Feld (Tipp → Fokus) und schon fokussiertes Feld (nur Tipp).
- `apps/pwa/src/app/use-wide-stabil.ts` (neu): `useWideStabil(query)` hält den Zustand,
  solange `!roh && tastaturLaeuft()`. Echtes Rotieren oder Zuklappen wirkt sofort.
- `apps/pwa/src/app/main.tsx`: `wide = useWideStabil(WIDE)` statt `useMedia(WIDE)`, plus
  `installiereTastaturSchutz()` vor dem ersten Render.
- `…/application/useSessionPanes.ts`: `controlsHidden` faltet bei Tastaturhöhe nicht mehr
  weg (`tile.compact && !tastaturLaeuft()` bzw. `innerHeight < SHORT_VIEWPORT_PX && …`).

## Verifikation

- `apps/pwa/test/features/session/tastatur-schutz.test.ts`: 3 Tests grün (Zeitfenster).
- Typecheck 0 `error TS`, ESLint der betroffenen Feature-Datei 0 Fehler, `check:context`
  OK (5128 Dateien), Bundle-Bau ✓.
- **Fehlerfall im Browser nachgestellt** (832×923, Viewport-Wechsel als Tastatur-Sim):

| Fall | Viewport | Kacheln | `.composer-input` | Fokus | Risse unter `#app` |
|---|---|---|---|---|---|
| Kontrolle, ohne Tipp | 832×458 | 0 | weg | BODY | Wurzelriss |
| Fix, 2. Tipp auf fokussiertes Feld | 832×458 | 1 | da, im Bild | `composer-input` | **0** |

Der Schlüsselbeweis: Im Sonden-Panel steht nur **ein** `FOCUS IN` (vom 1. Tipp), nach dem
2. Tipp ist `__tastaturSchutz()` trotzdem `true` — der zweite Tipp feuert kein `focusin`,
nur `pointerdown`.

## Offen

- Geräte-Bestätigung (echte Tastatur): → nach P000 verschoben (T000.95).
- Cosmetik in `e2e/specs/fold-innen.spec.ts`: Testtitel grammatisch verdreht,
  Helper-Key `feldGetroffbar`.

## Eingrenzung

Nicht die Höhe allein (Versuch 2), nicht der Falt-Balken (Versuch 3), kein `blur()`-Aufruf und
kein globales `preventDefault` auf `touchstart` im Code (Suche über `apps/pwa/src`).

## Beantwortet aus dem Geraete-Log

- Frontdisplay (zugeklappt): **kein** Befund — dort greift `WIDE` nicht ohnehin.
- Chrome-Tab statt installierter PWA: **gleicher** Befund, also nicht installierungsbedingt.
- Langsam tippen: Aendert nichts; der Riss haengt an der Viewport-Hoehe, nicht am Tempo.
- Kachel-Layout: betrifft jede Session-Kachel, weil `wide` in `Main` kippt (oberhalb der
  Kacheln) — nicht an der Kachellogik selbst.

## Naechster Schritt

Geräte-Bestaetigung von Kai; danach aus `main` neu bauen und den Hub nach Skill
`.agents/skills/hub-neustart-live` neu starten. Die Sonde liegt als
`/tmp/bug0445-sonde.ts` ausserhalb des Baums und ist aus `main.tsx` entfernt.
