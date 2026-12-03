# Stufe 4 — Prüfung

Ziel: deterministisch belegen, dass nichts Grobes übersehen wurde.

1. `hubctl mockup verify <id> --render --json` — statische Regeln und, wenn ein Browser da ist, Render an
   mehreren Breiten. Läuft der Render nicht, steht das im Bericht („Render nicht gelaufen“) — **nie** als grün
   werten.
2. Stufen der Befunde: **Floor** blockiert (Kontrast, Fokus, Tippfläche, Überlauf, fehlende Grundattribute),
   **Reflex** ist mit begründetem Eintrag in `gates.overrides[]` überstimmbar, **Finish** ist Hinweis.
3. Zweite Meinung: `hubctl mockup review-brief <id>` gibt den Auftragstext (nur Plan, Screens, Regelkatalog —
   kein Baukontext). Gib ihn einer **frischen** Session als einzige Eingabe; ihre Antwort (JSON-Array) legst du in
   eine Datei und trägst sie mit `hubctl mockup review-merge <id> <datei>` ein. Floor der Durchsicht zählt mit.
4. Bericht liegt in `verify/report.json`; die Seite zeigt Floor/Reflex/Finish je Screen, das Alter und springt
   zur Fundstelle. Roter Floor sperrt die Entscheidung nicht, markiert sie aber.

Fertig, wenn Floor = 0. Sonst weiter mit Stufe 5.
