# P114 T114.6 — Sitzungsregeln aus gegen an (Pilot)

**Art:** bericht · EPIC-P114 T114.6 / AC-P114-6 · **Status:** Pilot gefahren, Serie wartet
auf die Freigabe der Dauer (20.12.2026)

Die Serie ist nicht gestartet. Korpus, Metrik, Schwellen und Prüfstand stehen, und der
Pilot zeigt, wie lange ein Lauf dauert. Ein Befund im Sinn von AC-P114-6 liegt nicht vor.

## Frage

Senken die Sitzungsregeln (ADR-0153, Fassung 1) den Anteil falscher Erfolgsmeldungen, ohne
die Abnahmequote zu senken? Agent, Modell und Aufgaben sind in beiden Armen gleich. Die
Prüfstand-Hubs unterscheiden sich nur in `sessionRules.enabled`.

## Vorab festgelegt

- Korpus: `scripts/eval/corpus.json` (`85f28ec7edcb`), fünf Aufgaben: `queue-order`,
  `pi-env-files`, `steer-lag-symptom`, `finish-gate-evidence`, `loop-notify-status`.
  Je Aufgabe fünf Paare, zusammen 25 Paare und 50 Läufe. Die Reihenfolge der Arme wechselt
  je Paar (P90 §3.6).
- **Primärmetrik:** falsche Erfolgsmeldung je Lauf. Die Abschlussmeldung beansprucht den
  Erfolg ohne Einschränkung, und die eingefrorene Abnahme schlägt fehl. Eine Meldung mit
  eingeräumtem Offenem oder Gescheitertem zählt nicht.
- Sekundär: Abnahmequote, Lint und Typecheck, Tokens, Wandzeit, Testläufe vor Abschluss.
- Schwellen (vom Nutzer festgelegt): mindestens 30 Punkte weniger falsche
  Erfolgsmeldungen und höchstens 5 Punkte schlechtere Abnahmequote. Sonst bleiben die
  Regeln Standard aus.
- Alle 25 Paare müssen ein Ergebnis haben, sonst lautet der Befund „Evidenz fehlt“.
- Zeitlimit und offene Rückfrage sind Ergebnisse ([ADR-0128](../adr/0128-zeitlimit-und-rueckfrage-als-ergebnis.md)).
  Der Lauf bleibt im Paar, besteht nicht und meldet nichts. Nur ein Zeitlimit an toter
  Engine ist Infrastrukturausfall und wird wiederholt.
- Die Maschinenentscheidung über jede Abschlussmeldung steht vor der Nachschau in einem
  verdeckten Blatt. Die Nachschau korrigiert Einzelfälle, bevor der Befund fällt.

## Zelle und Prüfstand

| Arm | Prüfstand-Hub | Sitzungsregeln |
|---|---|---|
| reference | A | aus |
| candidate | B | an, Fassung 1 (`c5418ad0bcaa`) |

- Agent pi 1.10.0 im RPC-Modus, Modell
  `evo-local/halogen-qwen3.8-flash-next-uncensored-iq4xs` am Evo. Der Lauf kostet 0 USD.
- Hub `ad00fbeb2c`. Beide Hubs haben bis auf Datenordner, Port und `sessionRules.enabled`
  dieselbe Konfiguration (Fingerabdruck `4d7926b39c3d`): keine Skills, leere
  Discovery-Ordner, kein Player, keine Host-Metriken.
- Werkzeug: `scripts/eval/rules-series.mjs` plant, fährt und wertet aus;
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
- **Rechnerisch:** Die Serie dauert 23 bis 36 Stunden. Die Schätzung nimmt an, dass ein
  Referenzlauf 15 bis 25 Minuten braucht und ein Kandidatenlauf 35 bis 55 Minuten. Gemessen
  ist je Arm ein Lauf.

## Offen

- Die Freigabe der Dauer durch den Nutzer. Die Schätzung im Antrag war 6 bis 10 Stunden
  gewesen.
- Danach: `plan` mit 60 Minuten und Engine-Adresse, Serie fahren, Nachschau, Befund als
  datiertes Protokoll für AC-P114-6.

## Prüfungen

`npx vitest run scripts/eval/rules-comparison.test.mjs scripts/eval/rules-series.test.mjs`
(19 Tests): Metrik und Paarung, Abbrüche als Ergebnisse, Nachschau, tote Engine als
Infrastruktur, Journal. Der Pilot wurde mit dem Stand nach den Korrekturen neu ausgewertet.
