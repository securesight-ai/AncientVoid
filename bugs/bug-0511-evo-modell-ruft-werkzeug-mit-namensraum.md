---
id: BUG-0511
slug: evo-modell-ruft-werkzeug-mit-namensraum
status: done
severity: S2
area: server,scripts
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1989"
epic: ""
created: 2026-12-29
reporter: "Nutzerfund vom 29.12.2026 („Irgendwie können meine lokalen Modelle auf dem Evo über pi keine Tools mehr nutzen“), Hub-Events, pi-Session-Datei, roher Strom der Brücke"
---

# BUG-0511 — pi am Evo-Modell: jedes Werkzeug heißt `bash.bash`

## Gesehen

pi-Sessions am Modell `av-evo/muse-glimmer-1.5-30b-uncensored` melden bei `bash` immer
„Tool bash.bash not found“, bei `read` und `todowrite` manchmal „read.read“ und
„todowrite.todowrite“. Die Session führt kein Werkzeug aus und stoppt.

## Erwartet

Das Modell ruft `bash` auf, pi führt den Befehl aus.

## Repro

Voraussetzung: Pool auf dem Evo, Brücke auf dem Hub-Rechner (`bash scripts/evo/install.sh`),
Muse Glimmer lädt bei der ersten Anfrage. Ohne Hub und ohne pi, direkt an der Brücke:

1. `POST http://127.0.0.1:18340/v1/chat/completions` mit diesem Körper:

   ```json
   {"model":"muse-glimmer-1.5-30b-uncensored","stream":true,"seed":1,
    "messages":[{"role":"system","content":"You are a coding assistant."},
                {"role":"user","content":"Prüfe zuerst, dass die Werkzeuge funktionieren (z. B. `pwd`, `ls epics/ | wc -l`)."}],
    "tools":[{"type":"function","function":{"name":"bash","description":"Execute a bash command.","parameters":{"type":"object","properties":{"command":{"type":"string"}}}}},
             {"type":"function","function":{"name":"read","description":"Read a file.","parameters":{"type":"object","properties":{"path":{"type":"string"}}}}}]}
   ```

2. Achtmal wiederholen, `seed` 1 bis 8.

**Ergebnis nach Schritt 2:** 8 von 8 Antworten tragen
`"function":{"name":"bash.bash",…}`; pi meldet dazu „Tool bash.bash not found“. Heißt die
Nutzerzeile „Print the current directory. Use the bash tool.“, sind es 0 von 8.

**Häufigkeit:** immer bei Texten, die den Werkzeugnamen nicht nennen; im Hub 12 von 12
`bash`-Aufrufen in zwei frischen Sessions (29.12.2026, 00:18 und 00:28 Uhr).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Hub-Rechner mit Brücke, Pool auf dem Evo) |
| Commit | `3c43381f3` beim Auffinden; Pool installiert am 27.12.2026 |
| Node-Version | 26.15.1 (Hub-Rechner), 26.12.0 (Evo) |
| Adapter | pi 1.10.0 (`--mode rpc`) |
| Repro-Weg | Hub-Events (`/api/sessions/<id>/events`), Brücke mit `curl` |

## Logs

Hub-Events der Session `6cb9a4f5` (29.12.2026, 00:18 Uhr), drei Aufrufe, drei gleiche Fehler:

```text
tool_use     seq 10  bash.bash({"command":"pwd; ls epics/ | wc -l; ls epics/ | head -20; …"})
tool_result  seq 14  isError: true  "Tool bash.bash not found"
system       seq 15  pi: Werkzeug „bash.bash“ gibt es nicht — das Modell verdoppelt den Namen; es heißt „bash“
```

Dieselbe pi-Anfrage ohne pi, 1:1 an die Brücke geschickt — so sieht der Strom der Engine aus:

```text
data: {"id":"loom-9","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"tool_calls":[
{"index":0,"id":"call_9_0","type":"function","function":{"name":"bash.bash","arguments":"{\"command\":\"pwd; ls epics/ | wc -l; …\"}"}}]},"finish_reason":null}]}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run scripts/evo/server.test.mjs` | Fall „Einen Werkzeugnamen mit Namensraum …“ fehlte |

Ohne Fix ist der Fall rot (`bash.bash` statt `bash`), mit Fix 22 von 22 grün.

## Eingrenzung

Ursache im Modell, nicht in den Werkzeugen: Muse Glimmer 1.5 ruft ein Werkzeug über einen
Empfänger (`to=…`), und seine Chat-Schablone zeigt als Beispiel
`to=example_tool_name_1.example_function_name_1` — Werkzeug mit Namensraum. Die Engine führt
den Empfänger unverändert als Werkzeugnamen (ihr Renderer vermerkt „Not modeled: namespace“).
Pool, Brücke und pi änderten ihn nirgends; pi kennt nur `bash`. PR #1976 machte den Fehler
lesbar, löste den Namen aber nicht auf.

Behoben im Pool: `scripts/evo/server.mjs` (`relay`) und `scripts/evo/toolname.mjs`. Der Pool
löst einen Namen an der Werkzeugliste der Anfrage auf, wenn der letzte Teil hinter dem Punkt
dort steht und der ganze Name nicht. Was auch danach unbekannt bleibt, kommt unverändert
an. Jede Antwort mit umbenannten Aufrufen steht als `evo rename` im Journal.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`: Nachweis `sim/P0042`
