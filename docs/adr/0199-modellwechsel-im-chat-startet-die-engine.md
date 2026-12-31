# 0199: Modellwechsel im Chat startet die Engine

- **Status:** accepted
- **Date:** 2026-12-31
- **Evidence:** [P0084](../../sim/P0084-modellwechsel-im-chat-aendert-nur.md)

## Context

Auf dem Rechner des Hubs antwortet immer nur ein lokales Modell. Der Chat bot trotzdem jedes an, das ein Harness kennt. Die Wahl
änderte den Namen in der Sitzung, die Engine blieb stehen, und die nächste Frage scheiterte (P0082 V1). Fragen, die während eines
Starts kamen, scheiterten ebenso: nach je drei Sekunden, dreimal hintereinander.

## Decision

1. **Der Chat startet Engines, er verwaltet keine.** `chat.engines` in `hub.config.json` nennt je Modell den systemd-Dienst und den
   ganzen Startbefehl. Der Hub liest den Zustand mit `systemctl --user show` und ruft den Befehl ohne Shell auf. Laden, Prüfen und
   Rückfall bleiben beim Dienst. Eine Anfrage nennt nur die Kennung (Muster [ADR-0167](0167-apps-des-rechners-starten.md)).
2. **Nur der Mensch löst es aus** (`engine.start`). Der Wechsel nimmt jeder anderen Sitzung ihr Modell. Der Dialog nennt vorher die
   Dauer des letzten Starts und die Zahl der Gespräche, die dabei abbrechen.
3. **Fragen warten im Hub, bis das Modell steht.** Das gilt auch für Wechsel, die jemand anders auslöst. In einer bestehenden
   Unterhaltung wartet die Frage in der vorhandenen Schlange. Eine neue Unterhaltung wird sofort angelegt, ihr Agent startet danach.
   Der Hub schaut selbst nach, ein offener Chat ist nicht nötig. Ein Stopp nimmt die wartende Frage zurück.
4. **Auch ein gescheiterter Start gibt die Fragen frei.** Dann antwortet das Modell des Rückfalls, oder der Chat nennt den Fehler.
   Endloses Warten gibt es nicht.
5. **Angeboten wird nur, was antwortet.** Ziele mit dem Anbieter einer lokalen Engine erscheinen nur für die laufende.

## Verworfen

- **Beim Wählen eines Modells still umschalten:** Der Wechsel dauert Minuten und trifft andere. Er braucht einen eigenen Knopf.
- **Im Browser warten und dann senden:** Wer das Handy weglegt, verliert die Frage.
- **Eine eigene Tabelle für wartende Starts:** Die Schlange der Sessions liegt schon in der Datenbank.

## Consequences

- Ein weiteres Modell ist ein Eintrag in der Config, kein Code. Ohne Eintrag ändert sich nichts, und kein Prozess startet.
- Ein Blick auf die Dienste gilt drei Sekunden (BUG-0487: jeder kostet einen Prozess). Gefragt wird nur bei einer Frage an ein
  eingetragenes Harness, bei offenem Dialog und solange etwas startet.
- Startet der Hub selbst neu, während eine **neue** Unterhaltung wartet, gilt sie als unterbrochen wie jeder abgeschnittene Zug. Eine
  Frage in der Schlange einer **beendeten** Unterhaltung geht dann erst mit der nächsten Nachricht los.
- Zustand heißt systemd. Ein Hub ohne systemd meldet „aus“ und lässt nichts warten. Ein anderer Dienstverwalter braucht ein zweites
  `EngineHost`.
