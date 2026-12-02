# Mockup-Werkstatt: Entwürfe planen und auf jedem Gerät ansehen (EPIC-P99)

**Art:** how-to

Wireframes und Mockups entstehen als Dateien unter `docs/mockups/<id>/` und erscheinen in der PWA unter
**Mehr → Entwürfe** (`#/entwuerfe`). Vertrag und Grenzen: [ADR-0143](adr/0143-mockup-werkstatt.md).

## Einen Entwurf anlegen

1. Session starten und `/mockup <Auftrag>` aufrufen — der Skill [`mockup`](../.claude/skills/mockup/SKILL.md)
   führt durch Briefing, Richtung, Aufbau, Bau, Prüfung und Nachbesserung.
2. Oder von Hand: `hubctl mockup new <slug> --goal "<Ziel>"` legt den Ordner aus
   [`docs/mockups/_template/`](mockups/_template/design-plan.json) an.

## Aufbau eines Satzes

| Datei | Zweck |
|---|---|
| `design-plan.json` | maschinenlesbarer Plan (Schema v1: Ziel, Breiten, Screens, Varianten, Flow, Entscheidung) |
| `DESIGN.md`, `DIRECTION.md` | Begründungen und Richtungen für Menschen |
| `screens/<id>.lo.html` | Wireframe; `<id>.b.lo.html` ist Variante B, `*.hi.html` die ausgearbeitete Fassung |
| `verify/report.json` | Prüfbericht (Floor-Befunde, Render gelaufen ja/nein) |

Gemeinsamer Baukasten: [`docs/mockups/_kit/wire.css`](mockups/_kit/wire.css).

## Ansehen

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
