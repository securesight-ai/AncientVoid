---
id: P0082
title: Chat antwortet nach dem Wechsel auf Qwen 4 nicht mehr, weil die Denkstufe Aus die Engine nie verlaesst
status: solved
area: chat
opened: 2026-12-31
updated: 2026-12-31
models: [qwen4-q4pide, qwen3.8-flash-next-iq3_s]
adr: [0158]
skills: []
superseded_by:
---

# P0082: Chat antwortet nach dem Wechsel auf Qwen 4 nicht mehr, weil die Denkstufe Aus die Engine nie verlaesst

**Gemeldet (Kai, 31.12.2026):** Der Modellwechsel in /chat ging nicht. Nach dem Wechsel auf Qwen 4 (per Bitte an den Assistenten)
antwortete die neueste Unterhaltung nicht mehr, und die Denkstufe ließ sich nicht ändern.

**Vermutung (vor der Messung):** Die Unterhaltung hängt nicht am Modellwechsel, sondern an der Denkstufe „Aus“.

## Versuche

- V1 2026-12-31 – Verlauf der vier Chat-Sitzungen von 10:33 bis 10:46, nur lesend
  - **Erwartung (vor dem Test):** ein Fehler des Anbieters, den der Chat nicht zeigt.
  - **Ergebnis:** 10:33 Modellwahl „Qwen 4“ im Chat: Übergabe an pi, die Engine blieb Strata und antwortete 401. 10:41 bis 10:42 drei Fragen
    an FreeHand, während die Engine startete: je nach 3 s gescheitert. 10:44:47 Denkstufe „Aus“; ab da jede Frage 400, Engine kennt `off` nicht.
    10:45:43 „Mittel“ vom Hub bestätigt, gesendet wurde weiter `off`.
  - **Entscheidung:** vier getrennte Ursachen, siehe V2 bis V4.
- V2 2026-12-31 – welche Stufen nimmt die Engine an (Paiton r2.6, kleine Anfragen, direkt und über den Messpunkt)
  - **Erwartung (vor dem Test):** `none` geht, `off` nicht.
  - **Ergebnis:** direkt: `none` bis `max` gehen, `off` → 400. Über den Messpunkt `llm-meter`: auch `none` → 400, denn er schreibt für Qwen 4
    `none` in `off` um. „Aus“ ist damit für alle Programme kaputt. Der Messpunkt liegt außerhalb dieses Repos.
  - **Entscheidung:** mit Kais Auftrag vom 31.12. behoben: Der Messpunkt schickt für Qwen 4 `none`, wenn „Aus“ gewählt ist. Gemessen über Port 8080:
    `none` und `off` → 200 ohne Denken, die übrigen Stufen weiter 200.
- V3 2026-12-31 – pi-Adapter: Stufe beim Neustart eines gescheiterten Gesprächs, echtes pi, Qwen 4
  - **Änderung:** `start()` und `recover()` übernehmen die Stufe des Hubs; das Angebot je Modell kommt aus pis `models.json`; „Standard“ wird nie „Aus“.
  - **Erwartung (vor dem Test):** „Aus“ scheitert wie gemeldet, dieselbe Unterhaltung antwortet danach mit „Hoch“.
  - **Ergebnis:** wie erwartet, auch mit „Standard“. Vorher warf `start()` die Stufe weg, pi nahm `off` aus seiner Sitzungsdatei.
    Angebot für Qwen 4 jetzt `off, low, high, xhigh`, vorher `off, minimal, low, medium, high`.
  - **Entscheidung:** übernommen.
- V4 2026-12-31 – Statuszeile im Chat
  - **Änderung:** ein Zugende mit `reason: error` ist kein „Fertig“; die Zeile nennt den Grund in Alltagssprache.
  - **Erwartung (vor dem Test):** mit dem alten Stand steht nach einem gescheiterten Zug „done“, bei vorhandener Antwort also gar nichts.
  - **Ergebnis:** bestätigt, Test vorher rot.
  - **Entscheidung:** übernommen.

- V5 2026-12-31 – Gegenprüfung von V3 und V4 und ihre Nacharbeit
  - **Ergebnis:** Drei Nebenwirkungen. (1) Modellwechsel mit gesetzter Stufe wurde öfter abgelehnt als vorher, weil das Angebot jetzt stimmt.
    (2) „Es kam keine Antwort“ stand auch unter Teilantworten: 34 von 74 früheren Fehlzügen dieser Art hatten neuen Text. (3) Der offene
    Video-Spieler lud beim Schreiben bis zu sechs Bruchstücke der Kennung. Dazu älter: „Standard“ hieß „Mittel“, pi startet hier mit `xhigh`.
  - **Entscheidung:** behoben (ADR-0158 Nachtrag 3): Stufe rückt mit, neuer Satz, nur ganze Video-Kennungen, „Standard“ aus pis Einstellungen.

**Beleg:** `packages/adapters/pi/test/denkaufwand.test.ts`, `packages/adapters/pi/test/rpc-adapter.test.ts`, `apps/pwa/test/features/chat/status.test.ts`.

**Weiter:** Den Modellwechsel aus V1 führt [P0084](P0084-modellwechsel-im-chat-aendert-nur.md).
