# Stufe 4 — Prüfung

Ziel: deterministisch belegen, dass nichts Grobes übersehen wurde.

1. `hubctl mockup verify <id> --render --json` — statische Regeln und, wenn ein Browser da ist, Render an
   mehreren Breiten. Läuft der Render nicht, steht das im Bericht („Render nicht gelaufen“) — **nie** als grün
   werten.
2. Stufen der Befunde: **Floor** blockiert (Kontrast, Fokus, Tippfläche, Überlauf, fehlende Grundattribute),
   **Reflex** ist mit begründetem Eintrag in `gates.overrides[]` überstimmbar, **Finish** ist Hinweis.
3. Zweite Meinung: starte eine frische Review-Session **ohne** Baukontext (nur Plan, Screens, Regelkatalog)
   und übernimm ihre Befunde im selben Format.
4. Bericht liegt in `verify/report.json`; die Seite zeigt Floor-Zahl und Alter.

Fertig, wenn Floor = 0. Sonst weiter mit Stufe 5.
