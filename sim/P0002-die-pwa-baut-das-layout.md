---
id: P0002
title: Die PWA baut das Layout nach Tastaturhoehe um und reissd dabei den Fokus weg
status: open
area: pwa
opened: 2026-12-24
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0002: Die PWA baut das Layout nach Tastaturhoehe um und reissd dabei den Fokus weg

**Suspected cause:** Die Viewport-Meta trägt `interactive-widget=resizes-content`
(ADR-0087, für das Terminal gewählt). Die Bildschirmtastatur verkleinert dadurch den
**Layout**-Viewport (am Fold-Innendisplay 827 → 458 px). `WIDE` ist
`(min-width: 700px) and (min-height: 521px)`, kippt also, und `Main` rendert statt des
breiten den schmalen Baum: der ganze Zweig unter `#app` wird gerissen, der Fokus geht auf
BODY, Chrome schließt die Tastatur. Das Layout darf nicht nach Tastaturhöhe umbauen —
das Terminal darf es.

## Attempts

- V1 2026-12-24
  - **Context:** Galaxy Z Fold 7 Innendisplay (832×923 CSS), Hub `f651681dd`, Bundle
    `index-Bol5YbSS.js`, Test-Session `96d2fdef-2feb-4d48-854c-82b62e5ddaa9`.
  - **Change:** Sonden-Panel hinter `?debug=fokus` (focusin/focusout, window-resize,
    `visualViewport`-resize, MutationObserver mit Eltern-Kette).
  - **Why:** Der Befund kommt nur vom Gerät; zwei Emulationsläufe blieben ohne Befund.
  - **Hypothesis:** Ein Media-Query-Kipppunkt (`min-height: 521`) reißt den Baum weg, wenn
    die Tastatur den Layout-Viewport unter die Schwelle zieht.
  - **Expected (before the test):** Im Geräte-Log mindestens 5 von 8 Läufen die Kette
    `FOCUS IN` → `window-resize hoehe < 521` → `FOCUS OUT … -> BODY` →
    `ENTFERNT: Container mit .composer-input <- Ziel DIV#app`.
  - **Result:** 8 von 8 Läufen identisch; Höhen 458 px (ein Lauf 502),
    `ENTFERNT … Ziel DIV#app | Kette BODY < HTML`; vorher `FOCUS OUT TEXTAREA.composer-input -> BODY`.
  - **Decision:** übernommen.
  - **Evidence:** `bugs/bug-0445-fold-innen-tastatur-schliesst-sich.md`, Abschnitt „Ursache".

- V2 2026-12-24
  - **Context:** wie V1, Bundle `index-DmeVJ1h2.js`.
  - **Change:** `shared/session/tastatur-schutz.ts` (modulweiter Zeitstempel,
    `FELD_SCHUTZ_MS = 3000`) + `app/use-wide-stabil.ts` (`wide` kippt nur, wenn die
    Tastatur nicht läuft) + Guards in `useSessionPanes` für `controlsHidden`. Anker: **nur**
    `focusin`.
  - **Why:** V1 — der Kipppunkt soll halten, solange die Tastatur da ist.
  - **Hypothesis:** Ein Tipp auf das Feld setzt den Schutz, der Umbau kommt 172 ms später →
    kein Riss mehr.
  - **Expected (before the test):** Bei jedem Tipp drei Nachlesungen mit `Fokus=Feld` und
    **keine** `ENTFERNT`-Zeile über die Tipp-Serie.
  - **Result:** Teilerfolg. Erster Tipp: Nachlese 400/1200/3000 ms jeweils
    `Fokus=Feld Feld top=339 hoehe=54 imBild=true`, kein `ENTFERNT`. Zweiter Tipp
    (08:16:05) scheitert: **kein** `FOCUS IN` (Feld war seit 08:15:36 fokussiert, die
    Tastatur war 08:16:02 zugefallen), `ENTFERNT` 191 ms nach `pointerdown`.
  - **Decision:** verworfen (unvollständig) — weiter mit V3.
  - **Evidence:** Geräte-Log 08:15:35–08:16:07, in der Akte unter „Zweiter Befund".

- V3 2026-12-24
  - **Context:** wie V1/V2, Bundle `index-CP4qxw5W.js` (Sonde vorher entfernt).
  - **Change:** `installiereTastaturSchutz()` verdrahtet `focusin` **und** `pointerdown`
    (Capture, einmalig global in `app/main.tsx`); `istEingabefeld` prüft zusätzlich `closest`.
  - **Why:** V2 — ein zweiter Tipp auf ein schon fokussiertes Feld feuert kein `focusin`;
    im Log liegt `pointerdown` 172 ms **vor** dem Resize.
  - **Hypothesis:** Der Fehlerfall lässt sich im Emulator nachstellen, indem der Viewport
    923 → 458 gewechselt wird (das ist genau das, was die Tastatur mit dem Layout tut).
  - **Expected (before the test):** Kontrolle ohne Tipp bei 832×458: `kacheln = 0` und
    `.composer-input` weg (Wurzelriss). Mit zweitem Tipp auf das fokussierte Feld:
    `kacheln = 1`, `feldDa = true`, Fokus `composer-input`, **0** `ENTFERNT`-Zeilen, und
    `__tastaturSchutz() = true` bei nur **einem** `FOCUS IN` im Panel.
  - **Result:** bestätigt. Kontrolle: `kacheln 0`, `feldDa false`, Fokus BODY. Fix:
    `kacheln 1`, `feldDa true`, `feldImBild true`, Fokus `composer-input`, `risseUntApp 0`;
    Panel zählt 1× `FOCUS IN` (vom 1. Tipp), nach dem 2. Tipp `schutz: true`.
  - **Decision:** übernommen.
  - **Evidence:** `apps/pwa/test/features/session/tastatur-schutz.test.ts` (3 Tests grün),
    Tabelle in `bugs/bug-0445-…md` unter „Verifikation".

- V4 2026-12-24
  - **Context:** Galaxy Z Fold 7, echte Bildschirmtastatur, Live-Hub.
  - **Change:** keine — Bestätigung von Kai mit dem gebauten Bundle.
  - **Why:** Der Emulator hat keine echte Tastatur; `interactive-widget=resizes-content`
    und der Fokuswechsel sind dort nur nachgestellt.
  - **Hypothesis:** Auf dem Gerät verschwindet die Tastatur nicht mehr.
  - **Expected (before the test):** Fünf aufeinanderfolgende Tipps: in jedem Lauf bleibt die
    Tastatur offen und es gibt keine `ENTFERNT`-Zeile über `#app`.
  - **Result:** offen.
  - **Decision:** offen.
  - **Evidence:** —

- V5 2026-12-28
  - **Context:** E2E-Hub, Handy-Projekt (Pixel 7), Terminal-Seite, Viewport 412×850 ↔ 412×420 als Tastatur-Ersatz (EPIC-P128 T128.4).
  - **Change:** Tasten mindestens 44×44 px, Leiste bis an den Bildschirmrand; bei offener Tastatur weichen Dock und Bereichsleiste; Kopfleiste auf dem Handy einzeilig.
  - **Why:** Ausgangsmessung: Tasten 28 px hoch und bei 360/390 px Breite nur 37,8/41,6 px breit. Bei offener Tastatur liegt das Dock ab 372 px über der Tastenleiste (321,7–390,2 px), die untere Reihe ist nicht erreichbar, das Terminal zeigt 4 Zeilen. Terminalinstanz und Fokus blieben schon bei 5× auf/zu erhalten.
  - **Hypothesis:** Nicht der Fokus geht verloren, sondern das fest stehende Dock verdeckt die Tasten.
  - **Expected (before the test):** Bei 5× auf/zu liegen alle 16 Tasten mit ≥ 44×44 px im Bild und treffen per `elementFromPoint`, Fokus und Terminalinstanz bleiben, mindestens 6 Zeilen sichtbar.
  - **Result:** Bestätigt. Bei 360 px Breite 5× 800 ↔ 420 px: alle 16 Tasten mindestens 44×44 px, im Bild und per `elementFromPoint` getroffen, Fokus und Terminalinstanz bleiben, mindestens 6 Zeilen sichtbar.
  - **Decision:** übernommen. Offen bleibt das echte Gerät (T000.85).
  - **Evidence:** `e2e/specs/terminal-eingabe.spec.ts`, `apps/pwa/test/features/terminal/paste.test.ts`
