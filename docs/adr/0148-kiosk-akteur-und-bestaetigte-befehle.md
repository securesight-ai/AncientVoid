# ADR-0148 — Kiosk-Akteur und bestätigte Befehle

**Status:** akzeptiert (2026-12-08) · **Betrifft:** AncientVoid P107, VoidWarden P16/P17, K5/K7/K9

## Entscheidung

Ein eigener `companion:<name>`-Token mit explizitem Kiosk-Geltungsbereich
authentifiziert den Companion, der als einziger die Hub-API aufruft. Die
bestehenden Desktop-Companion-Tokens behalten ihren bisherigen Umfang. Der
Geltungsbereich erlaubt explizit lesende Kiosk-Endpunkte, lokale STT,
Kiosk-Planung, planbestätigte Ausführung und die eingeschränkten
Medienfunktionen. Der Kiosk hält kein Hub-Token. Freigaberechte und menschliche
Zugänge bleiben außerhalb dieses Geltungsbereichs.

Der DE/EN-Regelmatcher erkennt die Kiosk-Phrasen aus dem öffentlichen Contract.
Mehrdeutige Namen führen zu einer Rückfrage. Nicht-Aufträge und unbekannte
Formulierungen laufen ins Leere. Der Kiosk-Kontext verwendet in dieser
Fassung keinen Modell-Fallback. Eingaben aus Agent-Ereignissen können keinen
Plan auslösen.

Lesende Pläne dürfen Kurzantworten zu Sessions und offenen Freigaben liefern.
Die Allowlist der Schreibpläne umfasst Session starten, auf eine offene
strukturierte Rückfrage antworten, anhalten, beenden, archivieren, anheften und
die ausdrücklich vorgesehenen Player-Befehle. Freier Prompt-Text,
`session.apply`, beliebige Aktionen, URL-Eingaben und Freigabeentscheidungen
liegen außerhalb der Allowlist.

Ein Schreibplan erhält ein einmaliges Bestätigungstoken, gebunden an Plan,
Ziel und die Identität des ausstellenden Kiosk-Tokens. Die Frist beträgt zehn
Sekunden. Der Hub nimmt das Token vor dem Ausführen atomar in Anspruch. Das
Gerät kann eine verspätete oder doppelte Nachricht nicht in einen zweiten
Schreibvorgang umwandeln. Die Ausführung verwendet die regulären Hub-Runner
mit dem Aufruferkontext. Die Policy autorisiert jeden konkreten Schritt.
Die gleichen Schreibziele sind mit dem Kiosk-Token ohne bestätigten Plan
nicht direkt erreichbar.

Die Hub-Antwort unterscheidet durchgeführt, wartet auf Freigabe, fehlgeschlagen,
teilweise ausgeführt und veraltet. Transkripte, Audio und Bestätigungstokens
erscheinen nicht in Logs oder Events. Plan- und Bestätigungszustand verfallen
bei Neustart. Bereits ausgeführte Nebenwirkungen folgen den regulären
Idempotenzregeln der jeweiligen Hub-Operation.

## Abnahme

Contract-, Policy- und Routentests prüfen insbesondere widerrufene oder fremde
Tokens, direkte Schreibaufrufe ohne Plan, Mehrdeutigkeit, Ablauf und parallele
Bestätigung. Der echte Kiosk gibt Ergebnisse erst nach bestätigter Hub-Antwort aus.
