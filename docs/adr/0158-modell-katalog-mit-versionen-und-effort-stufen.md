# ADR-0158 — Modell-Katalog mit Versionen und Effort-Stufen

Status: vorgeschlagen (22.12.2026) · Bezug: [EPIC-P122](../../epics/EPIC-P122-modell-katalog-und-effort.md), ADR-0018, ADR-0054, ADR-0155.

## Kontext

Am 22.12.2026 kennt Claude Code 2.1.353 Opus 5.6 und Sonnet 5.6; die Aliase `opus` und `sonnet` zeigen
schon darauf. Das Dropdown zeigte nur die unversionierten Aliase (`packages/adapters/claude/src/index.ts`,
`models()`), und es gab keine Wahl der Denktiefe. Der Modellkatalog der CLI nennt je Modell die erlaubten
Effort-Stufen; `--effort` nimmt `low`, `medium`, `high`, `xhigh`, `max`. Nicht jedes Modell kennt alle
Stufen (Opus 4.6 und Sonnet 4.6 ohne `xhigh`, Haiku 4.5 ohne Stufen). `ModelOption` ist heute nur
`{ id, label? }`.

## Entscheidung

1. **Katalog:** `models()` liefert Aliase *und* feste Versionen. Der Alias folgt der neuesten Version,
   die feste ID hält sie fest. Das ist mit PR #1676 für Claude umgesetzt. `modelsCommand` (ADR-0054)
   schlägt weiter die eingebaute Liste.
2. **Effort ist ein eigenes Feld, nie Teil der Modell-ID.** `ModelOption` bekommt optional
   `efforts?: string[]` (die für dieses Modell erlaubten Stufen) und `defaultEffort?: string`.
   Fehlt `efforts`, zeigt die PWA keine Auswahl („unbekannt ≠ keine Stufen“ gilt nur für die Anzeige,
   der Adapter reicht dann nichts durch).
3. **Wahl:** Der Wert reist mit dem Start (`SessionSpec`) und mit der Einmalwahl pro Nachricht
   (ADR-0155) als `effort`. Der Claude-Adapter setzt `--effort <stufe>` und lässt es weg, wenn nichts
   gewählt ist (CLI-Standard gilt). Der Hub prüft die Stufe gegen den Katalog des Adapters und lehnt
   unbekannte Stufen mit klarer Meldung ab, statt sie durchzureichen.
4. **Journal:** Die gewählte Stufe steht im Session-Meta und in `session.turn_model` — was gewählt
   wurde, ist nicht das, was lief (Leitsatz ADR-0155).
5. **Quelle der Stufen:** zunächst feste Tabelle im Adapter, gepflegt wie die Modellliste. Ein Abruf
   aus dem CLI-Katalog ist ein Folgeschritt, sobald dessen Format als stabil belegt ist.
6. **Andere Adapter** (Codex, Copilot, ACP) liefern `efforts` nur, wenn ihr Anbieter eine solche Stufe
   hat; bis dahin bleibt das Feld leer.

## Folgen

- Additive Vertragsänderung, keine Migration. Alte Sessions und Clients bleiben gültig.
- Eine feste Tabelle veraltet; Test und Retro-Punkt: Katalog bei jedem neuen Modell nachziehen.
- Verworfen: Effort als Suffix der Modell-ID (`opus-5-6:high`) — vermischt zwei Wahlen, bricht
  `--resume` und die Anzeige der gelaufenen Modelle.
