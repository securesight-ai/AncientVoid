---
id: BUG-0510
slug: sessions-modal-kuerzel-gestapelt
status: fixed
severity: S3
area: pwa
instance: dev
commit: ""
forge: ""
epic: "EPIC-P128"
created: 2026-12-28
reporter: "Nutzer"
---

# BUG-0510 — Sessions-Modal: Git-Kürzel stehen untereinander

## Gesehen

In den Karten des Sessions-Modals stehen die Kürzel git, gh, et untereinander; beim Überfahren legt sich zudem der
zusammengeklebte Kartentext als Tooltip über das Filterfeld.

## Erwartet

Kürzel in einer Zeile, kein Tooltip mit dem Kartentext.

## Repro

1. Session in einem Projekt mit GitHub-Remote anlegen.
2. Am Desktop das Sessions-Modal öffnen und die Karte überfahren.

**Häufigkeit:** immer

## Tests

`e2e/specs/sessions-modal.spec.ts`, Fall „BUG-0510“ (ohne Fix rot: 3 Zeilen statt 1).

## Eingrenzung

`apps/pwa/src/app/styles/66-sessions-modal.css`, `apps/pwa/src/app/Tooltip.tsx`. Ursache: `sim/P0032`.
