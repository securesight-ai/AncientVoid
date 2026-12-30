# 0179 — Chat-Folgefragen kommen als Vorschlagszeile vom Modell, nicht aus einem zweiten Modelllauf

**Stand:** 2026-12-28 · **Bereich:** `packages/contracts` (Alltagsweisung), `apps/pwa` (Chat-Fassade)

## Lage

Die Chat-Fassade zeigt unter jeder Antwort Schnellaktionen. Bis jetzt entstanden sie aus
Merkmalen der Antwort (Code erkannt, Länge, Quellenzahl) und waren feste Texte. Nutzende
erfuhren dadurch, wie die Antwort gebaut ist, nicht was man aus dem Gesagten weiterfragen kann.

## Entscheidung

1. Die Alltagsweisung (ADR-0177) verlangt am Ende jeder Antwort genau eine Zeile
   `Folgefragen: Frage 1 | Frage 2 | Frage 3`, in der Sprache des Menschen, höchstens drei.
2. Die Fläche trennt diese Zeile mit `domain/followup-line.ts` vom Antworttext und macht daraus
   Knöpfe. Erkennbar nur an: letzter nicht leerer Zeile, bekanntem Anfang, drei Stücken, ohne
   Code, ohne Verweise, je höchstens 110 Zeichen.
3. Passt die Zeile nicht, bleibt sie Teil der Antwort. Es wird nichts entfernt, was nach Inhalt
   aussieht.
4. Die festen Schnellaktionen bleiben als Ausweich, wenn das Modell keine Fragen gesetzt hat.

## Verworfen

- **Zweiter Modelllauf über einen Hub-Endpunkt** (eine `OneShotRunner`-Kette wie beim
  Prompt-Verbesserer, ADR-0089). Verworfen: jede Antwort verteuert und verzögert die Fläche,
  und das Modell kennt den eigenen Kontext schon — ein zweiter Lauf kennt ihn schlechter.
- **Ein Feld im Ereignisprotokoll** für Vorschläge. Verworfen: das Protokoll ist binde-
  festgeschrieben und die Vorschläge sind eine Oberflächenangelegenheit des Alltags-Chats.

## Folgen

- Die Rohantwort im Ereignis enthält die Zeile; die Arbeitsfläche zeigt sie damit mit. Der
  Alltags-Chat entfernt sie, die Lese-Ansage und das Kopieren benutzen den gereinigten Text.
- Die Weisung liegt in `packages/contracts`; der Hub baut den Prompt-Block daraus, also wirkt
  eine Änderung erst nach einem Hub-Neustart.
- Modelle, die sich nicht an die Zeile halten, kosten nichts: die Fläche fällt auf die festen
  Aktionen zurück.

## Nachtrag 30.12.2026: keine festen Schnellaktionen mehr

Punkt 4 gilt nicht mehr. Die festen Aktionen („Erklär es genauer“, „Mach es kürzer“ …) richteten sich nach Länge und Aufbau der
Antwort und passten deshalb zufällig oder gar nicht, auch unter Zwischenansagen im laufenden Zug. Es stehen die Fragen des Modells
da oder die der Zusatzanfrage des Hubs, sonst nichts; nur unter der letzten Antwort und erst nach dem Zug.
