---
id: BUG-0358
slug: umgebung-menue-bei-pc-offen-fehlt
status: done
severity: S3
area: pwa
instance: e2e
commit: "e9a7800b"
forge: https://github.com/securesight-ai/AncientVoid/issues/804
epic: EPIC-P101
created: 2026-12-05
reporter: agent (SiLenTTz, Review-Kette #795/#802)
---

# BUG-0358 — „Umgebung“ fehlt im Mehr-Menü, wenn die Session am PC offen ist

## Gesehen

Bei einer am PC geöffneten Session (pc.open) fehlt der Menüpunkt
„Umgebung“ unter „Weitere Ansichten“; der E2E `pc-offen.spec.ts:21`
wartet vergeblich auf das Menüelement und läuft auf Timeout.

## Erwartet

Der Eintrag erscheint, wenn die Session am PC offen ist —
Hauptzweig-Verordnung `workspacePossible || pc.open || activeTab === "umgebung"`.

## Repro

Voraussetzung: Hub + PWA aus dem Integrationszweig, mobiler Viewport.

1. Session öffnen, die am PC „offen“ ist (pc.open).
2. „Weitere Ansichten“ öffnen.

**Ergebnis nach Schritt 2:** „Umgebung“ fehlt, Klick-Timeout.

**Häufigkeit:** immer (lokal und im e2e-pr-Shard auf dem Zweig).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Eigenhub) |
| Commit | `e9a7800b` (integration/p101-sauber) |
| Node-Version | 22.x |
| Adapter | dummy (E2E) |
| Repro-Weg | Playwright |

## Logs

Keine — reiner Presentation-Fehler, keine Adapter-/Server-Beteiligung.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | — | nicht vorhanden (Dep/Props-Verlust zeigt sich erst in E2E) |
| E2E | `e2e/specs/pc-offen.spec.ts` | rot; mit Fix grün |

## Eingrenzung

`apps/pwa/src/features/session/presentation/SessionTabButtons.tsx` —
die Bedingung für den „Umgebung“-Eintrag verlor beim Presentation-Split
(EPIC-P101-B1) den Teil `|| pc.open`; `pc` war im Component nicht mehr
vorhanden. Fix: `pc` per Props vom View durchreichen (Muster wie
`SessionScrollArea`/`SessionTabPanels`) und die Bedingung
wiederherstellen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
