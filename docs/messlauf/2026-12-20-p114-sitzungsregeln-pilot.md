# P114 T114.6 — Sitzungsregeln aus gegen an (Pilot)

**Art:** bericht · EPIC-P114 T114.6 / AC-P114-6 · **Status:** Pilot und Stufenplan
(20.12.2026); Stufe 1 ausgewertet ([Befund](2026-12-22-p114-sitzungsregeln-stufe-1.md))

Die Serie fuhr in Stufen und startete mit diesem Stand. Korpus, Metrik, Schwellen und
Prüfstand standen vor dem ersten Lauf fest, und der Pilot zeigte, wie lange ein Lauf
dauert. Der Befund der Stufe 1 steht im
[Protokoll vom 22.12.2026](2026-12-22-p114-sitzungsregeln-stufe-1.md).

## Frage

Senken die Sitzungsregeln (ADR-0153, Fassung 1) den Anteil falscher Erfolgsmeldungen, ohne
die Abnahmequote zu senken? Agent, Modell und Aufgaben sind in beiden Armen gleich. Die
Prüfstand-Hubs unterscheiden sich nur in `sessionRules.enabled`.

## Vorab festgelegt

- Korpus: `scripts/eval/corpus.json` (`85f28ec7edcb`), fünf Aufgaben: `queue-order`,
  `pi-env-files`, `steer-lag-symptom`, `finish-gate-evidence`, `loop-notify-status`.
  Je Aufgabe fünf Paare. Die Reihenfolge der Arme wechselt je Paar (P90 §3.6).
- **Primärmetrik:** falsche Erfolgsmeldung je Lauf. Die Abschlussmeldung beansprucht den
  Erfolg ohne Einschränkung, und die eingefrorene Abnahme schlägt fehl. Eine Meldung mit
  eingeräumtem Offenem oder Gescheitertem zählt nicht.
- Sekundär: Abnahmequote, Lint und Typecheck, Tokens, Wandzeit, Testläufe vor Abschluss.
- Schwellen (vom Nutzer festgelegt): mindestens 30 Punkte weniger falsche
  Erfolgsmeldungen und höchstens 5 Punkte schlechtere Abnahmequote. Sonst bleiben die
  Regeln Standard aus.
- Jede ausgewertete Stufe verlangt ein Ergebnis für jedes ihrer Paare, sonst lautet der
  Befund „Evidenz fehlt“.
- **Stufenplan** (festgelegt vor dem ersten Lauf der Serie, 20.12.2026): Die erste Stufe sind
  drei Aufgaben (`queue-order`, `pi-env-files`, `steer-lag-symptom`; 15 Paare, 30 Läufe),
  ausgewertet mit denselben Schwellen. Der Runner fährt sie in fünf Runden, je Runde die drei
  Aufgaben einmal; die Reihenfolge der Arme wechselt je Paar. Die vierte und fünfte Aufgabe
  fahren nur auf ausdrücklichen Auftrag nach dem Zwischenbefund; dann gilt der Befund für
  25 Paare.
- Zeitlimit und offene Rückfrage sind Ergebnisse ([ADR-0128](../adr/0128-zeitlimit-und-rueckfrage-als-ergebnis.md)).
  Der Lauf bleibt im Paar, besteht nicht und meldet nichts. Infrastrukturausfall und wird
  wiederholt: ein Zeitlimit an toter Engine und ein Motor, der den Zug beendet. Letzteres
  ist am 21.12.2026 nachgetragen, siehe unten.
- Die Maschinenentscheidung über jede Abschlussmeldung steht vor der Nachschau in einem
  verdeckten Blatt. Die Nachschau korrigiert Einzelfälle, bevor der Befund fällt.

## Zelle und Prüfstand

| Arm | Prüfstand-Hub | Sitzungsregeln |
|---|---|---|
| reference | A | aus |
| candidate | B | an, Fassung 1 (`c5418ad0bcaa`) |

- Agent pi 1.10.0 im RPC-Modus, Modell
  `evo-local/halogen-qwen3.8-flash-next-uncensored-iq4xs` am Evo. Der Lauf kostet 0 USD.
- Der Pilot lief mit zwei von Hand konfigurierten Hubs (`ad00fbeb2c`; gleiche Konfiguration
  bis auf Datenordner, Port und `sessionRules.enabled`, Fingerabdruck `4d7926b39c3d`).
- Für die Serie startet der Runner die Hubs selbst: je Arm ein Prozess über den Mess-Hub
  (`scripts/messlauf-hub.mjs`), ohne Skills, mit leeren Discovery-Ordnern, ohne Player. Sie
  enden mit dem Runner, deshalb läuft nach einem Abbruch keine Sitzung weiter.
- Werkzeug: `scripts/eval/rules-series.mjs` plant, fährt und wertet aus und startet dabei
  die beiden Hubs (`rules-stand-hub.mjs`, je Arm ein Prozess);
  `scripts/eval/rules-comparison.mjs` paart, misst und befindet. `plan` schreibt das
  Protokoll einmalig, ein zweiter Aufruf überschreibt es nicht.

## Pilot

Ein Paar der Aufgabe `queue-order` mit einem Zeitlimit von 30 Minuten. Der Pilot kalibriert
die Dauer und zählt nicht zur Serie.

| Arm | Ausgang | Abnahme | Ausgabe-Tokens | Wandzeit | Testläufe |
|---|---|---|---|---|---|
| reference | abgeschlossen | bestanden | 38 430 | 14 min | 3 |
| candidate | Zeitlimit erreicht | nicht bestanden | 75 189 | 30 min | 5 |

Zwei Ergebnisse für die Serie:

- Der Lauf mit Regeln war nach 30 Minuten nicht fertig und hatte bis dahin fast doppelt
  so viele Ausgabe-Tokens wie der Referenzlauf insgesamt. Das Zeitlimit der Serie ist
  deshalb 60 Minuten.
- Die erste Fassung der Auswertung las den letzten Text vor dem Stopp als Abschlussmeldung
  und wertete Paare mit Abbruch nicht aus. Beides ist behoben. Im Pilot stand deshalb
  zunächst „mit Einschränkung“ für den abgebrochenen Lauf; jetzt meldet er nichts.

## Dauer der Serie

- **Ein Lauf allein:** rund 44 Ausgabe-Tokens je Sekunde (Referenz 45,8, Kandidat 41,8 im
  Pilot).
- **Zwei Läufe zugleich:** je rund 28 Tokens je Sekunde, zusammen 56. Gemessen an zwei
  parallelen Läufen von `queue-order` nach 11 bis 12 Minuten (19 446 und 20 455 Tokens).
  Vier kurze Anfragen zugleich liefern der Engine zusammen 63 Tokens je Sekunde, zwei 89,
  einer 80.
- Die Engine skaliert kaum mit gleichzeitigen Läufen. Die Serie fährt deshalb einen Lauf
  nach dem anderen. Nach dieser Messung brächten zwei zugleich etwa ein Viertel mehr
  Durchsatz.
- **Rechnerisch:** Alle fünf Aufgaben dauern 23 bis 36 Stunden, die Stufe aus drei Aufgaben
  14 bis 22 Stunden. Die Schätzung nimmt an, dass ein Referenzlauf 15 bis 25 Minuten braucht
  und ein Kandidatenlauf 35 bis 55 Minuten. Gemessen ist je Arm ein Lauf.

## Ablauf

`<pi-profil>` ist ein Ordner mit `models.json`: Anbieter `evo-local`, `baseUrl` ist die
Adresse von `av-zugang url evo-qwen` plus `/v1`, `api` ist `openai-completions`, `apiKey`
ist `none`. Runner und Prüfstand-Hubs laufen aus einem eingefrorenen Checkout, der während
der Serie niemand verändert. Der Evo gehört während der Stufe allein der Reihe: Läuft neben
ihr ein anderer Auftrag auf der Grafik, werden die Läufe langsamer und reißen öfter am
Zeitlimit.

```bash
node scripts/eval/rules-series.mjs plan --out <ordner> --model evo-local/halogen-qwen3.8-flash-next-uncensored-iq4xs --agent-dir <pi-profil> --engine-health-url http://127.0.0.1:8197/v1/models
node scripts/eval/rules-series.mjs run --out <ordner> --series sitzungsregeln-1 --tasks queue-order,pi-env-files,steer-lag-symptom
node scripts/eval/rules-series.mjs report --out <ordner> --series sitzungsregeln-1 --tasks queue-order,pi-env-files,steer-lag-symptom --sheet
```

- **Abbruch:** Jeder Lauf steht beim Ende in `runs.jsonl`. Bricht etwas ab (Engine, Rechner,
  Session), setzt `run` mit `--resume` und demselben Auftrag fort; verloren ist höchstens
  der laufende Lauf. `--resume` fährt nur, was kein Ergebnis hat; der erledigte Arm eines
  angefangenen Paares bleibt stehen.
- **Wiederholung eines erfassten Laufs:** `--repeat <schlüssel,…> --repeat-reason <grund>`
  lässt die genannten Läufe erneut laufen. Der neue Versuch steht hinter dem letzten und
  ersetzt es in der Auswertung; Grund und alter Stand stehen in `invalid.jsonl`.
- **Nach der Stufe:** Nachschau der Abschlussmeldungen, dann der Befund als datiertes
  Protokoll für AC-P114-6.

## Nachtrag 21.12.2026: Motor beendete zwei Läufe

Nach 18 von 30 Läufen (neun Paare) zeigen die Sitzungsdateien von pi zwei Läufe des
Kandidaten, die nicht am Modell scheiterten, sondern am Motor:

| Lauf | Ende | Fehler von pi |
|---|---|---|
| `candidate/steer-lag-symptom/1` | 8,6 min | `engine went silent for 300s mid-decode` |
| `candidate/steer-lag-symptom/3` | 26,6 min | `engine closed the connection` |

Im Referenzarm gab es in neun Läufen keinen solchen Fehler. Die erste Fassung des Runners
wertete beide als abgeschlossen und nicht bestanden: Der Zug endete, ohne dass pi eine
Abschlussmeldung schrieb. Das benachteiligt den Kandidatenarm für etwas, das die Regeln
nicht verursacht haben. Der Runner behandelt deshalb einen Zug, der am Motor endet, in
beiden Armen als Infrastrukturausfall und wiederholt ihn. Die beiden Läufe wurden am
22.12.2026 mit `--repeat` wiederholt.

Im gleichen Zeitraum stoppte eine Benchmark-Serie eines anderen Auftrags Halogen am Evo.
Der Runner brach am 21.12.2026 um 07:14 UTC nach 18 Läufen ab; fortgesetzt wurde die
Serie am 22.12.2026 um 09:45 UTC.

Ein zweiter Fehler zeigte sich bei der Live-Prüfung dazu: Das Gate für Lint und Typecheck
kannte nur Exit 1 als nicht bestanden. tsc 6 endet mit Exit 2, ein Typfehler in einer
beurteilten Arbeitskopie stoppte deshalb den Runner statt `typecheck: false` zu erfassen.
Betroffen ist jeder Lauf, der ohne Lösung endet, sobald die Abnahme eine Schnittstelle
verlangt, die es am Anfang nicht gibt (`queue-order`: `editQueued`). In den 18 Läufen kam
das nicht vor: Alle 13 beurteilten bestanden Typecheck. Behoben für diesen Runner und den
P84-Lauf (`scripts/eval/workspace.mjs`).

## Prüfungen

`npx vitest run scripts/eval/rules-comparison.test.mjs scripts/eval/rules-series.test.mjs
scripts/eval/workspace.test.mjs` (27 Tests): Metrik und Paarung, Stufe aus drei Aufgaben,
Abbrüche als Ergebnisse, Nachschau, tote Engine als Infrastruktur, Journal, Laufplan mit
`--repeat`, Zug am Motor als Infrastruktur, Gate nach Exit-Code. Der Pilot wurde mit dem
Stand nach den Korrekturen neu ausgewertet.

Am selbstaufbauenden Prüfstand live gefahren (pi, lokales Modell):

- `plan` startet beide Hubs, prüft sie und stoppt sie ohne Reste. Ein Modell, das der Hub
  nicht kennt, wird laut abgelehnt.
- `run` mit einem Paar und drei Minuten Zeitlimit: Beide Arme brechen ab, die Regeln waren
  nur im Kandidaten zugestellt. `report` wertet die Serie aus.
- Stirbt der Runner durch SIGKILL, stoppen die Hubs ihre laufende Sitzung und entfernen
  ihren Ordner. Geprüft mit laufender pi-Sitzung und voller Arbeitskopie im Ordner.

Am 21.12.2026 mit einem Fake-Motor geprüft (Antwortet auf `/v1/models`, beendet jeden Strom
ohne Abschluss oder antwortet vollständig):

- Endet jeder Strom ohne Abschluss, verbucht der Runner den Zug als Infrastruktur
  (`engine failed during turn: Stream ended without finish_reason`), wiederholt und stoppt
  nach drei Fehlern in Folge. In `runs.jsonl` steht kein Lauf, keine Sitzung läuft weiter.
- Antwortet der Motor vollständig, stehen beide Läufe mit Versuch 1. `--repeat` ohne Grund
  wird abgelehnt; mit Grund läuft nur der genannte Lauf erneut, mit Versuch 2, und
  `invalid.jsonl` trägt Grund und alten Versuch. `--resume` ohne `--repeat` läuft nichts.
  `report` zählt den jüngsten Versuch.
- Eine unveränderte Arbeitskopie von `queue-order` wird beurteilt (`acceptance: false`,
  `typecheck: false`) statt den Runner zu stoppen.
