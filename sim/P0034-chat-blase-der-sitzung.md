---
id: P0034
title: Chat-Blase der Sitzung fehlt, obwohl derselbe Hub einen Chat anbietet
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0034: Chat-Blase der Sitzung fehlt, obwohl derselbe Hub einen Chat anbietet

**Vermutete Ursache:** Der Umschalter wird nur in der Übersichts-Kopfzeile gebaut. Beim direkten Öffnen einer Sitzung rendert `SessionTail` eine eigene Kopfzeile ohne diesen Zugang.

## Attempts

- V1 2026-12-28
  - **Context:** AncientVoid main `72d2db511`, produktiver Hub `9bdaf8fb`, PWA 390 × 844, Chat-Profil `enabled:true`
  - **Change:** Die App reicht eine fertige Chat-Blase in den Sitzungsrahmen; `SessionTopbar` stellt sie direkt neben den Übersichts-Knopf.
  - **Why:** Nutzerfund am Handy: Nach dem Hub-Neustart ist die Chat-Fläche in der Übersicht sichtbar, in einer geöffneten Sitzung aber ohne Blase.
  - **Hypothesis:** Die Ursache ist die Kopfzeile der Sitzung, nicht das Chat-Profil oder der Hub.
  - **Expected (before the test):** Mit geöffnetem Chat-Profil erscheint dieselbe Blase auf PC-Kachel und Handy-Sitzung; ein Klick führt nach `#/chat`. Ohne Profil erscheint sie nicht.
  - **Result:** PR #1959 setzte die Blase in die Sitzungskopfleiste. Live blieb sie zunächst unsichtbar, weil `/home/kaib/repos/AncientVoid/hub.config.json` kein `chat`-Feld hatte. Nach dem Eintrag und Hub-Neustart meldete `/api/chat/profile` `enabled:true`; dieselbe Blase erschien in der Sitzung.`
  - **Decision:** adopted — zwei Ursachen: Kopfzeile ohne Zugang und fehlende Produktivkonfiguration
  - **Evidence:** `curl /api/chat/profile`, Hub-Version `9a40e70e...`, Browserdurchlauf und Screenshot `/tmp/av-live443-chat-entry.png`
