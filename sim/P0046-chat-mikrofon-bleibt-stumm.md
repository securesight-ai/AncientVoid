---
id: P0046
title: Das Chat-Mikrofon bleibt stumm, weil es nur den Hub fragt
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0046: Das Chat-Mikrofon bleibt stumm, weil es nur den Hub fragt

**Vermutete Ursache:** Die Chat-Fassade hat sich eine eigene Aufnahme gebaut (MediaRecorder →
`POST /api/stt`) und fragt vor dem Hören nur den Hub. Dieser Hub hat keine lokale Erkennung
(`GET /api/stt` → `available:false, reason:"keine lokale Spracherkennung konfiguriert"`), also
bricht der Chat ab, obwohl derselbe Browser eine Erkennung mitbringt — die Arbeitsfläche hört
über sie längst (ADR-0094).

## Attempts

- V1 2026-12-28
  - **Context:** AncientVoid Branch `chat-flaeche-fuenf-punkte`, produktiver Hub auf
    127.0.0.1:7373, Hub-Konfiguration ohne `stt`-Block, Chromium mit `SpeechRecognition`
  - **Change:** Die Chat-Fläche hört über die gemeinsame Erkennung der App: das
    Spracheingabe-Modul bekommt `speechProbe` (welche Quelle? und wenn keine: warum?), die
    Verdrahtung reicht sie als `ChatDictationPort` durch, der Chat-Adapter wird auf zwölf Zeilen gestutzt und legt
    MediaRecorder und Hub-POST weg. Die gemeinsame Aufnahme meldet jetzt
    zusätzlich einen Grund (`denied` / `unsupported` / `unavailable` / `failed`), damit die
    Chat-Fläche ihre eigenen Sätze dafür sagen kann.
  - **Why:** Nutzerfund: „Spracherkennung im Chat funktioniert nicht — nimm doch die gleiche wie
    im Agentic Coding.“ Gemessen: in 24 Stunden Hub-Protokoll genau ein `POST /api/stt` (mein
    eigener Test), kein einziges vom Chat — die Aufnahme begann nie.
  - **Hypothesis:** Wenn der Chat dieselbe Quelle und dieselbe Quellenwahl benutzt wie das
    Diktat, spricht er auf Geräten ohne Hub-Erkennung über den Browser.
  - **Expected (before the test):** Nach dem Klick auf das Mikrofon entsteht eine
    Erkennungs-Instanz des Browsers (Sprache gesetzt); kein `POST /api/stt` wird nötig. Ohne
    Mikrofon-Ton kommt der ehrliche Satz des Diktats statt stillschweigendem Abbruch.
  - **Result:** Browser 1280x720: eine Erkennungs-Instanz erzeugt, Sprache gesetzt, Hinweis
    „Die Aufnahme kam nicht durch …“ (Gerät ohne Mikrofon-Zufuhr) — dieselbe Rückmeldung wie die
    Arbeitsfläche. Tests: `speech-port.test.ts` 3/3 (Quelle, Absage ohne Erfundenes, Grund der
    Erkennung), `speech-probe.test.ts` 4/4 (Browser ohne Hub, lokal wenn Hub da, Gerätewahl
    „lokal“ führt nicht still in die Wolke).
