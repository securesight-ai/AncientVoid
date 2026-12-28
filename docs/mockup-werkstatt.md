# Mockup-Werkstatt: Entwürfe planen und auf jedem Gerät ansehen (EPIC-P99)

**Art:** how-to

Wireframes und Mockups entstehen als Dateien unter `docs/mockups/<id>/` und erscheinen in der PWA unter
**Mehr → Entwürfe** (`#/entwuerfe`). Vertrag und Grenzen: [ADR-0144](adr/0144-mockup-werkstatt.md).

## Einen Entwurf anlegen

1. Session starten und `/mockup <Auftrag>` aufrufen — der Skill [`mockup`](../.claude/skills/mockup/SKILL.md)
   führt durch Briefing, Richtung, Aufbau, Bau, Prüfung und Nachbesserung.
2. Oder von Hand: `hubctl mockup new <slug> --goal "<Ziel>"` legt den Ordner aus
   [`docs/mockups/_template/`](mockups/_template/design-plan.json) an.

## Prüfen und nachbessern

- `hubctl mockup verify <id> [--render]` — 46 statische Regeln in drei Stufen (Floor blockiert, Reflex ist mit
  begründetem Eintrag in `gates.overrides[]` überstimmbar, Finish ist Hinweis); mit `--render` zusätzlich Messung an
  360, 390, 820, 1180 und 1440 px (Überlauf, Tippfläche, Überdeckung, Konsole). Ohne Browser steht im Bericht
  „Render nicht gelaufen“ (Exit 2), nie ein stilles Grün.
- `hubctl mockup review-brief <id>` und `review-merge <id> <datei>` — frische Durchsicht ohne Baukontext.
- `hubctl mockup compare <vorher> <nachher>` — Inventar-Schutz bei Nachbesserungen.
- Die Seite Entwürfe zeigt Floor/Reflex/Finish je Screen, das Alter des Berichts und springt zur Fundstelle.

## Komponenten finden

Die Seite Entwürfe (Bereich „Komponenten“) und `hubctl mockup components <text>` durchsuchen **Quellen hinter einem
Vertrag** ([ADR-0145](adr/0145-komponentenquellen.md)): `local` (Bausteine des Kits, eigene Einträge in
`docs/mockups/components.json`) und `shadcn` (Registry-Format über HTTP/JSON; Namensräume stehen unter `registries` in
derselben Datei, z. B. `"@acme": "https://acme.example/r/{name}.json"`). Fällt eine Quelle aus, antwortet die lokale
weiter und der Grund steht sichtbar daneben; ein Zwischenspeicher-Treffer trägt seine Zeit. Ranking: Textnähe,
Framework, schon gewählte Komponenten. Gewählte Komponenten gehören mit Quelle und Version in
`design-plan.json#components[]`.

## Aufbau eines Satzes

| Datei | Zweck |
|---|---|
| `design-plan.json` | maschinenlesbarer Plan (Schema v1: Ziel, Breiten, Screens, Varianten, Flow, Entscheidung) |
| `DESIGN.md`, `DIRECTION.md` | Begründungen und Richtungen für Menschen |
| `screens/<id>.lo.html` | Wireframe; `<id>.b.lo.html` ist Variante B, `*.hi.html` die ausgearbeitete Fassung |
| `verify/report.json` | Prüfbericht (Floor/Reflex/Finish je Screen, Render gelaufen ja/nein, frische Durchsicht) |

Gemeinsamer Baukasten: [`docs/mockups/_kit/wire.css`](mockups/_kit/wire.css).

## Ansehen

- **Projekt und Stand:** erst das Projekt wählen; hat es Worktrees mit neuen oder geänderten Entwürfen,
  erscheint die Auswahl **Stand** (Haupt-Checkout oder ein Worktree, bei Hub-Sessions mit ihrem Titel).
  So sind Entwürfe sichtbar, bevor sie gemergt sind. `#/entwuerfe?session=<id>` öffnet direkt den
  Worktree einer Session. Mit `&set=<id>` öffnet sich der Satz direkt. Für einen eindeutigen
  Projektnamen funktioniert auch `#/entwuerfe?project=AncientVoid&set=2026-12-27_arbeitsplatz`.
  Die separate Demo zeigt den öffentlichen Beispielsatz über „Entwürfe“ im Demo-Streifen.
- **Rahmen:** ein Gerät in echter CSS-Breite (das Iframe hat die Gerätebreite, nur die Anzeige wird
  skaliert — Medienabfragen des Entwurfs greifen wie am Gerät).
- **Nebeneinander** (Handy, Tablet, PC mit gemeinsamem Maßstab), **Vergleich** (Variante A | B),
  **Echt** (ohne Rahmen, füllt den Bildschirm — so siehst du den Entwurf am Handy selbst in Originalgröße).
- Hell/Dunkel und Schriftfaktor lassen sich umschalten; die Breitengrenzen des Entwurfs stehen unter der Vorschau.
- **Anmerkungen** gehen mit Vorschau an die verknüpfte Session (`session` im Plan); **Entscheidung** hält nur
  ein Mensch fest.

## Sicherheit

Entwürfe sind vom Agenten erzeugtes HTML und werden nie vertraut: Auslieferung mit Content-Security-Policy ohne
Netz, `sandbox` ohne `allow-same-origin`, Skripte nur bei `"interactive": true`. Pfade bleiben innerhalb der
konfigurierten Projektordner.
