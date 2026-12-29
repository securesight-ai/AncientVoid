---
id: P0043
title: Sessions-Eintrag fehlt am PC in der Seitenleiste; Vermutung: gespeicherte Vorliebe blendet ihn aus
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0043: Sessions-Eintrag fehlt am PC in der Seitenleiste; Vermutung: gespeicherte Vorliebe blendet ihn aus

**Suspected cause:** Eine gespeicherte Vorliebe im Browser blendet den Eintrag aus; der Code auf main zeigt ihn ab Werk.

## Attempts

- V1 2026-12-29
  - **Context:** Live-Stand e998acfbd, installierte App in Brave am PC
  - **Change:** Keine; Seitenleiste am Bildschirm abgelesen und nur den Schlüssel `ancientvoid.sidebar.v1` aus dem Browser-Speicher gelesen
  - **Why:** Am Code allein lässt sich der Stand eines Geräts nicht erkennen
  - **Hypothesis:** `hidden` enthält `sessions`
  - **Expected (before the test):** `sessions` steht in `hidden`; steht es nicht dort, liegt es an Build oder Darstellung
  - **Result:** `sessions` steht als letzter Eintrag in `hidden`. Die gespeicherte Reihenfolge kennt „System“ noch nicht, der Stand wurde also vor diesem Eintrag geschrieben.
  - **Decision:** adopted: kein Codefehler. In der App gibt es nur den Schalter „Sessions anzeigen“, der an `hidden` hinten anhängt. Wann und von wem er umgelegt wurde, ist nicht belegt.
  - **Evidence:** `apps/pwa/src/features/settings/presentation/SidebarSettings.tsx`, `apps/pwa/src/app/shell/sidebar.ts`

- V2 2026-12-29
  - **Context:** wie V1; Auftrag: „Sessions“ soll ab Werk direkt unter „Start“ stehen
  - **Change:** Gespeicherte Stände ohne Merker `sessionsSeeded` blenden den Eintrag einmal ein und stellen ihn unter „Start“; jedes Speichern setzt den Merker
  - **Why:** Die Vorgabe stimmt schon, der gespeicherte Stand überdeckt sie
  - **Hypothesis:** Nur der gespeicherte Stand hält den Eintrag verborgen
  - **Expected (before the test):** Der gelesene Stand aus V1 zeigt „Sessions“ an zweiter Stelle; erneutes Ausblenden übersteht das Neuladen; vor der Änderung schlägt der neue Test fehl
  - **Result:** Neuer Test vorher rot, nachher grün (11/11). Der Stand aus V1 ergibt `dashboard sessions new …`. Browser: seitenmenue 4, navigation 10, linker-rand 2, kuerzel-lernen 11 grün; dock-visibility 5 von 6, der eine erwartet „Netz“ nicht im Blatt und scheitert ohne diese Änderung genauso.
  - **Decision:** adopted
  - **Evidence:** `apps/pwa/test/app/shell/sidebar.test.ts`

## Abhilfe

Mit V2 erscheint der Eintrag nach dem nächsten Ausrollen von selbst; bis dahin Einstellungen → Seitenleiste → „Sessions anzeigen“. Unabhängig davon öffnen Alt+S und neu das kurze Antippen von Alt+Super die Übersicht.
