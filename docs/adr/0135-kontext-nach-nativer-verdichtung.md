# ADR-0135 — Kontextmessung nach nativer Verdichtung

Status: angenommen · Bezug: [ADR-0131](0131-kontextmessung-und-fruehe-verdichtung.md), BUG-0316, BUG-0241, K5/K7.
Ersetzt aus [ADR-0099](0099-harness-metadaten.md) den Rückgriff auf Zugsummen
und die Z.ai-Reset-Zeit als reinen Text.

OMP sendet `_omp/compaction/start` und `_omp/compaction/end` als ACP-Erweiterung.
Der ACP-Adapter verwendet dafür die Ereignisse `acp.compaction_start` und
`acp.compaction_end`. Die Abschlussmeldung kann `tokensBefore` und
`willRetry` tragen. Abbruch, Fehler und übersprungene Verdichtung melden
`success: false`. Bei einem erfolgreichen Ende bleibt `success` aus
Kompatibilität mit vorhandenen OpenCode-Ereignissen optional.

Der Hub und die PWA lesen die Kontextfüllung aus dem Journal. Ein
erfolgreiches ACP- oder Codex-Compaction-Ende verwirft die letzte Füllung.
Die Fenstergröße bleibt verfügbar. Ein nachfolgender nativer Messwert
setzt die Füllung erneut. ACP-`usage_update` liefert diese Messwerte.
Die Gesamt-Eingabetokens aus der ACP-Antwort auf `session/prompt` zählen
weiterhin zur Tokenbilanz. ACP kann darin mehrere Modellaufrufe summieren.
Ohne native Messung zeigt die PWA keine Kontext-Prozentzahl.

## Alle Harnesses

Claude meldet die Verdichtung im Stream-JSON mit `status: compacting` und
`compact_boundary`. Der Adapter bildet daraus `claude.compaction_start` und
`claude.compaction_end`, bei einem Fehlschlag mit `success: false`.
`post_tokens` der Boundary lässt Systemprompt und Werkzeuge aus: Im
Mitschnitt standen 21.965 gemeldeten Tokens 52.947 beim nächsten Aufruf
gegenüber. Der Hub übernimmt die Zahl deshalb nicht als Füllung. Ein
erfolgreiches Pi-`compaction_end` verwirft die Füllung ebenfalls.

Zugsummen sind nie eine Füllung: `acp.turn_end`, `claude.result`,
`cursor.result` und `codex.turn_complete`. Codex Exec summiert darin den
ganzen Thread
([Quelle](https://github.com/openai/codex/blob/main/codex-rs/exec/src/event_processor_with_jsonl_output.rs)).
Ältere Journale ohne Messung je Aufruf zeigen darum keine Füllung mehr.
Eine Usage mit 0 Eingabetokens stammt von einer abgebrochenen Antwort und
lässt die letzte Messung stehen. Die Regeln gelten beim Lesen, bestehende
Journale brauchen keine Umschreibung (K7).

## Z.ai-Reset-Zeit

Die Meldung mit Code 1308 nennt eine Pekinger Uhrzeit ohne Zeitzone. Das
Fünf-Stunden-Fenster der gemeldeten Fälle passt nur zu UTC+8. Die
Kontingentzeile zeigt den Zeitpunkt in der Zeitzone des Browsers. Das
gespeicherte `resetAt` bleibt der Text des Anbieters.
