---
id: BUG-0491
slug: worker-log-am-ende-ganz-gelesen
status: open
severity: S2
area: workers
instance: dev
commit: "1407b4173"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1885"
epic: ""
created: 2026-12-28
reporter: "Nebenbefund aus BUG-0487, Messung am 28.12.2026"
---

# BUG-0491 — Am Ende eines tmux-Workers liest der Hub das ganze Log in den Speicher und rechnet darin ohne Unterbrechung

## Gesehen

Endet ein tmux-Worker, liest der Hub sein ganzes Log auf einmal in den Speicher und geht jede Zeile
durch. Kosten proportional zur Länge des Logs, gemessen an Kopien der letzten 30 MB und 120 MB
eines echten Worker-Logs (die größte Generation einer Session vom 27.12. war 942 MB groß):

```text
  30 MB:    794 ms
 120 MB:   3199 ms      (26,6 ms je MB → 942 MB ≈ 25 s)
```

Die Schleife über die Zeilen läuft ohne einzige Unterbrechung (nur `open`, `read` und `write`
sind asynchron), und der Puffer ist so groß wie die Datei. Am Live-Hub wurde das Ende eines großen
Workers nicht direkt beobachtet; dessen Speicher stand am 27.12. wiederholt bei 1,5 bis 3 GB — dazu
passt ein Puffer von einem Gigabyte, das ist aber nicht gemessen.

## Erwartet

Das Ende eines Workers kostet wenig, unabhängig davon, wie lang sein Log ist. Die Hauptschleife des
Hubs bleibt dabei bedienbar, und der Speicher wächst nicht um die Größe des Logs.

## Repro

Voraussetzung: Node 26, ein Worker-Log mit einigen zehn Megabyte (z. B. die letzte Generation einer
langgelaufenen Session unter `<dataDir>/workers/`).

1. Kopie der letzten 30 MB und der letzten 120 MB anlegen.
2. `scrubFile` aus `packages/workers/src/tmux-io.ts` auf jeder Kopie aufrufen und die Zeit messen.

**Ergebnis nach Schritt 2:** wie oben. **Häufigkeit:** immer, bei jedem Ende eines Workers.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | dev (Wegwerf-Skript gegen Kopien eines Live-Logs) |
| Commit | `1407b4173` (`main`) |
| Node-Version | 26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Skript |

## Logs

```text
   30 MB:    794 ms (26,5 ms je MB → 936 MB ≈ 24,8 s) · RSS danach  175 MB
  120 MB:   3199 ms (26,7 ms je MB → 936 MB ≈ 24,9 s) · RSS danach  267 MB
```

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Unit | `packages/workers/test/tmux.test.ts` — „scrubFile (BUG-0320)“ | grün; prüft nur ein Log mit drei Zeilen: Maske, Byte-Offsets, keine Zeit, kein großer Inhalt |

Lücke: Kein Fall mit Inhalt über mehrere Lesestücke und keiner, der die Zeit oder den Speicher misst.

## Eingrenzung

- `packages/workers/src/tmux-io.ts`, `scrubFile`: `Buffer.alloc(end - from)`, ein `read` der ganzen
  Spanne, dann eine synchronische Schleife mit `TextDecoder.decode` und `secretGuard.mask` je Zeile.
- `packages/workers/src/tmux.ts`, `finish()` eines Workers: ruft `scrubFile(logPath)` ohne Spanne —
  das ganze Log, weil „a password may have become known only after earlier lines“. Der Tailer selbst
  liest und maskiert häppchenweise; nur dieser eine Aufruf am Ende nimmt alles.
- Der Speicher des Hubs ist zugleich der Multiplikator aus BUG-0487: Jeder gestartete Kindprozess
  kostet synchron länger, je größer der Hub ist (1 ms bei 50 MB, 64 ms bei 1,1 GB).

## Fix-Richtung (nicht umgesetzt)

Häppchenweise lesen (z. B. 1 MiB je Schritt, den Rest einer angefangenen Zeile mitnehmen), zwischen
den Schritten der Ereignisschleife Platz lassen und nur das Häppchen im Speicher halten — gleiche
Maskierung je Zeile, gleiche Byte-Offsets. Ob die zweite Prüfung des ganzen Logs nötig bleibt oder
Zeilen ohne Erkennungsmerkmal ausbleiben, ist Teil der Arbeit.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [1885](https://github.com/securesight-ai/AncientVoid/issues/1885)
- [ ] `bugfix` oder offen lassen
