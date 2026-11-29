# ADR-0131 — Kontextmessung und frühe native Verdichtung

Status: angenommen · Bezug: [ADR-0032](0032-kontextfenster-transparenz.md), [ADR-0115](0115-nativer-compact-und-direktadapter.md), P20 T20.5, K1/K5/K7.

## Entscheidung

`GET /api/sessions/:id/tokens` liefert zusätzlich die zuletzt aus dem
Journal gelesenen Modellmetadaten (`contextMetadata`). `lastSeq` bezeichnet
den letzten tatsächlich ausgewerteten Datensatz. Die PWA übernimmt neuere
Messungen aus dem Live-Tail. Dadurch bleibt das Fenster sichtbar, wenn
die Modellansage aus dem geladenen Ausschnitt fällt. Ein ausdrücklich
gewähltes neues Modell ohne Größenangabe löscht Fenster und alte Füllung.
Die Anzeige nutzt Grün unter 50 %, Gelb ab 50 % und Rot ab 70 %. Eine
fehlende Messung hat keine Prozentzahl.

Pi RPC meldet mit `get_state` das aktive Modell und mit
`get_session_stats` die aktuelle Kontextschätzung des Harnesses. Das
zusätzliche Event `pi.context` trägt die Fenstergröße und
`contextInputTokens`, bei erfolgreicher Verdichtung ohne neue
Usage auch `null`. Nach `agent_settled` prüft der Adapter die Schwelle und
nutzt im selben Prozess den nativen RPC-Befehl `compact`. Die Session
bleibt währenddessen belegt. Der Adapter versucht es höchstens einmal pro
abgeschlossenem Zug und nur bei nativ aktivierter Auto-Compaction.
Ergebnis und Fehler erscheinen im Journal als `pi.early_compaction`.
Nach einem Timeout wird eine weitere Eingabe erst beim bestätigten Ende
der nativen Verdichtung angenommen. Neustarts benötigen keinen Hub-Zähler.
Pi hält Verdichtung und Verlauf in der nativen Session.

Claude und Codex reichen eine konfigurierte Schwelle an die dokumentierte
native Option weiter. Codex bezieht sie auf sein nutzbares Fenster am
Zugende. Claude bezieht sie auf sein Auto-Compaction-Fenster. Beide
verwenden die native Voreinstellung, wenn die Adapteroption fehlt.

## Technischer Nachweis

Mit Pi 1.7.0 und einem lokalen synthetischen Provider folgten auf zwei
Züge unter der Schwelle ein Zug bei 71.000 von 100.000 Tokens, genau
ein persistierter Compaction-Eintrag und ein erfolgreicher Folgeprompt.
Codex App Server 0.172.0 meldete den übergebenen Testwert 65 im nativen
`config/read`. Die lokal ausgeführten Messungen benötigten keinen
externen Modellaufruf.

## Qualitätsgrenze

70 % ist eine Startschwelle für den Betrieb. Die Qualität hängt vom
Modell und der Aufgabe ab. Die Tests prüfen Trigger, Persistenz und
Fortsetzung, während ein Qualitätsvergleich mit realen Aufgaben nach
[P90 §3.6](../../epics/EPIC-P90-namen-scroll-prompt-enhancer.md#36-vergleich-pro-repo-in-der-eval-suite-spur-d)
separat geführt wird. Insbesondere bei einem Millionen-Token-Fenster ist
eine niedrigere konfigurierbare Schwelle für detailkritische Aufgaben
einen Vergleich wert. [Lost in the Middle](https://aclanthology.org/2024.tacl-1.9/)
· [NoLiMa](https://proceedings.mlr.press/v267/modarressi25a.html).

Welche Harnesses automatisch verdichten und welche Konfiguration sie
lesen, steht im [Adapter-Leitfaden](../adapters.md#automatische-kontextverdichtung).
