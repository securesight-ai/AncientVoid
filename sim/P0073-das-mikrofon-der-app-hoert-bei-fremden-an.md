---
id: P0073
title: Das Mikrofon der App hört bei einem fremten Dienst an, verliert an Pausen Wörter und versteht Deutsch schlecht
status: solved
area: voice
opened: 2026-12-30
updated: 2026-12-30
models: [cohere-transcribe-2, qwen3-asr, parakeet, whisper-small]
adr: [0195]
skills: []
superseded_by:
---

# P0073: Das Mikrofon der App hört bei einem fremten Dienst an, verliert an Pausen Wörter und versteht Deutsch schlecht

**Suspected cause:** Die Fläche nutzt die Erkennung des Browsers (meist Google oder Apple). Sie beginnt nach jeder Sprechpause neu,
kennt keine Namen des Menschen und läuft außerhalb des Hauses.

## Attempts

- V1 2026-12-30
  - **Context:** 100 Sätze echter deutscher Sprecher, ruhig und mit mehreren Hintergrundstimmen; vorhandene Programme auf
    cachyos-ai (llama.cpp 752103e, whisper-cc, Cohere Transcribe 2, Qwen3-ASR, Parakeet, Whisper klein)
  - **Change:** keine, nur gemessen
  - **Why:** Vor dem Bauen musste feststehen, welche Erkennung auf dieser Hardware überhaupt brauchbar ist
  - **Hypothesis:** Eine offene CPU-Erkennung schlägt die Browser-Erkennung bei Deutsch deutlich
  - **Expected (before the test):** unknown, first measurement
  - **Result:** falsche Wörter pro 100 (ruhig / laut): Cohere Transcribe 2 **2,5 / 5,3**, Qwen3-ASR 3,7 / 13,9, Parakeet
    5,2 / 19,6, Whisper klein 10,6 / 39,6. Cohere startet in unter einer Sekunde, braucht 2,4 GB Arbeitsspeicher, keine
    Grafikkarte, Lizenz Apache-2.0. Erste Messrunden waren fehlerhaft und wurden wiederholt
  - **Decision:** Cohere Transcribe 2, Fassung auf Prüfsumme festgelegt; kleine Fassung für Rechner unter 12 GB
  - **Evidence:** Messläufe außerhalb des Repos, Ausgabe in der Sitzung vom 30.12.
- V2 2026-12-30
  - **Context:** dieselben Sätze, aufgeteilt an Sprechpausen (Abschnitte höchstens 14 s)
  - **Change:** Schneiden statt Ganzes; Vorschau während des Sprechens, danach der ganze Abschnitt noch einmal
  - **Why:** Ein einziges Stück passt nicht in die Grenzen des Hubs, und ohne Vorschau steht während des Sprechens nichts da
  - **Hypothesis:** Zusammengesetzt aus Abschnitten verliert die Erkennung nichts
  - **Expected (before the test):** ohne Zusammenhang mehr Fehler als am Stück
  - **Result:** jeder Abschnitt einzeln: rund 10 von 100 falsch (laut), am ganzen Abschnitt erkannt: rund 7. Mit Vorschau beim
    Sprechen und endgültiger Erkennung des ganzen Abschnitts: **3 von 100** in ruhiger Umgebung
  - **Decision:** Vorschau und End-Erkennung des Abschnitts gehören zusammen; die Vorschau verbessert den Endtext
  - **Evidence:** `apps/hub/test/modules/voice/live-transcript.test.ts`
- V3 2026-12-30
  - **Context:** zwei Minuten durchgehendes Sprechen, dann losgelassen
  - **Change:** laufende Mitschrift (Vorschau alle 2,5 s neu oder an Pausen, Höchsttempo an die eigene Geschwindigkeit angepasst)
  - **Why:** Die Wartezeit nach dem Loslassen ist das, was jemand fühlt
  - **Hypothesis:** Nach dem Loslassen bleibt nichts zu tun, wenn die letzte Vorschau bis zum letzten Wort gereicht hat
  - **Expected (before the test):** ein bis zwei Sekunden
  - **Result:** höchstens **0,6 s** nach dem Loslassen, auch nach zwei Minuten Sprechen; 3 von 100 Wörtern falsch
  - **Decision:** so lassen; die endgültige Erkennung eines Abschnitts ersetzt die Vorschau nicht wortweise, sondern ganz
  - **Evidence:** `apps/hub/test/modules/voice/stt-engine-routes.test.ts` („schreibt laufend mit“)
- V4 2026-12-30
  - **Context:** Einrichtungs- und Betriebsfälle: Abbruch, Netz weg, beschädigte Datei, voller Speicher, abgestürztes Programm,
    mehrere Fehlschläge hintereinander, Leerlauf
  - **Change:** Hub lädt selbst (Bereiche, Prüfsumme, Fortsetzen), startet bei Bedarf, stoppt im Leerlauf
  - **Why:** Ein Zusatzprogramm darf nichts stumm lassen und muss nach einem Absturz von selbst wiederkommen
  - **Hypothesis:** Alle Fälle sind ohne Menschen lösbar, außer der Platz reicht nicht
  - **Expected (before the test):** ein Weg für jeden Fall, sonst Rückfall auf die bisherige Quelle
  - **Result:** 53 Prüfläufe grün: Download setzt an der gleichen Stelle fort, nimmt eine beschädichte Datei nicht, nennt
    „Zu wenig freier Speicherplatz“ (Grund `disk`), startet nach Absturz selbst, gibt nach drei Fehlschlägen fünf Minuten Ruhe
    und fällt aufs Diktat der bisherigen Quelle zurück, gibt den Speicher nach Leerlauf frei
  - **Decision:** Hub trägt die Verantwortung; die Fläche fragt nur nach
  - **Evidence:** `apps/hub/test/modules/voice/stt-engine.test.ts`
- V5 2026-12-30
  - **Context:** Weg der Vorschau zur Eingabe der App
  - **Change:** Rahmen der Vorschau trägt jetzt `replace`; die App hat jeden Zwischenstand angehängt
  - **Why:** Die eigene Erkennung schickt den ganzen Text bisher — Anhängen hätte jeden Satz mehrfach in die Eingabe gesetzt
  - **Hypothesis:** Ohne die Unterscheidung steht der Text doppelt da
  - **Expected (before the test):** doppelter Text bei der eigenen Erkennung, unverändert beim bisherigen Streaming-Dienst
  - **Result:** nach der Korrektur: Vorschau wird ersetzt, Stücke des Streaming-Dienstes weiter angehängt, Endtext unverändert
    (3 neue Prüfläufe)
  - **Decision:** Der Rahmen entscheidet, ob ersetzt oder angehängt wird — nicht die Fläche
  - **Evidence:** `apps/pwa/test/features/stt/stt-stream.test.ts`
- V6 2026-12-30
  - **Context:** Jemand spricht in der App, ihr Rechner hat die Erkennung noch nicht
  - **Change:** Hinweis über der Eingabe mit Grund, Installier-Knopf und Fortschritt; Zähler je Gerät; Richtschnur: erstes Mal
    und jedes zehnte Mal; Einrichtung im Assistenten nur, wenn der Rechner es kann
  - **Why:** Nutzerauftrag vom 30.12.: vorschlagen mit guter Begründung, beim ersten Mal und danach jedes zehnte Mal
  - **Hypothesis:** Ein Hinweis genau in dem Augenblick, in dem jemand spricht, wird angenommen; einer beim Öffnen stört
  - **Expected (before the test):** kein Hinweis vor dem ersten gesprochenen Stück, keiner bei „ready“ oder „unsupported“
  - **Result:** 8 Prüfläufe grün: erstes Mal ja, zweites Mal nein, zehntes Mal wieder ja, nach „Nicht jetzt“ erst wieder beim
    zehnten Mal, nie ohne Hub-Auskunft; Fortschritt als Prozent, Ende bei „ready“
  - **Decision:** Zählen in der Fläche, Entscheiden im Anwendungs-Hook, Antworten in einer eigenen Datei der Infrastruktur
  - **Evidence:** `apps/pwa/test/features/chat/engine-offer.test.ts`, `scripts/setup.test.mjs`
- V7 2026-12-30
  - **Context:** Kais Rechner (cachyos-ai), laufender Hub, echte deutsche Sätze aus dem Sprachmaterial, derselbe Weg wie die
    Fläche: Rahmen, Ton in Stücken, Abbruch nach 1,5 s
  - **Change:** nichts am Programm; nur eingerichtet und benutzt
  - **Why:** Behauptet ist die Erkennung nur, wenn sie auf dem echten Rechner läuft — inklusive Einrichten, Melden und Abbruch
  - **Hypothesis:** Die Messwerte aus V1–V3 halten auf echter Hardware mit echtem Netz
  - **Expected (before the test):** wie in V1–V3, höchstens etwas langsamer beim ersten Start
  - **Result:** Einrichten in 4,5 Minuten (2,29 GB, Bereich-für-Bereich, Prüfumme stimmt), danach bereit. Drei Sätze, **0 von 70
    Wörtern falsch**, Punktung und Großschreibung richtig („WLAN-Türklingel“, „Kohlenstoffwirtschaft“). Warten nach dem
    Loslassen: 10 ms bis 1,0 s — am kürzesten, wenn die letzte Vorschau schon bis zum letzten Wort gereicht hat. Die
    Zwischenstände kamen als ganzer Text (Rahmen mit `replace`), ein Abbruch nach 1,5 s ließ nichts in die Eingabe laufen.
    Die Erkennung belegt 2,3 GB Arbeitsspeicher und 2,2 GB Platte
  - **Decision:** auf diesem Rechner eingeschaltet; die Zwischenstände sind als Ganzes zu ersetzen, nicht anzuhängen
  - **Evidence:** Nachlauf außerhalb des Repos, Meldung in der Sitzung vom 30.12.
- V8 2026-12-30
  - **Context:** Gegenprüfung der fertigen Änderung, dann Nachlauf auf dem echten Rechner
  - **Change:** drei Folgen korrigiert: Absagen ließ das Einrichten weiterlaufen; ein nicht durchgekommener Wunsch
    verschwand ohne Meldung; erneutes Bestellen nach einem Absagen stellte den Wunsch nicht wieder her
  - **Why:** Die zwei ersten Punkte kamen aus dem Bericht, der dritte fiel beim Nachlaufen auf dem Rechner auf
    (nach dem Absagen blieb der Wunsch aus, obwohl die Erkennung weiter nutzbar war)
  - **Hypothesis:** Ohne diese drei Stellen merkt jemand beim Benutzen, dass etwas halbfertig wirkt
  - **Expected (before the test):** drei Prüfläufe, die ohne die Korrektur rot sind
  - **Result:** alle drei belegt und korrigiert; neue Prüfläufe: zwei in der Fläche, einer im Hub — alle drei scheitern ohne
    die Korrektur und sind mit ihr grün
  - **Decision:** Bestellen heißt immer: Wunsch gilt wieder. Absagen heißt: Wunsch weg, laufendes Einrichten endet.
  - **Evidence:** `apps/pwa/test/features/chat/engine-offer.test.ts`, `apps/hub/test/modules/voice/stt-engine.test.ts`

## Open

- Eigene Messung mit der Stimme des Menschen (ruhig und unterwegs) steht aus; die Testsätze waren vorgelesen.
- Der Weg über das Diktat der Arbeitsfläche (außerhalb des Chats) zählt noch nicht mit.
