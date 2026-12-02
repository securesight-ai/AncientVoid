# Stufe 0 — Briefing

Ziel: ein strukturiertes `brief` im Plan, ohne den Nutzer zu zermürben.

1. **Projekt lesen, nicht fragen:** Framework und Tokens (`package.json`, `apps/pwa/src/app/styles/00-tokens.css`),
   vorhandene Entwürfe (`docs/mockups/*`), Marken-/Designhinweise (`DESIGN.md`, `docs/`).
2. **Eine Rückfrage** (`AskUserQuestion`, bis zu 4 Fragen in einem Aufruf), nur zu dem, was sich nicht
   ableiten lässt: Ziel des Screens, Zielgruppe, Job („die Seite bucht/zeigt/entscheidet …“), harte
   Grenzen (Geräte, Barrierefreiheit, Marke). Fehlt die Antwort: Annahme notieren, weiterarbeiten.
3. **Satz anlegen:** `hubctl mockup new <slug> --goal "<Ziel>"` erzeugt den Ordner aus
   `docs/mockups/_template/`. Danach `brief.audience`, `brief.job`, `brief.constraints` füllen.
4. Annahmen als Liste in `DESIGN.md` unter „Offene Fragen“.

Fertig, wenn `hubctl mockup validate <id>` grün ist und `brief.goal` den Job nennt.
