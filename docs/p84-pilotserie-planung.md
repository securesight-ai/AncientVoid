# P84-Pilotserie: Planung vor dem ersten Lauf

**Art:** erklaerung

Festgeschrieben **vor** der Serie (Stand 2026-11-26). Nachträglich wird nichts
umdefiniert; Abweichungen stehen im Report unter „Abweichungen“. Die Pilotserie
ist Stufe 1 des Plans im Benchmark-Repo (`evaluation/plan-v3-zur-pruefung.md`):
Sie liefert echte Token- und Kostenwerte, bevor Deckel und Matrix hochgerechnet
werden. Durchführung und Ablage: [Serien-Vorlage](p84-serien-vorlage.md).

## Fragestellung

1. Sind die Zellen (Harness × Modell) mit der Messkette vollständig und gültig
   messbar (Token je Richtung, Cache getrennt, Kosten, Energie, Abnahme)?
2. Wie streuen Wandzeit, Token und Kosten je Zelle bei n = 2 auf vier Aufgaben?
   Die Werte kalibrieren Kostenrahmen und Provider-Deckel der Kernserie.
3. Zeigt die Negativkontrolle Lebenszeichen und bleibt ohne Änderung grün?

Die Pilotserie beantwortet **keine** Rangfrage zwischen Zellen (R9.8: ohne
Vollkorpus, n ≥ 3 und Streuung keine Rangfolge).

## Messgrößen und Messlatten

| Größe | Einheit | Quelle | Messlatte |
|---|---|---|---|
| Fehlerquote (Abnahme/Lint/Typecheck rot) | Anteil 0–1 | Abnahme im Prüfverzeichnis | PRD §9 K1 (Aufgabe gelöst), AC-P84-2 |
| Wandzeit | ms | Runner-Stoppuhr | K1 (Dauer je Aufgabe) |
| Eingabe-, Cache-, Ausgabe-Token | Token | `usage`-Events, ADR-0126 | K5 (Payload ≤ 4 KB), ADR-0003/0006 |
| Kosten Cloud / Cache / Energie | USD | Preis-Snapshot, P81-Watt | AC-P84-3 (Preisdatum im Datensatz) |
| Energie | kWh | P81-Minutenwerte × Zeit | AC-P84-3 |
| Tool-Fehler, Turns | Anzahl | `turn_metrics` | AC-P84-2 |
| Wiederherstellung der Ergebnisse | ja/nein | Journal (`evaluation.completed`) | K7 |

Die Metrikliste steht einmal in `EVAL_METRICS`
(`packages/contracts/src/runs/evaluation-summary.ts`); PWA und Report lesen sie
von dort.

## Versuchsaufbau

- Isolierter Benchmark-Hub (eigenes Datadir, Loopback, `hostId omarchy-bench`),
  Harnesses mit eigenem Profil ohne globale Skills/Regeln.
- Korpus: vier Aufgaben aus dem eingefrorenen Korpus (`scripts/eval/corpus.json`,
  Hash im Datensatz) plus die Negativkontrolle `notizen-route-negativ`.
- n = 2 je Zelle, `timeoutMs` und Deckel je Provider im Protokoll
  (`providerBudgetUsd`); Anthropic-Pilot-Rahmen ≈ 9 USD, OpenAI ≈ 3 USD
  (Annahme, die die Pilotserie ersetzt).
- Preise: Listenpreise mit Datum und Quelle je Zelle; Strom 0,33 EUR/kWh,
  Kurs mit Datum im Snapshot. Abo-Provider (z.ai, Cursor) als
  Listenäquivalent, nicht als Barausgabe.
- Last auf den Messhosts pausiert; Hardware, Engine-Parameter und
  Quantisierung stehen im Protokollfeld `setup` und im Zell-Fingerprint.

## Gültigkeit und Abbruch

Ungültig (`messung_gueltig: false`, Grund im Report) wird die Serie bei:

- gemischtem Korpus- oder Protokoll-Hash innerhalb der Serie (Report und App
  verweigern bzw. markieren das);
- fehlender Pflichtangabe (Prüfstand, Modell/Version, Datum, Werkzeug);
- Negativkontrolle ohne Token-Lebenszeichen oder mit Dateiänderung.

Ausfälle der Infrastruktur zählen nie als Aufgabenfehler (`invalid.jsonl`,
höchstens `maxInfraRetries` Wiederholungen). Der Runner bricht laut ab bei drei
Ausfällen in Folge oder erreichtem Provider-Deckel. Erfasste Läufe bleiben
lesbar; die Serie bleibt dann `--partial` (Fortsetzen mit `--resume`, siehe
[Anleitung](evaluation-messlauf.md)). Ein Timeout bei lebender Engine ist seit
[ADR-0128](adr/0128-zeitlimit-und-rueckfrage-als-ergebnis.md) ein Ergebnis des
Laufs, kein Abbruch der Serie.

## Auswertung

Je Arm und Aufgabe: Median, Mittel, Min–Max, n. Ein Mittelwert steht nie
ohne Streuung. Nicht gelesene Werte stehen als `n/a`, nie als 0.
Der Report „Was das nicht sagt“ benennt die Grenzen (n = 2, vier Aufgaben,
Listenäquivalent bei Abos).

## Abweichungen vor dem gültigen Lauf (2026-11-26)

- `pilot-1` abgebrochen, ohne Ergebnis: Der Verdrahtungs-Durchstich nutzte kein
  Werkzeug und übersah, dass die maki-Zelle an der Erlaubnis-Rückfrage hängt.
- `pilot-2` läuft ohne die maki-Zelle (11 Zellen, 110 Läufe), nach grünem
  Werkzeug-Durchstich je Zelle. Die Erlaubnisprüfung wird nicht abgeschaltet.

- `pilot-2` abgebrochen nach zwei Ergebnissen: Die Arbeitskopien lagen ohne
  eigenes Git im Benchmark-Repo, der Hub wies den zweiten parallelen Lauf ab.
  Jede Arbeitskopie ist jetzt ein eigenes Git-Repo mit Startstand.
- `pilot-3`: `timeoutMs` 30 statt 15 Minuten (lokale Läufe brauchten 12 Minuten
  und mehr).
- Bekannte Unschärfe (bis `pilot-6`): Der Claude-Adapter meldete Cache-Schreiben
  und -Lesen in einer Zahl; beides wurde zum Cache-Lesepreis gerechnet.
  Anthropic-Kosten (und z.ai über Claude) sind in den Pilotberichten damit eine
  **untere** Schranke, auch für den Deckel. Für neue Läufe ist das seit
  [ADR-0127](adr/0127-cache-token-getrennt-bepreisen.md) behoben.

- `pilot-3` abgebrochen (ungültig): Der Abnahmetest zu `session-median`
  verlangt Feldnamen, die der Aufgabentext nicht nennt.
- `pilot-4` läuft mit den Aufgaben `millions-format`, `notification-retention`,
  `halogen-endpoints`, `halogen-throughput` und der Negativkontrolle. Sie nutzen
  nach Sichtung nur Schnittstellen, die am Startstand schon existieren.

## Befund: sieben Aufgaben sind durch Konstruktion unlösbar

Ihr versteckter Test prüft Namen, die weder am Startstand existieren noch im
Aufgabentext stehen. Ein Fehlschlag misst dort Namensraten, nicht Qualität.

| Aufgabe | Ungenannte Schnittstelle |
|---|---|
| `session-median` | Felder `sessionTurns`, `sessionMedianMs` |
| `host-power` | Metrik `sysfs:package_power_watts` |
| `local-image` | Funktion `sessionRefFor` |
| `inference-share` | Funktion `anteilNormalisieren` |
| `continue-link` | Funktion `continueSessionLink` |
| `queue-steering` | Funktion `sendNowPossible` |
| `halogen-rates` | Metriken `derived:decode_active`, `derived:requests_per_min` |

Seit 2026-11-27 nennen diese Aufgabentexte den Schnittstellenvertrag (neuer
Korpus-Hash), und `scripts/eval/corpus.test.mjs` prüft das für jede Aufgabe.
`pilot-6` lief noch auf dem alten Korpus ohne diese sieben Aufgaben;
Läufe beider Korpus-Stände werden nicht zusammengerechnet.

## Ergebnis

`pilot-6` endete am 2026-11-27 mit 105 von 110 Läufen und ist als unvollständig
markiert. Rohwerte, Abweichungen und Laufdiagnose stehen im
[Pilotbericht](2026-11-27_p84-pilotserie.md); sein Zahlenteil stammt unverändert
aus `pilot-report`.
