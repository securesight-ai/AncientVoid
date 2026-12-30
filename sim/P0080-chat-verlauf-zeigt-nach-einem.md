---
id: P0080
title: Chat-Verlauf zeigt nach einem Hub-Neustart überall dieselbe Zeit, weil er updatedAt statt der letzten Aktivität liest
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: []
adr: [0198]
skills: []
superseded_by:
---

# P0080: Chat-Verlauf zeigt nach einem Hub-Neustart überall dieselbe Zeit, weil er updatedAt statt der letzten Aktivität liest

**Gemeldet (Kai, 30.12.2026, Bild der Desktop-Leiste):** „speicherst du überhaupt die datums ordentlich sieht nicht so
aus?! man kann auch gar nicht wirklich lesen was dort steht und tooltip fehlt auch“ — alle Zeilen „vor 10 Min.“.

**Suspected cause:** Der Verlauf liest `updatedAt`. Der Hub schreibt beim Wiederanlauf für jede Sitzung
`session.recovered` (`session-recover-one.ts`), und jedes Systemereignis setzt `record.updatedAt = event.ts`
(`session-emit.ts`). Die letzte Aktivität (`lastActivity.at`, `activityOf` in `session-state.ts`) zählt
`session.recovered` nicht und bleibt richtig.

## Attempts

- V1 2026-12-30 – gespeicherte Zeiten der Chat-Gespräche (Hub-DB nur lesend, nach Rollout #2088)
  - **Context:** `data/hub.db`, Tabelle `sessions`, nicht abgelegte Gespräche des Chat-Projekts (16).
  - **Change:** nichts, gemessen.
  - **Why:** Kais Frage, ob die Daten richtig gespeichert sind.
  - **Hypothesis:** wie oben.
  - **Expected (before the test):** `updated_at` bei allen gleich (Neustart 22:42–22:43 UTC); `last_activity.at` und
    `created_at` verschieden und plausibel.
  - **Result:** bestätigt: 16 Gespräche, 1 verschiedener `updated_at`-Wert (`2026-12-30T22:42:57Z`); `last_activity.at`
    zwischen 29.12. 08:16 und 30.12. 16:50 UTC, `created_at` zwischen 28.12. und 30.12.
  - **Decision:** adopted — die Daten stimmen, die Leiste liest das falsche Feld.
  - **Evidence:** `sqlite3 "file:data/hub.db?mode=ro" "select updated_at, json_extract(last_activity,'$.at'), created_at from sessions …"`.
- V2 2026-12-30 – Verlauf nach letzter Aktivität, Zeile lesbar, Tooltip
  - **Context:** vitest; Probeseite mit echtem CSS (390 / 1280 px).
  - **Change:** Chat-API reicht `lastActivity.at` durch; Verlauf sortiert und zeigt danach; Projektkarten ebenso; Titel
    bis zwei Zeilen, Zeit darunter; Tooltip mit Titel und beiden Zeiten; unter „Zuletzt angelegt“ das Anlagedatum.
  - **Why:** Ursache beheben und Kais Lesbarkeit/Tooltip.
  - **Hypothesis:** mit `lastActivity.at` übersteht die Reihenfolge jeden Neustart.
  - **Expected (before the test):** neuer Test am alten Stand rot (Reihenfolge nach Eingang, gleiche Zeit), danach grün;
    Titel in der 272-px-Leiste mit mindestens doppelt so vielen sichtbaren Zeichen.
  - **Result:** wie erwartet: neuer Fall in `readout.test.ts` am alten Stand rot, danach grün; 348 Fälle chat+overview+css
    grün. Probeseite im echten Chat-Rahmen: Desktop-Leiste 272 px, Titel 190 px breit auf bis zu zwei Zeilen (Eintrag
    69 px, kurze Titel 52 px), am Handy 308 px; ✕ in der Karte, Überlauf 0, hell und dunkel; Tooltip zweizeilig.
  - **Decision:** adopted, Nachtrag in ADR-0198.
  - **Evidence:** `apps/pwa/test/features/chat/readout.test.ts` „ordnet und datiert nach der letzten Aktivität (P0080)“.
