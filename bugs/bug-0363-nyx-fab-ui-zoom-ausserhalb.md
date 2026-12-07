---
id: BUG-0363
slug: nyx-fab-ui-zoom-ausserhalb
status: done
severity: S2
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/860"
epic: EPIC-P50
created: 2026-12-07
reporter: "Nutzer (PC), Messung durch Agent"
---

# BUG-0363 — Der Nyx-FAB verschwindet bei UI-Zoom über 100 %: er liegt unter dem Fensterrand

## Gesehen

Am PC ist der Nyx-Knopf für die Spracheingabe nicht mehr zu sehen — auf der Übersicht wie in
einer Session. Auf dem Handy ist er bei jedem Zoom zu sehen.

## Erwartet

Der Knopf liegt bei jedem UI-Zoom (50–200 %) vollständig im Fenster und bleibt antreffbar.

## Repro

Voraussetzung: Hub läuft, PWA am PC, Fenster 1366×768 (oder 1440×900).

1. Strg + dreimal drücken (UI-Zoom 130 %) — oder `ancientvoid.uiScale` = `1.3` im
   Local Storage setzen und laden.
2. Übersicht oder eine Session öffnen.
3. Rechteck von `[data-nyx-fab]` lesen.

**Ergebnis nach Schritt 3** (07.12.2026, am laufenden Hub gemessen): der Knopf ist gerendert,
nicht `hidden`, Rechteck `[31, 874, 83, 83]` bei einer Fensterhöhe von 768 — 109 px unter dem
Rand. Bei 200 % liegt er bei y = 1344. Bei 70–100 % ist er sichtbar.

**Häufigkeit:** immer, solange der UI-Zoom über 100 % steht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | PWA-Build `56ead6e2`; `main` hat denselben FAB-Code |
| Repro-Weg | PWA (Headless-Chromium gegen den laufenden Hub) |

## Ursache und Fix

**Ursache:** `ui-scale.ts` setzt `zoom` auf `<html>` (gespiegelt in `--ui-zoom`). Unter `zoom`
misst das DOM in visuellen Pixeln — `innerWidth`, `getBoundingClientRect()`, Zeigerkoordinaten —,
Inline-Styles gelten in CSS-px. `NyxFab.tsx` setzte `left`/`top` aus visuellen Maßen, ohne durch
den Zoom zu teilen (Muster 4 in `docs/zoom-robuste-flaechen.md`): `top = innerHeight − 96` ist
bei 130 % visuell das 1,3-Fache. Ab 130 % ragt der Knopf unten heraus — am PC unten links, am
Handy rechts unten (dort unten und rechts außerhalb). Ein Zoomwechsel feuert kein `resize`, also
wurde er auch nicht neu platziert.

**Fix:** `NyxFab` rechnet in CSS-px. Fenstermaße, Dock-Rechteck, Rechtecke der Bedienelemente
und Zeigerkoordinaten werden durch den Zoom geteilt; der Breakpoint bleibt bei visuellen Pixeln,
weil das Layout der App ebenfalls nach ihnen entscheidet. Ein `MutationObserver` auf das
`style` von `<html>` platziert neu, wenn sich der Zoom ändert. Merkpositionen behalten ihren Ort.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/zoom-flaechen.spec.ts` | zwei Matrix-Zeilen neu, rot |

## Verifikation

- Matrix (fünf Zoomstufen × drei Schriftgrößen), Handy und PC 1440×900: Knopf im Fenster, über
  dem Dock, Trefferprobe oben. Vor dem Fix: 130 % und 200 % „unten … außerhalb“, am Handy auch
  „rechts … außerhalb“ und „liegt im Dock“.
- Live-Wechsel ohne Neuladen (Strg 0, resize, Strg + dreimal): ohne den Beobachter „fab unten
  33 px außerhalb“, mit ihm grün.
- NyxFab-Familie (`nyx-fab`, `shortcuts`, `stt-modus`, `voice-local`) unverändert grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
