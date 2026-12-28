---
id: BUG-0491
slug: worker-log-am-ende-ganz-gelesen
status: done
severity: S2
area: workers
instance: dev
commit: "3e56653a2"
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
| Unit | `packages/workers/test/tmux.test.ts` — „scrubFile (BUG-0320)“ | grün; ein Log mit drei Zeilen: Maske, Byte-Offsets |
| Unit | `packages/workers/test/tmux-scrub.test.ts` — „liest ein langes Log in Stücken zu höchstens 256 KiB …“ | ohne Fix rot (`expected 1 to be greater than or equal to 47`: ein Leseauftrag über 12 288 000 Bytes), mit Fix grün |
| Unit | dieselbe Datei — „maskiert Zeilen über Stückgrenzen hinweg …“ | grün; fünf Grenzen, jede mitten in einer Zeile, die Maskierung verlangt, mit Mehrbytezeichen |
| Unit | dieselbe Datei — letzte Zeile ohne `\n`, eine Spanne, ungültiges UTF-8, leere Datei | grün |

Zeit und Speicher messen die Tests nicht — eine Zeitgrenze wäre unter Last wackelig. Die Messung steht
unten; geprüft wird stattdessen die Länge jedes Leseauftrags, den `scrubFile` dem Dateihandle übergibt.

## Eingrenzung

- `packages/workers/src/tmux-io.ts`, `scrubFile`: `Buffer.alloc(end - from)`, ein `read` der ganzen
  Spanne, dann eine synchronische Schleife mit `TextDecoder.decode` und `secretGuard.mask` je Zeile.
- `packages/workers/src/tmux.ts`, `finish()` eines Workers: ruft `scrubFile(logPath)` ohne Spanne —
  das ganze Log, weil „a password may have become known only after earlier lines“. Der Tailer selbst
  liest und maskiert häppchenweise; nur dieser eine Aufruf am Ende nimmt alles.
- Der Speicher des Hubs ist zugleich der Multiplikator aus BUG-0487: Jeder gestartete Kindprozess
  kostet synchron länger, je größer der Hub ist (1 ms bei 50 MB, 64 ms bei 1,1 GB).

## Behebung — Teil 1: in Stücken lesen

`scrubFile` liest die Spanne in Stücken zu 256 KiB. Nach jedem Stück wartet die Funktion auf das nächste
Lesen, die Ereignisschleife kommt dazwischen; im Speicher steht ein Stück und der Anfang der Zeile, die
über die Stückgrenze geht. Maskiert wird eine Zeile erst, wenn sie ganz gelesen ist — die letzte ohne
`\n` am Ende der Spanne. Maskierung je Zeile, Byte-Offsets und die Bedeutung von `from` und `to` sind
unverändert.

Messung am 28.12. um 10:50 Uhr (Last 16 bis 17, Kopien desselben Live-Logs, zweite von zwei Runden,
hintereinander mit und ohne Fix; RSS am Anfang 120 MB):

| Kopie | vorher: gesamt · längste Blockade · RSS danach | nachher: gesamt · längste Blockade · RSS danach |
|---|---|---|
| 30 MB | 818 ms · 783 ms · 204 MB | 781 ms · 9 ms · 157 MB |
| 120 MB | 3544 ms · 3395 ms · 266 MB | 2950 ms · 12 ms · 161 MB |

Die Blockade ist ein Stück statt der ganzen Datei. Der Speicherzuwachs steht bei 36 bis 40 MB in
beiden Läufen — noch nicht abgeräumter Müll, nicht mehr die Länge des Logs.

**Was bleibt, deshalb `in-progress`:**

- Die Arbeit selbst wächst weiter mit dem Log: rund 25 ms je MB, 942 MB also rund 25 s — jetzt in
  Scheiben unter 15 ms plus die Zeit für die längste einzelne Zeile.
- `finish()` in `packages/workers/src/tmux.ts` wartet die Nacharbeit ab, bevor es das Ende meldet. Bei
  942 MB erfährt der Hub das Ende erst nach rund 25 s — wie zuvor, nur ohne Einfrieren.

Ob die Nacharbeit hinter die Endemeldung rücken darf, ist eine Entscheidung über die Garantie von
BUG-0320: Der Test „a worker's pane log does not keep it, the listener still receives it“ liest das
Log direkt nach dem Ende. Ob der zweite Gang über das ganze Log nötig ist, wenn der Wächter nichts
Neues gelernt hat, wäre der nächste Schritt — er braucht einen Wissensstand im Wächter
(`@ancientvoid/contracts`), also einen eigenen Entwurf.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [1885](https://github.com/securesight-ai/AncientVoid/issues/1885)
- [x] `bugfix` für Teil 1 — das Issue bleibt offen für das, was oben steht

## Teil 2 (28.12.2026)

[#1939](https://github.com/securesight-ai/AncientVoid/pull/1939): Der Wächter nennt seinen Wissensstand (ADR-0174).
Hat er seit Beginn des Workers nichts Neues gelernt, beginnt die Nacharbeit hinter der letzten maskierten Zeile. Ein
übernommener Worker und ein neu gelernter Wert lesen weiter das ganze Log; die Garantie aus BUG-0320 bleibt. Seit 28.12.2026
auf `main`, gemergt ohne Review in GitHub.
