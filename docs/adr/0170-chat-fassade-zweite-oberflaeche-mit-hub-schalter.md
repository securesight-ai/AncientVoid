# ADR-0170 — Chat-Fassade als zweite Oberfläche mit Hub-Schalter

Status: vorgeschlagen 27.12.2026 (Planfreigabe; Abnahme durch Review offen) ·
Bezug: [P0003](../../sim/P0003-alternative-chat-oberflaeche-fuer-ancientvoid.md),
[ADR-0146](0146-feature-schichten-architektur.md) (Feature-Schichten),
[ADR-0121](0121-geteilte-sessions.md) (Geteilte Sessions, T83.14 offen).

## Kontext

Die Alternative-Chat-Oberfläche aus dem Mockup (P0003) ist freigegeben und wird in AncientVoid
als zweite Vollfläche integriert. Der Hub bleibt die bestehende Vertrauenszone: Chat-Sitzungen
sind normale Sessions, der Chat benutzt bestehende Session-, Steer-, Stop-, Attachment-, STT-,
TTS- und Approval-Verträge. Klassische Oberfläche und Chat sollen gleichzeitig erreichbar sein;
niemand soll Chat-Sitzungen in der Übersicht ausblenden. Multi-User-Trennung und private Chats
sind getrennt entschieden und nicht Teil dieser Integration.

## Entscheidung

1. **Eigene PWA-Fläche, kein neues Hub-Protokoll.** Die Chat-Fassade ist ein eigenes Feature
   (`apps/pwa/src/features/chat/`) mit den Routen `#/chat` und `#/chat/<session>`. Der Hub
   ergänzt nur das Config-Feld `chat` und die Profilroute `GET /api/chat/profile`; bestehende
   Adapter-, Event-, Worker-, Session-, Attachment-, Voice- und Approval-Verträge bleiben
   unverändert.
2. **Feature-Schalter im Hub.** `chat.enabled` entscheidet, ob die Fläche angeboten wird. Bei
   `false` oder fehlendem Profil erscheint kein Chat-Umschalter in der klassischen Kopfzeile und
   `#/chat` sagt ehrlich, dass dieser Hub keinen Chat anbietet; die klassische Oberfläche bleibt
   unverändert. Bei `true` prüft der Hub Adapter (Folgefragen), Projekt (innerhalb `projectRoots`,
   Git-Ordner) und scheitert laut bei falscher Config.
3. **Sitzungssichtbarkeit unverändert.** Chat-Sitzungen sind normale Sessions. Die klassische
   Übersicht und die bisherigen Session-Routen zeigen sie wie jede andere Session; es gibt keinen
   `scope=classic`-Filter und keine Ausblendung.
4. **Nur Frage, Status und Antwort.** Die Fläche zeigt aus dem Ereignisstrom ausschließlich
   Fragen, Antworten und eine Alltagssprache-Statuszeile. Denken, Werkzeugprotokolle und
   Systemzeilen erscheinen nie als Text; offene Freigaben erscheinen als bestehende Freigabekarte
   im Verlauf. Quellen, Folgefragen und „Warum diese Antwort?“ sind nur belegte Fakten, keine
   Modell-Erfindungen.
5. **Ein Betreiber, keine Trennung.** Der Chat erbt die heutige Einzelbetreiber-Vertrauenszone.
   Jeder gültige Gerätetoken sieht dieselben Sessions und entscheidet Freigaben. Private oder
   einzeln teilbare Chats und Mehrpersonen-Trennung brauchen ein eigenes Policy-/Eigentumsmodell
   und eine eigene Planung.
6. **Gemeinsame Darstellung.** Theme (`auto`, Hell, Dunkel), Akzente, Schriften und Schriftgröße
   laufen über die bestehenden Appearance-/Theme-Ports; die Chat-Schublade ist nur eine weitere
   Sicht auf dieselben Gerätewerte. Der Chat bringt keine Feature-CSS, sondern eigene Stile in
   `apps/pwa/src/app/styles/68-chat.css`.
7. **Rollback ohne Migration.** `chat.enabled=false` plus Hub-Neustart schaltet die Fläche ab;
   die PWA darf ausgeliefert bleiben, klassische Oberfläche und alle Chat-Sessions bleiben
   nutzbar. Es gibt keine Schema-Migration und kein Löschen von Sitzungen.

## Folgen

Einfacher: Der Chat kann ohne Adapter- oder Event-Vertragsänderung ausgeliefert und mit einem
Schalter zurückgenommen werden; beide Oberflächen bleiben nutzbar und teilen Sitzungen,
Darstellung und Freigaben. Härter: Die Chat-Fassade ist ein dauerhaftes zweites UI neben der
klassischen Oberfläche und muss bei Änderungen an Session-, Attachment- oder Approval-Flüssen
mitgeprüft werden. Die Einzelbetreiber-Annahme bleibt bestehen, bis ein eigenes Multi-User-ADR
die Trennung beschreibt.
