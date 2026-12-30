# 0195: Der Hub lädt, startet und überwacht seine eigene Spracherkennung; die App bietet sie beim Sprechen an

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0073](../../sim/P0073-das-mikrofon-der-app-hoert-bei-fremden-an.md)
- **Ergänzt:** [ADR-0028](0028-local-stt.md) (Diktat auf dem eigenen Rechner), [ADR-0092](0092-diktat-aufnahme-bleibt-fuer-die-neuerkennung.md), [ADR-0095](0095-spracheingabe-quelle-pro-geraet.md) (dieselbe Quellenwahl für Chat und Arbeitsfläche)

## Context

Das Mikrofon der App lief über die Erkennung des Browsers: die Stimme ging meist an Google oder Apple, nach jeder Sprechpause
begann sie neu (Wörter fehlten oder standen doppelt), Namen und Fachwörter fehlten, Satzzeichen blieben aus. Eine eigene
Erkennung auf dem eigenen Rechner ist messbar besser: mit 100 Sätzen echten deutschen Sprechers 2,5 falsche Wörter pro 100 in
ruhiger Umgebung gegenüber 10,6 bei Whisper klein (P0073 V1). Ein Zusatzprogramm aufzurücken kostet aber Arbeitsspeicher,
Download und einen Prozess, der überwacht sein will — und niemand soll etwas unbeachtet auf dem Rechner haben.

## Decision

1. **Der Hub trägt die Verantwortung, nicht die Fläche.** Auswahl, Download, Prüfung, Start, Neustart und Leerlauf-Stopp wohnen
   in `voice`. Die Fläche fragt nur den Stand ab und darf das Einrichten auftragen (`GET/POST/DELETE /api/stt/engine`).
2. **Fassung und Dateien sind festgelegt.** Ein Katalog nennt Programm je System (llama.cpp, fertige Bauten) und Modell
   (Cohere Transcribe 2 bzw. die kleine Fassung) auf Version und sha256. Erlaubt ist ausschließlich, was dort steht; eine neue
   Fassung ist ein neuer Eintrag mit neuer `version`. Welche Stufe passt, entscheidet der eingebaute Arbeitsspeicher
   (große Stufe ab 12 GB, kleine ab 4 GB) — nicht die Grafikkarte, die unangetastet bleibt.
3. **Der Wunsch liegt auf der Platte, die Arbeit tut der Hub.** `voice-engine/install.json` merkt den Wunsch; nach einem
   Neustart des Hubs setzt der Download an der Stelle wieder ein, wo er stand (Bereiche), prüft die Prüfsumme und räumt das
   Archiv weg. Reicht der Platz nicht, ist der Grund `disk` und die Fläche sagt das.
4. **Gehört gehört wird durchgehend, nicht stückweise.** Der Ton läuft in einem Stück; geschnitten wird an Sprechpausen auf
   Abschnitte von höchstens 14 s. Für den offenen Abschnitt kommt alle 2,5 s oder an einer Pause eine Vorschau mit dem ganzen
   Text bisher; ist ein Abschnitt zu Ende, wird **er ganz** noch einmal erkannt und ersetzt die Vorschau. Gemessen: 3 von 100
   Wörtern falsch, höchstens 0,6 s Warten nach dem Loslassen (P0073 V2, V3).
5. **Vorrangeinordnung:** ist die eigene Erkennung bereit, übernimmt sie das Diktat. Ist sie es nicht — weil nicht
   eingerichtet, abgestürzt oder dreimal hintereinander fehlgeschlagen — läuft der bisherige Weg weiter, und die eigene
   Erkennung versucht es nach fünf Minuten erneut. Ein einzelnes Diktat endet nie, weil die eigene Erkennung ausfällt.
6. **Anbieten statt aufzwingen.** Die App fragt nach, wenn jemand **spricht** und die Erkennung auf diesem Rechner fehlt: beim
   ersten Mal und danach jedes zehnte Mal, mit Grund, Größe, Installier-Knopf und Fortschritt. Nach einer Absage kommt die
   nächste Frage erst beim zehnten Mal. Der Einrichtungsassistent fragt beim ersten Aufbau, nennt Grund und Größe und fragt gar
   nicht erst, wenn der Rechner sie nicht kann (`--voice` / `--no-voice` für Abläufe ohne Rückfrage).

## Verworfen

- **Erkennung beim Anbieter im Netz:** messbar schlechter bei Deutsch, und die Stimme verlässt das Haus.
- **Glättung der Erkennung durch das lokale Modell:** halbiert die Hörfehler nicht (5,3 → 4,9 falsche Wörter pro 100, P0073),
  kostet aber eine zweite Modellrunde pro Diktat. Gebaut wird das erst, wenn ein Nutzen gemessen ist.
- **Grafikkarte für die Erkennung:** die CPU-Stufe erreicht die Zielwerte; ein zweiter Nutzer der Grafikkarte wäre ein
  Konflikt mit den Modellen des Hubs.
- **Ständige Erkennung als Dauerdienst:** startet bei Bedarf und gibt den Speicher nach Leerlauf wieder frei.
- **Wortliste und Fachwörter:** Nutzen noch nicht gemessen; kommt nur mit Beleg.

## Consequences

- Ein Hub-Rechner kann 2,5 GB Arbeitsspeicher und 2,3 GB Platte für die Erkennung belegen. Beides ist messbar und wird im
  Status genannt; abbestellbar in der App und im Assistenten.
- Die PWA-Fassade hat zwei neue Ports (`engine`, `speechCount`); die Kante dazu liegt in der Infrastruktur der Fläche, nicht in
  der Verdrahtung der App (N25 bleibt bei ihrem Höchstwert).
- Die Rahmen der laufenden Mitschrift tragen jetzt `replace`: wer Text vorschiebt, muss ersetzen statt anhängen. Alte
  Streaming-Dienste behalten ihr Anhängen.
- Der Zähler der Diktate liegt am Gerät (localStorage). Er ist keine Messgröße des Hubs und wird nicht hochgezählt.
