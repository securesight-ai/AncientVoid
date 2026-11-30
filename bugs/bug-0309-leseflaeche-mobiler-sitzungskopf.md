---
id: BUG-0309
slug: leseflaeche-mobiler-sitzungskopf
status: done
severity: S3
area: pwa
instance: dev
commit: "6f605c76"
forge: "https://github.com/securesight-ai/AncientVoid/issues/556"
epic: "EPIC-P8"
created: 2026-11-30
reporter: "Nutzermeldung vom 30.11.2026"
---

# BUG-0309 — Mobiler Sitzungskopf lässt weniger als die halbe Höhe zum Lesen

## Gesehen

Bei 390×844 misst der Leseflächen-Test unmittelbar nach dem Öffnen. Die
Eintrittsanimation verschiebt zu diesem Zeitpunkt auch den fixierten Dock.
Nach der Animation und bei ruhender Sitzung bleiben rund 395 px nutzbar,
also 46,8 % der Höhe.

## Erwartet

Bei derselben Größe ohne Tastatur bleiben gemäß AC-P8-5 mindestens 50 % der
Höhe sichtbar. Titel und Ursprung öffnen weiterhin die Sitzungsdetails.

## Repro und Logs

Eine kurze OpenCode-Sitzung im lokalen Test-Hub abschließen lassen und sie
mit Chromium bei 390×844 öffnen. Nach Ende der Eintrittsanimation die
Schnittmenge der Inhaltsfläche mit dem sichtbaren Bereich über dem Dock messen.

`e2e/specs/layout.spec.ts` meldete auf dem Ausgangsstand
`Expected: >= 0.5; Received: 0.46800947867298576`.

## Eingrenzung und Fix

`SessionTail.tsx` legt Titel und Ursprung als zwei eigene 44-px-Tippziele
mit derselben Aktion an. Ein gemeinsamer Knopf zeigt beide Texte in eigenen
Zeilen. Die Messung in `e2e/specs/layout.spec.ts` wartet auf den ruhenden
Zustand und erfasst die tatsächlich sichtbare Höhe.
