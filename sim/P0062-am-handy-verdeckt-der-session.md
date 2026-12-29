---
id: P0062
title: Am Handy verdeckt der Session-Kopf den Chat, weil Kopfzeile, Reiter, Infoblock und Datei-Karten nicht gemeinsam einklappbar sind
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0062: Am Handy verdeckt der Session-Kopf den Chat, weil Kopfzeile, Reiter, Infoblock und Datei-Karten nicht gemeinsam einklappbar sind

**Suspected cause:** Nur der Infoblock (Plan, Tokens, Kontingent) ließ sich auf eine Zeile klappen. Chips, Reiter, Nebenläufe und „Letzter Auftrag“ standen immer da, und die Ergebnis-Karten waren am Handy 148-px-Kacheln mit 92 px Vorschau. Screenshot des Nutzers vom 29.12.2026, 13:30: Der Chat beginnt erst unterhalb der Bildschirmmitte.

## Attempts

- V1 2026-12-29
  - **Context:** Claude Opus 5.5, Chromium (Pixel 7, Tablet, Desktop), echter Test-Hub mit opencode-Attrappe („ERGEBNIS“ schreibt zwei Dateien).
  - **Change:** Griff `head-fold` in der Titelzeile, unter 1024 px sichtbar. `data-head="folded"` am Session-Container blendet Chips, Reiter, Nebenläufe, Infoblock und letzten Auftrag aus; die Wahl merkt das Gerät (`av.session-head-folded`). Die Ergebnis-Zeile wird `<details>` mit „Ergebnisse · n“ und Pfeil; unter 640 px ist jede Datei eine Zeile (40-px-Miniatur, Name, Größe, Wege darunter). Kacheln bekommen keinen Griff.
  - **Why:** Nutzerwunsch: den ganzen Kopfbereich einklappen; die Datei-Karten brauchen zu viel Platz.
  - **Hypothesis:** Der Platz geht an fest stehende Kopfteile und große Kacheln verloren, nicht an fehlende Daten.
  - **Expected (before the test):** Nach dem Einklappen beginnt der Verlauf mehr als 60 px weiter oben; Reiter und Chips sind verborgen, auch nach Neuladen. Eine Ergebnis-Karte ist breiter als 250 px und niedriger als 110 px. Die Ergebnis-Zeile verbirgt ihre Karten nach einem Tipp.
  - **Result:** `kopf-einklappen.spec.ts` grün (mobile), `ergebnisse-im-chat.spec.ts`, `layout.spec.ts`, `session.spec.ts` grün in mobile/tablet/desktop. Screenshot: eingeklappt bleibt eine Titelzeile, die Karten sind Zeilen. Die CSS-Ratsche war zuerst rot, aber durch main: doppelter `.section-move`-Block mit `font-size: 13px` und `@media (max-width: 620px)` aus zwei heutigen Merges (BUG-0513); mitbehoben. `funktionsinventar.spec.ts` ist an S02/S23/S25 (Kachel am Desktop) rot, ebenso auf sauberem `origin/main` (a31f5905d), also nicht durch diese Änderung.
  - **Decision:** adopted.
  - **Evidence:** e2e/specs/kopf-einklappen.spec.ts, apps/pwa/src/app/styles/10-voice-and-dock.css, apps/pwa/src/app/styles/40-turns.css

- V2 2026-12-29
  - **Context:** Claude Opus 5.5, Chromium (Pixel 7, Tablet 800 px, Desktop 1280 px), UI-Zoom 1 und 1.3, Test-Hub mit drei opencode-Fehlermeldungen (eine mit einem langen Wort ohne Umbruch).
  - **Change:** Benachrichtigungs-Panel: Im Fluss-Modus nimmt es nicht mehr die Breite der Listenspalte, sondern mindestens 360 px und höchstens 420 px, nie breiter als das Fenster minus 16 px; `left` wird ins Fenster geklemmt. `.notif-panel` hat `overflow: hidden auto`, Einträge und Analyse `min-width: 0` und `overflow-wrap: anywhere`, das Textfeld `max-width: 100%` mit `box-sizing: border-box`.
  - **Why:** Nutzerfund: Das Panel ist zu klein und ragt aus dem Bild. Waagrechte Rollbalken darf es nie geben.
  - **Hypothesis:** Der Fluss-Modus übernimmt die Breite der Kopfzeile der Listenspalte. Auf dem Tablet sind das rund 200 px, und die Überschrift bricht mitten im Wort um. `overflow-y: auto` setzt `overflow-x` ebenfalls auf auto.
  - **Expected (before the test):** Vor der Änderung gemessen: Tablet 202 px breit, `overflow-x` überall `auto`. Danach auf allen drei Geräten und beiden Zoomstufen: Breite mindestens min(320, Fenster − 32), Panel ganz im Fenster, `scrollWidth ≤ clientWidth`, `overflow-x: hidden`.
  - **Result:** `benachrichtigung-breite.spec.ts` grün in allen 6 Fällen; `notifications.spec.ts` und `kopf-einklappen.spec.ts` bleiben grün (33/33). Erst rot, weil Playwright aus `e2e/` gestartet wurde: ohne die Wurzel-Konfiguration baut es das Bundle nicht neu. Vom Wurzelordner aus starten.
  - **Decision:** adopted.
  - **Evidence:** e2e/specs/benachrichtigung-breite.spec.ts, apps/pwa/src/features/notifications/presentation/NotificationCenter.tsx, apps/pwa/src/app/styles/14-notifications.css
