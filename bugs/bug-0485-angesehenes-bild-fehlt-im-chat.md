---
id: BUG-0485
slug: angesehenes-bild-fehlt-im-chat
status: open
severity: S3
area: pwa, adapter-claude
instance: dev
commit: "d0c9bbd5b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1835"
epic: ""
created: 2026-12-27
reporter: Kai (Nutzer)
---

# BUG-0485 — Ein Bild, das der Agent ansieht, fehlt im Chat, wenn es außerhalb des Projekts liegt

## Gesehen

Der Agent sah sich in einem Zug elf PNG-Dateien mit dem Lese-Werkzeug an. Im Chat erschien keine
davon, auch kein Hinweis, dass es ein Bild gab. Die Dateien lagen in einem Ordner außerhalb des
Projekts.

## Erwartet

Jedes Bild, das der Agent ansieht, steht direkt am Schritt im Chat, auch während der Arbeit und
unabhängig davon, wo die Datei liegt und von welchem Gerät aus man zusieht. Geht das im Einzelfall
nicht, steht dort der Grund statt nichts.

## Repro

Voraussetzung: Hub läuft, Session mit Adapter `claude`, Projekt `<projekt>`.

1. Ein PNG (größer als 75 KB) in einen Ordner außerhalb von `<projekt>` legen, zum Beispiel `/tmp/a.png`.
2. Den Agenten bitten, sich `/tmp/a.png` mit dem Lese-Werkzeug anzusehen.
3. In der PWA den Zug mit seinen Arbeitsschritten öffnen.

**Ergebnis nach Schritt 3:** Der Schritt „Read /tmp/a.png“ steht da, ohne Vorschau und ohne Hinweis.
Gegenprobe: Dieselbe Datei innerhalb von `<projekt>` liefert ein Vorschau-Ziel.

**Häufigkeit:** immer.

Vom Nutzer in der PWA gesehen (Zugriff von einem zweiten Rechner). Danach mit den Funktionen der PWA
und dem Ereignisprotokoll der Session nachgestellt; einen eigenen Browser-Lauf gab es nicht.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Zugriff über Tailscale |
| Commit | `d0c9bbd5b` (main; `tool-image.ts` ist im laufenden Stand gleich) |
| Node-Version | 26.13.1 |
| Adapter | claude |
| Repro-Weg | PWA |

## Logs

`toolImageRef` für einen Lese-Aufruf, Projektwurzel `/home/u/repos/demo`:

```text
Read: im Projekt   -> {"target":"project=%2Fhome%2Fu%2Frepos%2Fdemo","path":"bilder/a.png","name":"a.png"}
Read: außerhalb    -> null
Read: /tmp         -> null
```

Ereignisprotokoll der Session: Das Bild kommt beim Hub an, wird aber abgeschnitten gespeichert.

```text
Datei   73.993 B -> gespeichertes Ergebnis  98.833 B
Datei   81.171 B -> gespeichertes Ergebnis 100.088 B
Datei  147.603 B -> gespeichertes Ergebnis 100.088 B
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (PWA) | `apps/pwa/test/features/tool-image.test.ts` | prüft Pfade, aber nicht den Fall „außerhalb, Bild liegt im Ergebnis“ |
| Unit (Adapter) | `packages/adapters/claude/test/` | Bild-Block im Werkzeug-Ergebnis nicht abgedeckt |

Ohne Fix müssten rot sein:

- PWA: Lese-Schritt mit Bild im Ergebnis und Pfad außerhalb des Projekts zeigt eine Vorschau.
- PWA: Lese-Schritt ohne abrufbares Bild zeigt einen Hinweis statt nichts.
- Adapter: Ein PNG mit 150 KB kommt nach `normalize` und Speicherung Byte für Byte gleich heraus.

## Eingrenzung

- `apps/pwa/src/features/session/domain/tool-image.ts`, `refFuerPfad`: absolute Pfade außerhalb der
  Projektwurzel ergeben `null`. Der vorhandene Text „Bild hier nicht abrufbar — es liegt außerhalb
  des Projekts.“ erscheint deshalb nie, denn `ToolImageView` wird gar nicht erst gerendert.
- `packages/adapters/claude/src/normalize.ts:327`: `asString(block.content, 100_000)` schneidet das
  Werkzeug-Ergebnis ab. Bilder ab rund 75 KB sind danach unbrauchbar.
- Die PWA liest den Bild-Block im Ergebnis nicht, sie geht immer über die Datei-Route.

Für den Fix: Die Datei-Route nicht für fremde Pfade öffnen, ein Pfad aus einem Prompt ist kein
Zugangsschlüssel (BUG-0443). Der Agent hat die Bytes aber schon gelesen, und der Hub hat sie
bekommen. Naheliegend ist, den Bild-Block als Anhang der Session zu sichern und von dort zu zeigen.
Das löst auch den Fall, dass die Datei später überschrieben oder gelöscht wird.

Verwandt: BUG-0443 (Bild in der Antwort), BUG-0486 (absoluter Pfad in der Antwort).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
