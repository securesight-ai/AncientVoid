---
id: P0083
title: Chat-Antworten melden sich auf dem Handy nicht, weil der Service Worker ein sichtbares Fenster fuer Aufmerksamkeit haelt
status: solved
area: chat
opened: 2026-12-31
updated: 2026-12-31
models: []
adr: [0026]
skills: []
superseded_by:
---

# P0083: Chat-Antworten melden sich auf dem Handy nicht, weil der Service Worker ein sichtbares Fenster fuer Aufmerksamkeit haelt

**Gemeldet (Kai, 31.12.2026):** „Ich bekomme auf dem Handy keine Benachrichtigung wenn eine /chat Nachricht da ist.“

**Vermutung (vor der Messung):** Der Hub sendet, das Handy schweigt.

## Versuche

- V1 2026-12-31 – Hub-Datenbank und Hub-Protokoll, nur lesend
  - **Messweg:** Zeigt das Handy eine Meldung, lädt es `icon-192.png` und `favicon-32.png` vom Hub. Kein Abruf heißt: nichts gezeigt.
  - **Erwartung (vor dem Test):** jede fertige Chat-Antwort erzeugt eine Meldung im Hub, aber nicht immer einen Symbol-Abruf.
  - **Ergebnis:** Hub und FCM liefern (Abo gesund, „fertige Züge“ an). Bei aktiver App 19 von 24 Chat-Antworten ohne Symbol-Abruf. Dazu zwei
    Fälle ohne Aktivität (09:34:20 und 10:13:45): 216 und 103 s vorher der letzte Abruf der App, danach erst nach 34 und 154 s wieder einer, und
    trotzdem keine Meldung, auch nicht verspätet.
  - **Entscheidung:** Zwei Ursachen im Service Worker. Er schweigt, sobald ein Fenster als sichtbar gilt; `/chat` zeigt aber weder Glocke noch
    Hinweis noch Ton. Und „sichtbar“ gilt auch für eingefrorene Fenster.
- V2 2026-12-31 – der Worker fragt das Fenster, echter Chromium mit echtem Worker und Fenster-Modul
  - **Änderung:** Still bleibt es nur, wenn ein Fenster binnen einer Sekunde bestätigt, dass der Mensch die Nachricht dort sieht.
  - **Erwartung (vor dem Test):** still bei genau dieser offenen Unterhaltung und in der klassischen Ansicht; Meldung bei anderer oder neuer
    Unterhaltung und bei einem Fenster, das nicht antwortet.
  - **Ergebnis:** wie erwartet, alle fünf Lagen.
  - **Entscheidung:** übernommen (ADR-0026 Nachtrag 31.12.).

- V3 2026-12-31 – drei echte Chat-Antworten nach dem Rollout von V2, dann echter Chromium mit verstummtem Hub
  - **Anlass:** Zur Antwort um 12:39:57 lud das Handy die Symbole erst um 12:40:53, in derselben Sekunde, in der die App aufwachte. Zu 12:43:41
    kam gar kein Abruf.
  - **Hypothese:** Chrome zeigt eine Meldung erst, wenn ihre Symbole geladen sind. Sie kommen über Tailscale, und das schläft mit dem Handy.
  - **Erwartung (vor dem Test):** Ein Symbol, das 15 s hängt, verzögert die Meldung um 15 s. Eingebettet erscheint sie sofort.
  - **Ergebnis:** bestätigt: 15,05 s gegen 0,05 s. Mit dem echten Worker, dessen Hub nicht mehr antwortet: alt nach 30 s noch keine Meldung, neu
    nach 0,05 s, ohne Abruf.
  - **Entscheidung:** übernommen (ADR-0026 Nachtrag 31.12., Punkt 5). Der Messweg aus V1 hatte damit eine Lücke: Kein Abruf hieß „nicht gezeigt
    oder noch wartend“. Ab jetzt gibt es keinen Symbol-Abruf mehr.

**Beleg:** `apps/pwa/test/public-sw.test.ts`, `apps/pwa/test/app/push-presence.test.ts`, `apps/hub/test/features/push/push.test.ts`.

**Nachweis im Betrieb:** Kais Handy, gesperrt, nach einer Chat-Antwort. Im Hub ist die Anzeige nicht mehr zu sehen (V3).
