---
id: BUG-0481
slug: api-vorschlag
status: done
severity: S2
area: contracts
instance: dev
commit: "6367df996"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1823"
epic: "P124"
created: 2026-12-27
reporter: "Zugangsprüfung im Test-Hub"
---

# BUG-0481 — Fehlender oder uneindeutiger API-Vorschlag

## Repro

1. Einen HTTP-401-Fehler ohne Ziel oder bei stummer Eingabe-Origin melden.
2. In derselben Sitzung bei erreichbarer Eingabe einen Fehler mit eindeutigem HTTPS-Ziel melden.
3. Statt einer Karte bleibt nur der erste Hinweis. Bei zwei Zielen auf derselben
   Zeile wurde das erste vorgeschlagen. Ein ungültiger Port löste eine Ausnahme aus.

## Behebung und Nachweis

Der Hub prüft mögliche Karten vor dem persistierten allgemeinen Hinweis. Nur ein
eindeutiges Paar aus HTTPS-Origin und Pfadanfang kann einen Vorschlag erzeugen.
Bei ungültigen oder mehrdeutigen Angaben bleibt die allgemeine Meldung.
Sieben Fälle zuerst rot, danach 60 Tests grün in
`detect.test.ts`, `access-proposals.integration.test.ts` und `access-notices.test.ts`.
