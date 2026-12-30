---
id: P0078
title: Push kommt auf dem iPhone nicht an und das Abo geht verloren, weil Apple strenger ist als FCM
status: open
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: [claude-opus-5-6]
adr: [0026]
skills: []
superseded_by:
---

# P0078: Push kommt auf dem iPhone nicht an und das Abo geht verloren, weil Apple strenger ist als FCM

**Auftrag (Kai, 30.12.2026):** AncientVoid soll auch auf dem iPhone laufen, „robust und resilient“. Bis dahin gab es nur ein
Abo, bei FCM (Android).

**Vermutung (vor der Messung):** Der Versand ist auf FCM abgestimmt. Apple prüft den Absender und bestraft Nachrichten ohne
Meldung; beides fällt auf Android nicht auf.

## Versuche

- V1 2026-12-30 – Absender gegen Apples Dienst (`web.push.apple.com`, Wegwerfschlüssel, erfundenes Gerät)
  - **Änderung:** nur der Absender: `mailto:…@localhost` (bisherige Vorgabe) gegen eine Adresse mit echter Domain.
  - **Erwartung (vor dem Test):** localhost wird wegen des Absenders abgewiesen, die echte Domain nur wegen des erfundenen Geräts.
  - **Ergebnis:** localhost → 403 `BadJwtToken`; echte Domain → 400 `BadWebPushToken`. Mit dem Versand des Hubs wiederholt,
    vorher und nachher: gleiches Bild.
  - **Entscheidung:** übernommen (ADR-0026 Nachtrag 1).
- V2 2026-12-30 – Nachricht bei offener App
  - **Änderung:** Service Worker fragt vor dem Schweigen, bei welchem Dienst das Abo liegt.
  - **Erwartung (vor dem Test):** der alte Worker schweigt auch bei Apple; WebKit zählt das und löscht das Abo beim dritten Mal
    (`maxSilentPushCount = 3`, `PushService::incrementSilentPushCount`).
  - **Ergebnis:** alter Worker im Test: keine Meldung bei Apple. Neuer Worker: Meldung bei Apple und in jedem Zweifelsfall,
    weiterhin keine bei FCM. Das Löschen selbst ist aus dem WebKit-Quelltext gelesen, nicht am Gerät gesehen.
  - **Entscheidung:** übernommen (Nachtrag 2).
- V3 2026-12-30 – Verlorenes Abo und hängender Dienst
  - **Änderung:** Gerät merkt sich sein Abo; der Hub beliefert Geräte nebeneinander.
  - **Erwartung (vor dem Test):** vorher bleibt ein verlorenes Abo verloren, und ein hängender Dienst hält alle weiteren auf.
  - **Ergebnis:** beide Tests am alten Code rot, am neuen grün.
  - **Entscheidung:** übernommen (Nachtrag 3 und 4).

**Beleg:** `apps/hub/test/features/push/push.test.ts`, `apps/pwa/test/public-sw.test.ts`, `apps/pwa/test/app/push.test.ts`.

**Offen:** die Abnahme auf einem echten iPhone: vier Meldungen bei offener App, danach `gone = 0` und ein frisches `last_ok_at`.
