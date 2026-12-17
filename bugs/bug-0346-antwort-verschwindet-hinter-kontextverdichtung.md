---
id: BUG-0346
slug: antwort-verschwindet-hinter-kontextverdichtung
status: done
severity: S1
area: pwa
instance: dev
commit: "c9181194"
forge: "https://github.com/securesight-ai/AncientVoid/issues/799"
epic: ""
created: 2026-12-03
reporter: "Kai (Handy, Sitzung „Web Recherche“)"
---

# BUG-0346 — Nach der Antwort steht im Chat nur „Kontext verdichtet“, die Antwort ist weg

## Gesehen

Sitzung „Web Recherche“ (`9f963e15-a888-455a-8a08-f2aad4d988ca`), Handy. Kais_prompt
(seq 6699): „Die Antwort fehlt du hast nur Kontext verdichtet geschickt und dann nicht
weitergemacht.“ Sichtbar am Ende des Zugs: eine Zeile „pi: Kontext verdichtet“, Status
fertig — keine Antwort.

## Erwartet

Die Antwort des Zugs ist der sichtbare Abschluss des Zugs. Eine Kontextverdichtung ist
eine Fußnote darunter — klein, und sie darf weder den Platz der Antwort einnehmen noch
deren Inhalt verdrängen.

## Repro

Voraussetzung: eine Hub-Sitzung mit pi-Adapter, deren Kontext über die Marke
`autoCompactAtPercent` (70 % von 262 144) läuft, und ein Zug mit Tool-Arbeit *und*
abschließender Textantwort.

1. In der Sitzung „Web Recherche“ den Zug um seq 6690 in der Chat-Ansicht ansehen.
2. Ereignisfolge im Protokoll (Kurzform): `assistant` (6690, Antwort, 7 165 Byte) →
   `pi.usage` (6691) → `pi.context` (6692) → `pi.compaction_start` (6693) →
   `pi.compaction_end` (6694) → `pi.context` (6695) → `pi.early_compaction` (6696) →
   `session.turn_end` (6697).
3. Chat-Ansicht: die Antwort ist nicht zu sehen, letzter Eintrag ist die
   Verdichtungsmeldung.

## Ursache (im Code belegt, nicht gemutmaßt)

`turnsOf` in `apps/pwa/src/features/session/turns.ts` sammelt den Agententext, solange
eine Tool-Arbeit offen ist, in `pending`. Erst `closeTurn()` (bei `session.turn_end`)
schiebt `pending` als Antwort in die Liste. Dazwischen griff der Zweig
„Fehler und die wenigen Systemzeilen, die der Chat schon heute zeigt“:
`pi.compaction_start` und `pi.compaction_end` bestehen `showInChat` (Zeile 47 ff. in
`event-filter.ts`), der Zweig wirft zuerst `pending` — **die Antwort** — in den
Arbeits-Block als Notiz und schiebt dann die Verdichtungsmeldung als offenen Eintrag.
Ergebnis: die Antwort liegt im zugeklappten „Arbeit“-Block, die Verdichtung steht allein
am Zugende.

## Wirkung

Nicht nur unschön: eine lange Antwort ist für den Nutzer **verloren**, obwohl sie
protokolliert ist (Blob 7 165 Byte). Schwere S1, weil der Kernfall — „Agent recherchiert
lang, antwortet dann“ — regelmäßig vorkommt und jede solche Sitzung auf dem Handy
scheinbar unbeantwortet endet.

## Behoben

`turnsOf` behandelt Kontext-Messwerte und Verdichtungsmeldungen (`pi.usage`,
`pi.context`, `pi.early_compaction`, `pi.compaction_*`, `pi.auto_compaction_*` sowie die
`acp`/`claude`/`codex`-Pendants) als eigene Klasse: sie werden im Zug gesammelt, stören
`pending` **nicht** mehr, und am Zugende erscheint genau eine Sammelzeile
(`{ kind: "kontext" }`, CSS `turn-kontext`, klein und `--fg-dim`). Reine Messwerte ohne
Verdichtung erzeugen nichts — die Zahl zeigt die Kontextleiste oben schon.

Nachweis: `apps/pwa/test/features/session/turns-kontext.test.ts` baut die echte Folge aus
dieser Sitzung nach (7 Fälle): Antwort bleibt ein offenes Ereignis, kein
Verdichtungs-Einzel-Eintrag, Sammelzeile zuletzt, Text „Kontext verdichtet · Fenster
262 K“ bzw. „Kontext verdichtet · 199 K → 112 K · Fenster 262 K“.

## Beleg (17.12.2026, EPIC-P113 T113.10)

Fix: [PR #720](https://github.com/securesight-ai/AncientVoid/pull/720) (`eee643d1d`, 03.12.2026, damals als
BUG-0342 geführt). Auf `main` ef28a42ec+ erneut ausgeführt, beide grün:

- `apps/pwa/test/features/session/turns-kontext.test.ts` — 9 Tests grün.
- `e2e/specs/harness.spec.ts` „BUG-0316: Claude zeigt die Verdichtung und danach die neu gemessene Füllung“ —
  1 grün (Verdichtung als eine Fußnote am Zugende, `.tail-scroll .turn-kontext`).

Das Issue [#799](https://github.com/securesight-ai/AncientVoid/issues/799) steht noch offen; Schließen ist Sache des Eigentümers.

