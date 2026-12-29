---
id: P0042
title: Lokale Modelle ueber pi rufen kein Werkzeug auf: das Modell schreibt bash.bash, der Pool reicht den Namen unveraendert weiter
status: solved
area: scripts
opened: 2026-12-29
updated: 2026-12-29
models: [av-evo/muse-glimmer-1.5-30b-uncensored]
adr: []
skills: []
superseded_by:
---

# P0042: Lokale Modelle ueber pi rufen kein Werkzeug auf: das Modell schreibt bash.bash, der Pool reicht den Namen unveraendert weiter

**Suspected cause:** Das Modell, nicht die Werkzeuge. Muse Glimmer 1.5 ruft ein Werkzeug über einen
Empfänger (`to=…`), und seine Chat-Schablone zeigt als Beispiel `example_tool_name_1.example_function_name_1` —
Werkzeug mit Namensraum. Ohne Halt im Prompt folgt das Modell dem Beispiel und schreibt `to=bash.bash`.
loom-serve führt den Empfänger unverändert als Werkzeugnamen (sein Renderer: „Not modeled: namespace“),
Pool und Brücke reichen ihn durch, pi kennt nur `bash` und meldet „Tool bash.bash not found“. PR #1976
machte das sichtbar, löste den Namen aber nicht auf.

## Attempts

- V1 2026-12-29
  - **Context:** Adapter pi (pi 1.10.0, `--mode rpc`), Modell `av-evo/muse-glimmer-1.5-30b-uncensored`
    (loom-serve 0.3.0, Schablone `atem15`), Pool und Brücke wie installiert. Gelesen: Hub-Events von drei
    pi-Sessions, pi-Session-Datei, `control.loom` der Modellkarte; gemessen: roher Strom der Brücke.
  - **Change:** Nur lesen und messen. Die Anfrage von pi über einen Mitschnitt-Server abgefangen und
    ohne pi 1:1 an die Brücke geschickt (vier Samen), danach in Teilen zerlegt (Systemprompt kurz oder
    voll, Aufgabe kurz oder lang) und je Prompt mit acht Samen wiederholt.
  - **Why:** Nutzerfund: pi-Sessions am Evo-Modell melden „Tool bash.bash not found“ und stoppen; nach
    PR #1976 waren in zwei frischen Sessions weiterhin 12 von 12 `bash`-Aufrufen verdoppelt. PR #1976
    nannte „den Serve-Zustand des Pools“ als Ursache, ohne sie zu messen.
  - **Hypothesis:** Das Modell schreibt den Namen selbst mit Namensraum; Engine, Pool, Brücke und pi
    ändern ihn nirgends.
  - **Expected (before the test):** unbekannt, erste Messung — die Erwartung stand vor den Messungen
    nur im Kopf, nicht hier.
  - **Result:** Bestätigt. (1) Hub-Events: `bash.bash` 12 von 12, `read.read` 3 von 10,
    `todowrite.todowrite` 2 von 2. (2) Ohne pi, dieselbe Anfrage an die Brücke: der rohe Strom trägt
    `function.name: "bash.bash"`; die Engine gibt jeden Aufruf als ein Stück mit ganzem Namen.
    (3) Schablone: Beispiele `to=example_tool_name_1.example_function_name_1`, gültige Empfänger
    `[func_name] (e.g., <erstes Werkzeug>)`. (4) Rate je Prompt, acht Samen: deutscher Prüfsatz ohne
    Werkzeugnamen 8/8; Schritt 1 der Aufgabe 8/8; ganzer Aufgabetext 8/8 für `bash` und 0/16 für
    `read`; englischer Satz mit „Use the bash tool“ 0/8. Die einmalige Zerlegung zeigte dasselbe Bild:
    mit kurzem Systemprompt und der Aufgabe `bash.bash`, mit kurzem Systemprompt und kurzem Satz `bash`.
    Es hängt am Prompt, nicht am Samen und nicht am langen Systemprompt.
  - **Decision:** übernommen — am Modell ist nichts zu ändern; die Auflösung gehört in den Pool, der
    die Eigenarten der Engines führt (`shape`).
  - **Evidence:** Zahlen dieses Versuchs (Mitschnitt vom 29.12.2026, Wegwerf-Skripte); Hub-Events der
    Sessions `49e0c6ae` und `6cb9a4f5`.

- V2 2026-12-29
  - **Context:** `scripts/evo/server.mjs` (`relay`), `scripts/evo/server.test.mjs` (vitest); danach
    Pool auf dem Evo, Brücke auf dem Hub-Rechner, dasselbe Modell.
  - **Change:** Der Pool löst einen Werkzeugnamen auf, den die Anfrage nicht führt: Ist der letzte
    Teil hinter dem Punkt ein Werkzeug der Anfrage, steht dieser im Strom und im ganzen Körper. Ein
    Name, den die Anfrage so führt, bleibt; was auch danach unbekannt ist, bleibt auch unverändert.
    Jede Antwort mit umbenannten Aufrufen schreibt eine Journalzeile.
  - **Why:** V1 — pi verwirft den Aufruf vor der Ausführung; im Adapter, in der Erweiterung und in der
    Brücke gibt es keinen späteren Ort, der den Namen noch sieht. Der Pool kennt die Werkzeuge der
    Anfrage und liegt am nächsten an der Engine.
  - **Hypothesis:** Löst der Pool den Namen auf, bekommt pi `bash`, und dieselbe Anfrage, die ohne
    Auflösung `bash.bash` liefert, führt zum Werkzeugaufruf.
  - **Expected (before the test):** (1) Ohne Änderung ist der neue Test rot (`bash.bash` kommt beim
    Pool an), mit Änderung grün; die übrigen Tests der Datei bleiben grün. (2) Live: derselbe deutsche
    Prüfsatz mit acht Samen liefert über die Brücke 8/8 `bash` statt 8/8 `bash.bash`, das Journal
    des Pools zählt acht `evo rename`-Zeilen. (3) Ein Name ohne bekanntes Ende (`foo.bar`) kommt
    unverändert an.
  - **Result:** Bestätigt. (1) Ohne Änderung rot: Der neue Fall erhielt `bash.bash` statt `bash`
    (1 failed, 21 übersprungen); mit Änderung die Datei 22 von 22, alle fünf Evo-Dateien 46 von 46
    grün. (2) Live, nach dem Ausbringen des Pools auf den Evo (29.12.2026, 00:49 Uhr): derselbe
    Prüfsatz mit acht Samen liefert 8/8 `bash` statt 8/8 `bash.bash`; das Journal des Pools zählt
    acht Zeilen `evo rename muse-glimmer-1.5-30b-uncensored bash.bash -> bash`. Die exakte Anfrage
    der gescheiterten Session liefert jetzt `bash`, `read`, `read` (zwei Samen; vorher bei vier
    Samen `bash.bash` und `read.read`). pi selbst am Modell führt `bash` (`pwd`, `ls`) und `read`
    aus und antwortet. (3) `foo.bar` kommt im Test unverändert an; ohne Werkzeugliste in der
    Anfrage bleibt auch `bash.bash`.
  - **Decision:** übernommen (BUG-0511). Kein ADR: eine Regel am Rand des Pools, steht in
    `docs/local-llm.md`. Kein neuer Skill: der Weg zum Messen (Mitschnitt-Provider für pi, 1:1 an
    die Brücke) steht in V1. Die Brücke auf dem Hub-Rechner lief weiter auf dem Stand vom
    26.12.2026; nur der Pool wurde ausgebracht.
  - **Evidence:** `scripts/evo/server.test.mjs`, Fall „Einen Werkzeugnamen mit Namensraum …“;
    Journal des Pools auf dem Evo, 29.12.2026 ab 00:49 Uhr.
