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

## Abhilfe

Einstellungen → Seitenleiste → „Sessions anzeigen“. Unabhängig davon öffnen Alt+S und neu das kurze Antippen von Alt+Super die Übersicht.
