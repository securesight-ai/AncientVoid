# ADR-0136 — Der Hub legt keine Geheimnisse im Klartext ab

Status: angenommen (Nutzerauftrag 01.12.2026) · Bezug: BUG-0320, ADR-0022, ADR-0083, K5/K7, PRD §8.

## Kontext

Menschen geben Agenten Passwörter in der Nachricht mit. Der Hub schrieb sie in
Verlauf, Blobs, Suchindex, Kartentexte, Freigaben und Terminal-Logs. Der Verlauf
wird gelesen: von der Oberfläche, von Übergaben, von anderen Sessions.

## Entscheidung

`SecretGuard` (`packages/contracts/src/observability/secrets.ts`) ist die eine
Erkennung. Sie arbeitet an den Schreibstellen:

| Ablage | Stelle |
|---|---|
| Ereignisverlauf, Live-Ausgabe, Benachrichtigungen, Suchindex, Übergaben | `redactEvent` in `emitEvents` und `EventStore.append` |
| Blobs | `EventStore.writeBlob` (gleiche Länge, Binärdaten unverändert) |
| Titel und Ursprung der Session | `sessionTitle`, `originFromPrompt` |
| Freigaben | Zusammenfassung beim Anlegen, Argumente nach Abschluss |
| Terminal-Log und Startskript des Workers | `scrubFile` beim Mitlesen und beim Worker-Ende |
| Gelöschte Datenbankzeilen | `PRAGMA secure_delete` |

Erkannt werden tokenförmige Schlüssel, Zuweisungen an Passwort- und
Schlüsselvariablen, Zugangsdaten in URLs, Übergaben an `sudo -S` und `sshpass`
sowie in Nutzertext Formulierungen wie „Sudo pw ist …“. Ein so erkanntes
Passwort merkt sich der Prozess und entfernt es auch dort, wo kein Hinweis
daneben steht. Dieses Gedächtnis liegt nur im Arbeitsspeicher: ein
gespeicherter Hash eines kurzen Passworts ließe sich zurückrechnen.

Der Harness erhält jede Eingabe unverändert. Was er mit ihr ausführt, bleibt
ebenfalls unverändert; nur die Ablage wird geschwärzt. Was der Hub später aus
dem Verlauf neu sendet (Wiederaufnahme, Übergabe), trägt die Marke.

## Folgen und Grenzen

- Die Erkennung arbeitet nach Form und Wortlaut. Ein Passwort ohne beides, etwa
  allein in einer Nachricht, wird nicht erkannt.
- Nach einem Hub-Neustart greift für ältere Nennungen nur noch die Form.
- Ein Wert, den ein Modell in einzelnen Streaming-Stücken ausgibt, kann im
  Terminal-Log stehen bleiben, bis der Worker endet.
- Vorgemerkte Nachrichten und offene Freigaben enthalten den Wortlaut, bis sie
  gesendet oder entschieden sind.
- Außerhalb liegen die Verläufe der Harnesses selbst und alles, was an den
  Anbieter geht. Ein genanntes Passwort gilt als bekannt und ist zu wechseln.
- Vorhandene Daten ändert der Hub nicht.
