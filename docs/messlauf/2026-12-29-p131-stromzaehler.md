# EPIC-P131 T131.5 — Stromzähler: Kosten je Stück und Durchsatz mit und ohne Zähler (AC-P131-7)

## Was gemessen wurde

AC-P131-7 (← PM131-2, K2): „Wenn der Zähler aktiv ist, dann muss die Antwort dasselbe Strombild
liefern — gleiche Stücke in gleicher Reihenfolge, Zeit bis zum ersten Stück und Durchsatz innerhalb
von 5 %.“ Der Stromzähler (`scripts/evo/stromzaehler.mjs`) sitzt im Pool auf den bereits
zeilenweise zerlegten Stücken jeder Antwort und parst jede `data:`-Zeile, um Inhalt, `usage` und
Schluss zu sehen. Gemessen wird, was er kostet — nicht am echten Evo, sondern am Pool unter Vitest
gegen den Stellvertreter für `loom-serve`.

## Prüfstand

| | |
|---|---|
| Maschine | Hub-Rechner (Entwicklungsschreibtisch, andere Sessions und ein Sampler liefen parallel — Load nicht geregelt; **Funktionsprobe, keine Abnahme**) |
| Node | v26.15.1, vitest (forks), Pool `scripts/evo/server.mjs` als eigener Prozess über Unix-Socket |
| Stand | Zweig `feat/p131-pool` auf `168deb3e4` (T131.4), Commit „Stromzähler, Metrik-Leser, Tafel (T131.5)“ |
| Modell | keines — Stellvertreter für `loom-serve`, 3 000 Stücke je Strom à etwa 90 Bytes SSE (`data: {"choices":[{"index":0,"delta":{"content":"Stück N"},…}]}`) |
| Messwerkzeug | `npx vitest run scripts/evo/server.test.mjs -t "Durchsatz mit und ohne Zähler" --reporter=verbose` (Integration) · `npx vitest run scripts/evo/bausteine.test.mjs -t "kostet" --reporter=verbose` (Baustein) |
| Schalter | `EVO_METRIK_MS=200`, `EVO_METRIK_LEERLAUF_MS=400` (Metrik-Leser im Testtakt); `EVO_OHNE_ZAEHLER=1` für die Läufe ohne Zähler |
| Wiederholungen | je Pool ein Aufwärmlauf (300 Stücke), dann **vier** Messläufe (zwei Pools je Seite); Median |

## Rohzahlen

**Integration, 3 000 Stücke über den Pool (Millisekunden, vier Läufe je Seite):**

| | Zeit bis zum ersten Stück (Median) | Gesamtzeit, je Lauf | Gesamtzeit (Median) |
|---|---|---|---|
| mit Zähler | 31 | 42 · 37 · 32 · 32 | 37 |
| ohne Zähler (`EVO_OHNE_ZAEHLER=1`) | 27 | 32 · 32 · 32 · 33 | 32 |

Streuung: mit Zähler 32–42 ms (Ausreißer 42 ms ist der erste Lauf des ersten Pools), ohne 32–33 ms.
Unterschied der Mediane: **5 ms auf 3 000 Stücke**, Stücke in beiden Fällen 3 000 von 3 000 in
gleicher Reihenfolge (der Test zählt sie).

**Baustein, 20 000 Stücke direkt in `stromzaehler().text()`:** 0,77 µs je Stück (15 ms), Grenze im
Test 10 µs je Stück.

## Erster Versuch war irreführend

Ohne Aufwärmlauf und mit fester Reihenfolge („mit“ zuerst) maß der Test **erstes Stück 159 ms,
gesamt 214 ms** gegen 75/109 ms ohne — scheinbar das Doppelte. Ursache: der zuerst gestartete Pool
ist kalt (erster Strom durch einen frischen Prozess), nicht der Zähler. Nach Aufwärmlauf und
Vertauschen der Reihenfolge (je zwei Pools je Seite) bleibt der Unterschied bei 5 ms. Die Messregel
aus dem Skill `messlauf` (Wiederholungen, Streuung neben jedem Mittelwert) hat den Fehler gezeigt;
`sim/P0025` nennt das Muster (feste Fristen an einem belasteten Rechner).

## Was das nicht sagt

- Nichts über das echte `loom-serve`: Seine Stücke kommen bei 50–90 tok/s alle 10–20 ms; 0,77 µs
  je Stück sind darunter 0,01 %. Gemessen ist der Pool gegen einen Stellvertreter, der ohne Pause
  schreibt — der ungünstigste Fall für den Zähler.
- Die Schranke des Tests ist „5 % **oder** 50 ms“: Bei 32 ms Gesamtzeit greift der absolute Rand,
  nicht die 5 %. Der gemessene Unterschied (5 ms ≈ 15 % von 32 ms) liegt über 5 % und unter 50 ms —
  bei einem 3000-Stücke-Strom in 32 ms, den es am Evo nicht gibt. Für die Frage von AC-P131-7 (bremst
  der Zähler die Antwort?) zählt der je Stück gemessene Anteil.
- Die Last war nicht geregelt; die Zahlen sind eine Funktionsprobe am Schreibtisch, keine Abnahme
  nach K2 am ruhigen Evo.
- `n/a`: Echtzeit-Rate am echten Evo (Parallellauf zweier Modelle) — im ersten Fenster nicht
  beobachtet (`sim/P0059` V2).
