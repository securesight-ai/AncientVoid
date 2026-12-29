# Token-Tempo der Inferenz

**Art:** how-to

Öffne **Statistik → Inferenz** oder `#/statistik/inferenz`. Alte Links auf
`#/inferenz` leiten dorthin weiter. Die Seite zeigt pro Quelle Decode,
Vorbehandlung (Prefill), Zeit bis zum ersten Token und KV-Wiederverwendung,
soweit die Engine diese Werte liefert. Die Quellenwahl und das Zeitfenster
bestimmen die angezeigten Verteilungen.

## Engine einrichten

Unter `inference.engines` in `hub.config.json` den vollständigen Metrik-Endpunkt
eintragen. Danach den Hub neu starten.

```json
{
  "inference": {
    "engines": [
      {
        "id": "strata-local",
        "kind": "strata",
        "label": "Strata lokal",
        "url": "http://127.0.0.1:8080/metrics",
        "apiKeyFile": "~/.local/share/ancientvoid/strata.key"
      }
    ]
  }
}
```

Für einen Endpunkt ohne Bearer-Authentifizierung `apiKeyFile` weglassen.
Bei mehreren Engines eine stabile, eindeutige `id` je Quelle setzen, damit
die gespeicherte Historie nach Umsortieren der Konfiguration zugeordnet bleibt.
`intervalSec` ist standardmäßig 2, `windowHours` 72 und `minReadPrefill` 4000.
Die Schwelle filtert kleine Prefill-Proben nach frisch gelesenen Token.

| Engine | Werte und Grenzen |
|---|---|
| Strata (`strata`) | JSON von `/metrics`, mit Einzel-Requests und Perzentilen. TTFT erscheint, wenn Strata sie meldet. |
| Halogen (`halogen`) | Prometheus-Zähler und optionale JSON-Daten von `/health` und `/cache`. Raten entstehen aus Zählerdifferenzen, Einzel-Request-Verteilungen fehlen. |
| llama.cpp (`llamacpp`) | Prometheus-Zähler von `/metrics` bei aktiviertem `--metrics`. Raten entstehen aus Zählerdifferenzen, Einzel-Request-Verteilungen fehlen. |
| Pool (`pool`) | Die Modelle des Evo: ein Eintrag genügt (die Brücke auf Loopback), die Seite zeigt **je Katalogmodell eine Quelle** mit Zustand (verfügbar, lädt, aktiv, wartet, gesperrt). Echtzeit-Tempo aus den Zählern der Engine (`loom_serve_*`), Zeit bis zum ersten Stück und die letzten Antworten aus dem Stromweg des Pools; eine Engine ohne Zähler zeigt „Stücke/s“ nur im Hinweis. Voraussetzung: Pool und Brücke in der Fassung von EPIC-P131 am Evo bzw. am Hub-Rechner (`bash scripts/evo/install.sh`). |

Die Art (`kind`) ist ein offener Name ([ADR-0184](adr/0184-inferenz-adapter-registry-offene-art-sonde-stromweg.md)):
Welche Werte eine Art liefert, entscheidet allein ihr Adapter in
`apps/hub/src/features/inference/application/adapters.ts`. Eine unbekannte Art — etwa ein
Tippfehler wie `halgon` — lässt den Hub beim Start abbrechen und nennt die bekannten Arten;
sie wird nie zu einer stillen Quelle ohne Werte. Die Modelle des Evo als eigene Quellen (EPIC-P131):

```json
{ "inference": { "engines": [ { "id": "evo", "kind": "pool", "url": "http://127.0.0.1:18340", "label": "Evo" } ] } }
```

Die Adresse ist die Brücke auf dem Hub-Rechner (`scripts/evo/bridge.mjs`, nur Loopback); ihre
Kennung ist öffentlich und steht im Adapter. Die Quellen-IDs heißen `evo:<Katalog-ID>`, zum Beispiel
`evo:gemma-4-12b` — sie bleiben stabil, solange der Katalog auf dem Evo das Modell führt, und tragen
die Request-Historie (K7). Fällt die Brücke aus, tragen alle `evo:*`-Quellen denselben Satz; andere
Quellen bleiben unberührt.

### Eine neue Engine anbinden

1. **Sondieren:** `hubctl inferenz sonde --url <basis> [--schluessel-datei <pfad>]` — zeigt, was der
   Endpunkt kann (`/metrics`, `/health`, `/cache`, `/v1/models`, die Frage nach `usage` im Strom) und
   bei jeder fehlenden Fähigkeit die Frage und den Grund. Nur Lesen; Exit 0 erreichbar, 3 nichts
   beantwortet.
2. **Rohdaten aufzeichnen:** eine Antwort je Endpunkt, anonymisiert, Secret-Scan, als Fixture neben
   den Tests (`scripts/evo/fixtures/` ist das Vorbild).
3. **Adapter schreiben:** `EngineAdapter` aus `application/adapter-types.ts` implementieren — `lese`
   (und `aufloesen`, wenn ein Endpunkt viele Modelle trägt), die Auswertung als reine Funktion in
   `domain/` (Vorbild `domain/loom.ts`); bei der Registry in `application/adapters.ts` eintragen.
   Fehlende Werte bleiben `null`, nie 0 (ADR-0023).
4. **Fixture-Test** an den Rohdaten, ein Test-Adapter unter der neuen Art über die Registry
   (`grenze.test.ts` hält die Grenze: kein Vergleich auf der Art außerhalb der Adapter).
5. **Eintragen** in `inference.engines` — Vertrag, Tracker und Seite bleiben unverändert; die Seite
   rendert aus `features`. Ist die Seite doch angepasst: eine Spec in `e2e/specs/`.
6. **Hier in die Tabelle** und in das Funktionsinventar.

Für eine Rate aus Zählern braucht der Tracker mindestens zwei erfolgreiche
Abrufe und ausreichend Arbeit im Messfenster. Bei einer nicht erreichbaren
Quelle zeigt der Reiter den Fehler. Bei leerer Liste `inference.engines`
prüfen, bei HTTP 401 zusätzlich den Pfad und die Leserechte der Schlüsseldatei.
Die Einstellungen für P59-Servermetriken und die manuelle Modellanbindung
speisen diese Liste nicht.

Die Request-Historie liegt als `inference-requests.jsonl` im Hub-Datenverzeichnis.
Beim Start lädt der Tracker das aktive Fenster. Die Alters- und Mengengrenzen
gelten für den Arbeitsspeicher. Die JSONL-Datei wird fortgeschrieben und derzeit
nicht automatisch rotiert.

[Architekturentscheidung ADR-0125](adr/0125-inferenz-token-tempo.md) ·
[Konfigurationsreferenz](referenz-config.md)
