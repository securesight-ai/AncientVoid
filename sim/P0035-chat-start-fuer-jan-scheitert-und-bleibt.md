---
id: P0035
title: Chat-Start für Jan scheitert an der Modellvorgabe und bleibt als „Frage unterwegs“ sichtbar
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0035: Chat-Start für Jan scheitert an der Modellvorgabe und bleibt als „Frage unterwegs“ sichtbar

**Vermutete Ursache:** Die Produktivkonfiguration erzwingt ein Modell, das FreeHand über ACP nicht innerhalb der Startfrist anbietet; die neue Chatfläche kennt das Startfehler-Ereignis nicht und hält den Sendestatus aufrecht.

## Attempts

- V1 2026-12-28
  - **Context:** Produktiver Hub `9a40e70e...`, Chat-Profil `chat.adapter=freehand`, `chat.model=qwen3.8-flash-next-iq3_s`; Jans Sitzung `bc387254...` endete mit `session.start_failed`, die Fläche zeigte weiter „Deine Frage ist unterwegs …“
  - **Change:** Die Produktivkonfiguration verzichtet auf die harte Modellvorgabe; FreeHand verwendet seinen eigenen Standard. Die Chat-Statusdomäne bildet zusätzlich `session.start_failed`, `session.resume_failed` und `provider.error` auf `failed` ab.
  - **Why:** Nutzerfund von Jan: Nach dem Senden geschah fünf Sekunden lang nichts Sichtbares. Eine eigene Testfrage reproduzierte denselben Startfehler, sodass weder PWA-Cache noch Tailscale die Ursache waren.
  - **Hypothesis:** `session/new` liefert FreeHand keine Modellliste innerhalb der Fünf-Sekunden-Frist; der Adapter behandelt das fehlende Modell streng und bricht den Start ab, während die Statuszeile nur `session.error` kennt.
  - **Expected (before the test):** Ohne Modellzwang antwortet eine neue Chat-Frage. Ein künstliches Startfehler-Ereignis beendet den „Unterwegs“-Zustand und zeigt den Fehlstatus.
  - **Result:** Nach Konfigurationsänderung und Hub-Neustart beantwortete dieselbe Testfrage „was geht ab“ in der Chatfläche. Der alte Sitzungsversuch blieb zwar fehlerhaft, eine neue Anfrage funktionierte jedoch. Der betroffenen Statusdialog bestand nach der Erweiterung.
  - **Decision:** adopted — Konfiguration sofort korrigiert; Statusanzeige separat ausgeliefert, damit ein Startfehler nie wieder als laufender Versand erscheint
  - **Evidence:** Hub-Ereignisse der Sitzungen `bc387254...` und `0d59178b...`; `/api/chat/profile` meldet nach Korrektur `model:null`; Browserdurchlauf mit Antwort, Screenshot `/tmp/av-chat-jan-fix.png`
