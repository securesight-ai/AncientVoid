# 0178: Letzter Kontingentstand je Adapter liegt als Datei im Datenordner; Strom lokaler Engines nur aus dem P81-Verlauf

- **Status:** accepted
- **Date:** 2026-12-28
- **Evidence:** [P0040](../../sim/P0040-statusseite-liest-nach-hub-neustart.md)
- **Ergänzt:** ADR-0004 (Kontingent auf Konto-Ebene), ADR-0117 (Host-Metriken)
- **Epic:** EPIC-P95 (T95.1, T95.3, T95.5)

## Context

ADR-0004 hält den Kontingentstand je Adapter nur im Speicher. Nach jedem Hub-Neustart war die Tabelle leer, und die
Statusseite las daraus „noch keine Messung“, obwohl der letzte Stand Minuten alt war (PM95-4). Lokale Engines
zeigten nur „lokal, ohne Kontingent“, obwohl P81 ihren Stromverlauf misst. EPIC-P95 verlangt beides auf derselben
Statusseite, ohne zweite Messquelle und ohne erfundene Werte.

Der Test (P0040 V1/V2) zeigt: Der Lesepfad war richtig, es fehlte nur der Speicher. Der P81-Verlauf reicht für
Ø-Watt und kWh je Fenster.

## Decision

1. **Snapshot-Datei:** Jede Kontingentmeldung schreibt alle Stände nach `<dataDir>/usage-snapshots.json` (atomar,
   Modus 600). Beim Start lädt der Hub sie in `usageByAdapter`, mit dem alten `observedAt`. Die Karte zeigt sie
   damit als „alt · vor …“. Eine kaputte Datei ergibt eine Logzeile und leere Anzeige bis zur nächsten Meldung. Keine
   Tabelle, weil es je Adapter genau einen Stand gibt.
2. **Kein Contract-Umbau:** `UsageWindow` bleibt `id`/`utilization`/`resetsAt`. Der Rest wird beim Lesen als
   `1 − utilization` gerechnet. Ein Feld `source` je Fenster kommt erst mit der ersten Quelle, die nicht
   `adapter-report` ist (GLM, PAYG). Bis dahin ist jede Angabe eine Adapter-Meldung, und die Karte sagt das bereits.
3. **Anzeige:** Je laufendes Fenster ein Balken, Rest in Prozent und der Neustart absolut in Gerätezeitzone mit
   Zonenkürzel plus relativ. Gespeichert wird nur ISO-UTC (AC-P95-8). Abgelaufene Fenster zeigen keinen Balken.
4. **Strom lokaler Engines:** Einzige Quelle ist `GET /api/hostmetrics/history` (`power:components`) des Rechners,
   auf dem die Engine läuft. Der Rechner ergibt sich aus der Engine-Adresse: Loopback ist der Hub, sonst muss der
   erste Namensteil die Kennung oder den Namen eines gemessenen Rechners enthalten. Eine nackte IP ordnet nichts zu
   und bleibt „keinem gemessenen Rechner zugeordnet“, statt den Hub-Wert zu borgen (AC-P95-11). Fenster 5 h (aus
   dem 24-h-Verlauf) und 7 d. Gemittelt wird nur über gemessene Schritte. Unter 95 % Abdeckung nennt der Text die
   gemessene Zeit.
5. **Kein aktives Abfragen ohne Beleg (AC-P95-9):** Diese Entscheidung fügt keine Anbieter-Abfrage hinzu. GLM und
   DeepSeek brauchen erst Captures über eigene Vermittler-Regeln, dann eine eigene Ergänzung zu diesem ADR mit
   Intervall und Kosten der Abfrage.

## Nachtrag 2026-12-29: Anbieterkonten (T95.2, T95.4)

Captures liegen vor (`apps/hub/test/features/harness/fixtures/`), die Vermittler-Regeln stehen.

- `accountQuota` in der Hub-Config nennt je Konto `id`, `kind` (`zai`, `deepseek`), `label`, `url` und wahlweise
  `apiKeyFile`. Ohne Schlüsseldatei steht unter `url` ein Vermittler, der den Schlüssel einsetzt.
- **Intervall und Kosten (AC-P95-4/-9):** Gefragt wird nur beim Lesen der Seite, je Konto höchstens alle 5 Minuten,
  nach einem Fehler nach 1 Minute. Beide Pfade sind Kontoabfragen ohne Modellaufruf und verbrauchen keine Tokens.
- **Abweichung von Epic §3.3:** Z.ai liefert keinen Fensterbeginn, eine Host-Berechnung ist damit nicht möglich. Ein
  Neustart wird nur gezeigt, wenn er innerhalb einer Fensterlänge in der Zukunft liegt; sonst fällt das Fenster weg
  und die Karte nennt den Grund. Belegt ist genau eine Antwort; ob Z.ai falsche Zeiten liefert, ist damit weder
  bestätigt noch widerlegt.
- Nur belegte Fensterarten werden gelesen (5 h Tokens, Werkzeugaufrufe je Monat). Ein Wochenfenster kommt erst mit
  einem Capture, das es zeigt.

## Consequences

- Nach einem Neustart sieht man den letzten Stand mit seinem Alter, nie „kein Kontingent“ aus Leere.
- Die Datei kann Stände von Adaptern enthalten, die nicht mehr konfiguriert sind. Sie werden nicht angezeigt, weil
  die Karte vom Adapter ausgeht.
- Engines hinter einer IP-Adresse zeigen keinen Strom. Wer das will, trägt einen Namen statt der IP ein.
- Wieder ansehen, sobald GLM- oder PAYG-Captures vorliegen (T95.2/T95.4) oder P118 den Zustand je Modell liefert.
