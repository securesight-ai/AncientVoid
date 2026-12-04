---
id: BUG-0352
slug: cliamp-antwortete-unter-last-leer-und-der-mini-flackert
status: fixed
severity: S2
area: core
instance: dev
commit: "90fb1455"
forge: "https://github.com/securesight-ai/AncientVoid/issues/784"
epic: EPIC-P104
created: 2026-12-04
reporter: Nutzer (Live-Betrieb, omarchy) + Agent (Repro)
---

# BUG-0352 — cliamp antwortet unter Last leer: der Mini-Player flackert im Sekundentakt

## Gesehen

Live am 04.12. (nach PR #779): der Mini-Player im Kopf blendet auf der Übersicht
im Sekundentakt ein und aus. DOM-Walk über 14 Sekunden: `div.media-mini` ist im
einen Sekunden-Takt da, im nächsten weg. Der Endpoint `GET /api/player` liefert im
Wechsel `snapshot: <voll>` und `snapshot: null`.

Repro ohne UI: 24 parallele `cliamp remote state` gegen den laufenden Daemon —
2 Antworten kommen mit **Exit-Code 0 und leerem stdout**. Der Transport wirft beim
Parse, `safeJson` liefert `null`, die Route reicht `null` durch, der Mini-Player
versteckt sich — beim nächsten Poll ist der Snapshot wieder da. Das Flackern ist
also die Kette Daemon-Launen → `null` → UI-Ein/Aus.

## Erwartet

Ein einzelner leerer Daemon-Blick darf die UI nicht zum Flackern bringen: die Brücke
hält den letzten bekannten Zustand für Display-Zwecke fest (so wie sie schon den
letzten Status hält) und gibt ihn weiter, bis der Daemon wieder antwortet. Fail-loud
bleibt für echte Fehler (Daemon weg → `unavailable`, Befehl gegatet → sichtbarer
Fehler in der Historie).

## Repro

Voraussetzung: Hub mit aktiver Player-Brücke, cliamp-Daemon läuft, Medium aktiv.

1. `GET /api/player` im Sekundentakt: `snapshot` pendelt zwischen voll und `null`.
2. `cliamp remote state` in parallelen Salven: gelegentlich Exit 0, stdout leer.

**Ergebnis:** der Mini-Player (und jeder andere Snapshot-Verbraucher) flackert.

## Ursache und Fix

Ursache: `PlayerBridge.state()` reichte das Daemon-Ergebnis unverändert durch —
ein Parse-Fehler aus leerem stdout wird zu `null` und damit zu „kein Medium".
Fix (die Antwortbare Schicht ist die Brücke, nicht der externe Daemon):
`state()` merkt den letzten nicht-leeren Snapshot und gibt ihn bei leerem Blick
weiter; der erste echte Blick vor jedem Kontakt bleibt `null`. Test in
`packages/core/test/modules/player.test.ts` (rot ohne Fix).

## Verifikation

Neuer Kern-Test grün; E2E `media-hub.spec.ts` unverändert grün; Live gegen den
laufenden Hub: `GET /api/player` liefert 10× in Folge denselben Snapshot, der
Mini-Player bleibt stehen.
