---
id: BUG-0529
slug: chat-frage-waehrend-zusammenfassung-abgewiesen
status: done
severity: S2
area: pwa
instance: live
commit: "c497dfda4"
forge: ""
epic: ""
created: 2027-01-01
reporter: "Nutzer"
---

# BUG-0529 — Chat: eine Frage während der Zusammenfassung wird abgewiesen und nie beantwortet

## Gesehen

Die Antwort ist fertig, der Hub fasst danach den langen Verlauf zusammen. Wer jetzt weiterfragt, bekommt keine Antwort. Es sieht aus, als
nähme das lokale Modell keine zweite Anfrage an.

## Erwartet

Die Frage wartet und wird nach der Zusammenfassung von selbst beantwortet.

## Repro

1. Gespräch mit pi über `autoCompactAtPercent` bringen (live: 202.354 von 262.144 Token).
2. Nach der Antwort, solange die Zusammenfassung läuft, im Chat eine Frage senden.

**Ergebnis:** `POST /steer` antwortet 422, „pi: der vorige Zug prüft oder verdichtet noch den Kontext“. Die Frage steht im Verlauf, wird aber
nicht zugestellt. Live am 01.01.2027 um 20:10:46, Zusammenfassung 20:09:52 bis 20:11:41.

**Häufigkeit:** immer, solange die Zusammenfassung läuft.

## Ursache

Seit `5ad7a8bb5` (29.12.2026) hat die Zusammenfassung im Chat den eigenen Status `compacting`. `BUSY` in `chat/domain/status.ts` kannte ihn
nicht. Der Chat hielt das Gespräch für frei und schickte die Frage ohne `queue: true`. Parallelität war es nicht: Qwen 4 bediente zur selben
Zeit bis zu fünf Anfragen, erlaubt sind acht.

## Behebung

`compacting` zählt als beschäftigt: Die Frage kommt in die Warteschlange des Hubs und geht am Zugende los.

Nachweis am echten Modell (eigener Hub, pi, q4pide, Schwelle 30 %): ohne Korrektur 422 und keine Antwort, mit Korrektur `queued`, Zustellung
direkt nach `turn_end` und Antwort nach 10 s.

## Testlücke

`conversation.test.ts` prüfte das Einreihen nur beim Nachdenken. Neu: Fall mit laufender Zusammenfassung, ohne die Korrektur rot.
