# ADR-0177 — Fähigkeiten beim Start, Adapterlaufzeit bei Benutzung

**Status:** vorgeschlagen, 28.12.2026 · [P129](../../epics/EPIC-P129-sessionstart-companions-harnesses.md)

## Ausgangslage

Der Hub braucht vor einem Sessionstart synchron Fähigkeiten für die Anzeige und die Prüfung von
Rechten. Bisher las schon das Auflisten der Flotte etwa bei OpenCode die referenzierten Dateien.

## Entscheidung

Flottenpakete liefern unter dem zusätzlichen Export `./descriptor` ihre Schema-Prüfung, Identität,
Version, Fähigkeiten und die Verfügbarkeit von Modellkatalog und Recovery. Die Laufzeit benutzt
dieselben Regeln. Die Registry kennt die Pakete mit diesem Einstieg explizit. ACP trennt die Laufzeit
bereits im Einstieg, weil viele Presets denselben Treiber nutzen. Für Fremdmodule und lokale
Dateien bleibt die Validierung der Fabrik beim Start erhalten.

`deferAdapter` im Adaptervertrag liefert weiterhin einen Adapter mit synchronem `capabilities()`.
Erst die erste asynchrone Operation lädt die Implementierung. Parallele Aufrufe teilen die laufende
Initialisierung. Schlägt sie fehl, sehen alle Aufrufer den Fehler und ein neuer Versuch ist möglich.
Es entsteht kein dauerhafter negativer Cache. Die Laufzeit bleibt pro Registrierung erhalten, damit
parallele Sessions, Wiederaufnahme und bestehende Handles denselben Zustand sehen.

## Folgen und Prüfung

Fehler beim Öffnen einer Zugangsdatei werden bei der Verwendung sichtbar. Prozesse bleiben in der
Verantwortung von Start, Recovery und Stop des jeweiligen Adapters. Das ESM-Modul bleibt nach
Erstbenutzung im Node-Cache. K5 und K7, die Adaptergrenze und das Worker-Protokoll bleiben erhalten.
`registry.test.ts` vergleicht den Laufzeitvertrag mit der Anzeige und prüft 50 Einträge mit einer
anfangs fehlenden Datei. `deferred.test.ts` prüft Konkurrenz und erneuten Versuch.
