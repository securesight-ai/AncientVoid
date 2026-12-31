---
id: P0084
title: Modellwechsel im Chat aendert nur den Namen, die Engine bleibt stehen
status: solved
area: chat
opened: 2026-12-31
updated: 2026-12-31
models: [qwen4-q4pide, qwen3.8-flash-next-iq3_s]
adr: [0199]
skills: []
superseded_by:
---

# P0084: Modellwechsel im Chat aendert nur den Namen, die Engine bleibt stehen

**Gemeldet (Kai, 31.12.2026):** „Wenn ich das Modell wechseln will, muss ja auch die Engine neu gestartet werden. Das hat gar nicht funktioniert.“

**Vermutung:** Der Chat ändert nur das Modell der Sitzung. Niemand startet den Dienst, und nichts hält Fragen, solange er lädt.

## Versuche

- V1 2026-12-31 – Verlauf der Chat-Sitzungen (siehe P0082 V1)
  - **Ergebnis:** bestätigt. Modellwahl „Qwen 4“: Die Engine blieb Strata und antwortete 401. Drei Fragen während des späteren Starts: je nach
    3 s gescheitert.
  - **Entscheidung:** Wechsel über den Dienst, Fragen im Hub halten (ADR-0199).
- V2 2026-12-31 – Zustand und Wechsel an echten systemd-Diensten (zwei harmlose `sleep`, die sich ausschließen; der zweite steht erst nach 9 s)
  - **Erwartung (vor dem Test):** gehalten, bis der zweite steht, höchstens einen Takt (4 s) länger; ein zweiter Auftrag wird abgelehnt.
  - **Ergebnis:** 12,0 s gehalten, dann frei. Zweiter Auftrag 409. Dauer des Starts mit 9,0 s gemessen. Die Engine auf Port 8080 lief durch.
  - **Entscheidung:** übernommen.
- V3 2026-12-31 – ganzer Weg im Browser (412 px, eigener Test-Hub, dieselben zwei Dienste, der zweite steht nach 22 s)
  - **Erwartung (vor dem Test):** Die Frage bleibt nach dem Neuladen sichtbar, scheitert nicht und wird ohne weiteres Zutun beantwortet.
  - **Ergebnis:** wie erwartet. Statuszeile „Das Modell startet gerade …“, auch nach dem Neuladen; Antwort 25 s nach dem Auftrag.
  - **Entscheidung:** übernommen.

**Beleg:** `apps/hub/test/features/chat/engines.test.ts`, `apps/hub/test/features/sessions/engine-hold.test.ts`, `apps/pwa/test/features/chat/machine.test.ts`.

**Offen:** der erste Wechsel eines echten Modells aus dem Chat. Ihn löst Kai aus, denn er nimmt allen Sitzungen ihr Modell.
