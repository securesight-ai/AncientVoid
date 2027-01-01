---
id: BUG-0522
slug: inferenz-ladezeichen-am-chip-ersatzzeichen
status: open
severity: S4
area: pwa
instance: live
commit: "6b2ae5c44"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2123"
epic: "EPIC-P131"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode)"
---

# BUG-0522 — Inferenz-Seite: das Laden-Zeichen am Chip ist im Browser ein Ersatzzeichen

## Gesehen

Während ein Modell des Evo lud, zeigte die Inferenz-Seite am Chip „Gemma 4 12B“ anstelle des
Laden-Zeichens einen schmalen, hohen Kasten (Ersatzzeichen für eine fehlende Schriftglyph),
390×844 im E2E-Browser (Playwright Chromium auf dem Entwicklungsschreibtisch).

## Erwartet

Am Chip steht ein sichtbares Zeichen oder Symbol für „lädt“ — auf jedem Gerät, auf dem die App läuft,
oder keins. Nie ein Kasten.

## Repro

1. Test-Hub mit einem `pool`-Eintrag, Statistik → Inferenz im E2E-Browser (390×844) öffnen.
2. Ein Modell vorwärmen, das noch nicht geladen ist (`POST /api/inference/evo`).
3. Während der Ladezeit (3–8 s) den Chip ansehen, sobald die Liste „lädt“ trägt (alle 4 s).

**Ergebnis nach Schritt 3:** „Gemma 4 12B“ gefolgt von einem Kasten statt „⟳“.

**Häufigkeit:** immer in diesem Browser; am Handy nicht geprüft (P000 T000.92).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Browser des Live-Nachweises EPIC-P131, 390×844) |
| Commit | `6b2ae5c44` |
| Node-Version | 26.15.1 |
| Adapter | — (PWA, Statistik → Inferenz) |
| Repro-Weg | PWA (E2E-Browser, Screenshot) |

## Logs

Keine Protokollzeile — reine Darstellung. Schriftdeckung auf dem Rechner des Laufs:
`fc-list ':charset=27f3'` nennt „Adwaita Mono“ und „Noto Sans Math“, also nur Schriften außerhalb der
geladenen Webfonts; der Browser zeichnete dennoch ein Ersatzzeichen.

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| E2E | `e2e/specs/inferenz-pool-echtzeit.spec.ts`, Fall „lädt steht am Chip“ | grün — er prüft `toContainText("⟳")`, also den Text, nicht das gezeichnete Zeichen |

Ein Test auf Geometrie oder Bild wäre neu; er gehört zur Entscheidung, welches Zeichen oder Symbol künftig
steht.

## Eingrenzung

`apps/pwa/src/features/statistics/presentation/InferencePage.tsx`, `zustandZeichen()`: `" ⟳"` (U+27F3),
`" …"`, `" ⛔"`. Die Webfonts der App kommen als lateinische Teilmengen (Inter, Atkinson Hyperlegible,
Orbitron, Plex, JetBrains Mono); U+27F3 liegt außerhalb und hängt am System-Ersatzzeichensatz des Geräts.
Dasselbe Zeichen nutzt `"app.layout": "⟳ Layout"` in `apps/pwa/src/app/i18n.ts`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] erst am Handy ansehen (P000 T000.92): Ist das Zeichen dort ebenfalls ein Kasten, es durch ein Zeichen
      aus den geladenen Schriften oder ein Icon aus dem Design-System ersetzen und die Spec auf das Symbol
      umstellen.
