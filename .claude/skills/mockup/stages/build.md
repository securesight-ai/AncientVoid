# Stufe 3 — Bau

Ziel: lesbare Wireframes, die in jeder Breite sauber umbrechen.

1. Pro Screen eine Datei `screens/<id>.lo.html` (Variante B: `<id>.b.lo.html`). `design-plan.json#screens[].files`
   führt jede Datei mit `fidelity`, `variant`, `path`.
2. Beginne mit `docs/mockups/_template/screens/start.lo.html`. Verlinke `../../_kit/wire.css`; baue mit den
   Bausteinen `.wf-page .wf-stack .wf-row .wf-grid .wf-card .wf-box .wf-btn .wf-nav` (siehe Kopf der Datei).
3. **Mobil zuerst:** schreibe die Handy-Regel, dann `@media (min-width: 600px)` und `(min-width: 900px)`.
   Die Seite zeigt diese Grenzen an; sie dürfen nur dort liegen, wo sich das Layout wirklich ändert.
4. **Platzhalter statt Fakten:** Text als `<span data-ph>…</span>`; keine echten Zahlen, Preise, Namen.
5. Interaktion nur im Prototyp-Modus: `data-flow="<trigger>"` auf dem Auslöser (siehe `flow[]`), keine
   eigenen Skripte außer `_kit/wire.js`.
6. **Varianten:** A ist die Empfehlung, B setzt eine **andere Idee**, keinen Farbwechsel.
7. `hubctl mockup validate <id>` nach jeder Datei. **Checkpoint:** Nutzer öffnet die Seite Entwürfe
   (Nebeneinander) und gibt `lo` frei; erst dann `hi`.

`hi` = dieselbe Struktur mit echten Tokens, echter Typografie, dem Signature-Detail und Beispieltext.
