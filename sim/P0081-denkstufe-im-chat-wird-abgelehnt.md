---
id: P0081
title: Denkstufe im Chat wird abgelehnt, weil der Hub nach einem Neustart das Angebot des Agenten nicht kennt
status: solved
area: chat
opened: 2026-12-31
updated: 2026-12-31
models: [qwen3.8-flash-next-iq3_s]
adr: [0158]
skills: []
superseded_by:
---

# P0081: Denkstufe im Chat wird abgelehnt, weil der Hub nach einem Neustart das Angebot des Agenten nicht kennt

**Gemeldet (Kai, 31.12.2026):** Im Chat auf Qwen3.8-Flash-Next die Denkstufe auf „Aus“ gestellt; die App sagte nur
„Die Änderung wurde vom Hub abgelehnt.“

**Vermutung (vor der Messung):** Der Katalog bietet „none“ an, also fällt die Ablehnung erst im Adapter.

## Versuche

- V1 2026-12-31 – Verlauf der betroffenen Sitzung, nur lesend
  - **Änderung:** keine.
  - **Erwartung (vor dem Test):** ein Ereignis des Adapters zum Zeitpunkt des 422.
  - **Ergebnis:** viermal `acp.effort_unavailable` für „none“ (00:40, 02:23, 02:23, 02:24). Der Agent läuft seit 30.12. 16:17 und hat
    seine Stufen beim Laden genannt; danach wurde er neunmal nach einem Hub-Neustart übernommen (`acp.recovered`). `recover()` baut
    den Zustand neu auf, ohne das Angebot (`state.offered`). Betroffen ist damit jede übernommene ACP-Sitzung, auch beim
    Modellwechsel. Dazu stammen 32 von 37 laufenden FreeHand-Agenten von vor den Denkstufen und kennen die Option gar nicht.
  - **Entscheidung:** Ursache belegt.
- V2 2026-12-31 – `session/load` an einer offenen Sitzung, echtes FreeHand, Wegwerf-Sitzungen
  - **Änderung:** Unterhaltung im laufenden Prozess neu laden, danach „none“ setzen; aktueller Stand und Stand vor den Denkstufen.
  - **Erwartung (vor dem Test):** der aktuelle Stand nennt seine Stufen erneut, der alte nicht.
  - **Ergebnis:** aktuell: Stufen wieder da nach 0,1 s, „none“ gilt. Alt: leeres Angebot, `session/set_config_option` → „Method not found“.
  - **Entscheidung:** übernommen: neu laden; kennt der Agent Stufen gar nicht, frischer Prozess für dieselbe Unterhaltung.
- V3 2026-12-31 – neuer Adapter gegen echtes FreeHand, übernommener Agent
  - **Erwartung (vor dem Test):** „none“, Standard und „low“ gelingen, „max“ wird abgelehnt; ein neuer Prozess nur beim alten Stand.
  - **Ergebnis:** wie erwartet. 97 ms im selben Prozess, 438 ms mit frischem Prozess; FreeHands Sitzungseinstellung folgt.
  - **Entscheidung:** übernommen (ADR-0158 Nachtrag 31.12.).

- V4 2026-12-31 – ausgelieferter Adapter über einen eigenen tmux-Server, alter Agent, vier Durchläufe
  - **Erwartung (vor dem Test):** die Stufe gilt mit frischem Prozess; der Hub bemerkt vom Wechsel nichts.
  - **Ergebnis:** Stufe gilt nach 2,1 bis 3,5 s (tmux meldet das Ende erst mit dem nächsten Rundgang). Die Antwort kommt aber rund
    217 ms nach dem Ende des alten Agenten, der Hub bewertet dessen Ende nach 250 ms: eine sofort nachgeschickte Frage gälte als
    Abbruch. Test am Hub: `interrupted` statt `working`.
  - **Entscheidung:** Das Ende eines ersetzten Agenten zählt nicht mehr (`currentAgent`), unabhängig von der Zeit.

**Beleg:** `apps/hub/test/features/sessions/replaced-agent-exit.integration.test.ts`, `packages/adapters/acp/test/effort.test.ts` („nach einem Hub-Neustart“, vier Fälle vorher rot),
`apps/pwa/test/features/chat/conversation.test.ts`.

**Lehre:** `recover()` ist ein zweiter Startweg. Was `start()` und `wake()` vom Agenten erfahren, fehlt dort, bis jemand neu fragt.
