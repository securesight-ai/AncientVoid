# 0175: Startdauern fuer Chat-Schaetzungen werden aus konfigurierbaren Installation-Logs pro Adapter, Engine und Modell gemessen

- **Status:** accepted
- **Date:** 2026-12-28
- **Evidence:** [P0030](../../sim/P0030-chat-warteschaetzung-kennt-startzeiten-nur.md)

## Context

Die Chat-Warteschaetzung soll die Zeit bis zum ersten moeglichen Token zeigen. Dafuer braucht sie die Startdauer genau jener Engine-Modell-Kombination, auf die umgeschaltet wird. Manuelles Setzen von Zeiten funktionierte zwar in der Oberflaeche, war aber installationsfremd und wurde verworfen.

Der Test mit `llm-switch` zeigte, dass Start- und Ready-Meldung einer Installation eine messbare Differenz ergeben: sieben Kombinationen, beispielsweise `paiton/q4pide` 141 Sekunden. Ohne eine passende Quelle kann der Hub die Zeit nicht kennen.

## Decision

Startdauern werden nicht hartgesetzt. Der Hub liest sie aus konfigurierbaren Logquellen und faltet sie nach `adapter`, `engine` und `model` zu einem Median. Jede Installation legt den Pfad sowie Start- und Ready-Muster selbst fest; die Werte fuer `llm-switch` sind ein Beispiel, kein Produktstandard.

Ohne Quelle oder ohne hinreichend frische Messung bleibt die Startzeit `null` und die Oberflaeche sagt „keine Messwerte“. Optionale manuelle Modellwerte sind nur ein Fallback unterhalb der Messung, nicht deren Ersatz.

## Consequences

Die Schaetzung wird je Rechner, Engine und Modell korrekt, sobald die Installation ihre Ready-Meldung loggt. Neue Engines brauchen keine Codeaenderung, sondern nur eine Quelle mit Start- und Ready-Muster.

Aufwand: Betreiber müssen ihre Logmarken kennen; rotierende, mehrdeutige oder unvollstaendige Logs koennen zu veralteten oder fehlenden Werten fuehren. Der Hub zeigt Fehler offen statt zu raten. Diese Entscheidung ist erneut zu pruefen, wenn Engines strukturierte Startmetriken direkt melden oder eine Ready-Antwort deutlich vor der ersten Nutzbarkeit liegt.
