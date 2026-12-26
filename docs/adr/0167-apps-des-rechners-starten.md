# ADR-0167 — Apps des Rechners starten: der Hub führt die Einträge des Starters aus

Status: angenommen 26.12.2026 (EPIC-P125; vorgeschlagen 25.12.2026; entschieden hat der Eigentümer im Chat: „Das ist in Ordnung, bitte erledige das entsprechend“) ·
Bezug: [EPIC-P125](../../epics/EPIC-P125-apps-des-rechners-im-starter.md), [EPIC-P115](../../epics/EPIC-P115-apps-kommandozentrale.md)
(Apps als Seiten und eigene Fenster), [ADR-0031](0031-desktop-companion.md) (Tippen am Desktop),
[ADR-0119](0119-team-koordination-und-agentengrenze.md) (Grenze zwischen Mensch und Agent), PRD §8.5.

## Kontext

P115 hat die Apps als Geräteliste der PWA gebaut: drei Vorlagen, Einbetten nur mit einer Freigabe
vom Bau, Weblinks öffnen in einem Tab. Der Nutzer sagte am 25.12.2026: „Die Apps müssen alle wie
bei Omarchy integrierbar sein.“ Auf seinem Rechner führt der Starter von Omarchy 31 Web-Apps und
weitere Programme; AncientVoid kannte davon nichts.

Der Starter von Omarchy ist `services/AppLibrary.qml` der Shell. Er liest die `.desktop`-Einträge
der XDG-Verzeichnisse und startet sie mit `uwsm-app -- gtk-launch -- <kennung>.desktop`, Terminal-
Einträge über `omarchy-launch-tui`. Der Hub läuft auf demselben Rechner und könnte denselben
Aufruf absetzen.

P115 hatte „Fernstart auf dem Hub-PC“ ausgeschlossen, weil Eingabe, Freigabe und Verbindungsmodell
offen waren. Dieses ADR klärt die drei.

## Entscheidung

1. **Die Anfrage trägt nur eine Kennung.** `POST /api/apps/desktop/<kennung>/start` hat keinen
   Körper. Die Kennung beginnt mit Buchstabe, Ziffer oder Klammer und führt davon abgesehen
   nur Leerzeichen, Punkt, Unterstrich, Bindestrich, Plus, At und Klammern, bis 128 Zeichen
   (`DESKTOP_APP_ID` in `@ancientvoid/contracts`) — der Starter benennt Web-Apps nach ihrem
   Namen. Kein Pfad-Trenner, kein Schalter, kein Befehl, keine Adresse.
2. **Befehl und Argumente entstehen aus dem Eintrag.** Der Hub liest die Liste unmittelbar vor dem
   Start, sucht die Kennung darin und gewinnt den Aufruf aus dem Eintrag: `uwsm-app -- gtk-launch --
   <kennung>.desktop`; ein Terminal-Eintrag `omarchy-launch-tui` mit `Exec` ohne Feldcodes. Ohne
   `uwsm-app` startet der Hub `gtk-launch <kennung>` direkt. Gestartet wird abgelöst, ohne Shell,
   ohne Ein- und Ausgabe. Fehlt `gtk-launch`, ist der Zustand `unavailable`.
3. **Nur der Mensch startet.** Zwei Operationen im Vertrag: `apps.read` für Mensch und Flotte,
   `apps.start` nur für den Menschen. Ein Agenten-, Bridge-, Companion- oder Display-Token liest
   und startet nichts (403). Damit bleibt die Grenze aus ADR-0119: was am Rechner des Menschen ein
   Fenster öffnet, verlangt der Mensch.
4. **Gelesen wird mit den Regeln des Starters.** Verzeichnisse in seiner Reihenfolge, erste
   Fundstelle gewinnt, `Hidden`, `NoDisplay`, `OnlyShowIn`/`NotShowIn` und die Ausblendungen des
   Starters bleiben aus. Die Liste ist gelesen, nie gespeichert: nach einem Neustart des Hubs ist
   sie wieder da, weil sie vom Starter kommt (K7 unverändert).
5. **Die Geräteliste bleibt am Gerät.** P115 Regel 2 gilt weiter: Die PWA trägt einen übernommenen
   Eintrag als Variante `desktop` mit der Kennung in ihrem Browser-Speicher. Der Hub speichert
   nichts davon, die Liste wandert nicht zu anderen Geräten.
6. **Symbole liefert der Hub als Datei.** `GET /api/apps/desktop/<kennung>/icon` löst `Icon=` wie
   der Starter auf und liefert die Datei mit Inhaltstyp nach Signatur; SVG mit
   `Content-Security-Policy: sandbox`. Die PWA holt sie mit ihrem Token und zeigt sie aus dem
   Speicher. P115 Regel 1 („Symbole lokal beziehen“) bleibt gewahrt: fremde Adressen lädt niemand.

## Warum diese Grenzen

- **Ein Agent öffnet kein Fenster.** Alles, was ein Agent sieht oder schreibt, ist Daten (PRD §8.5).
  Ein Start am Rechner des Menschen wäre eine Handlung am Sitzungsplatz des Menschen. Die Policy
  der Hub-Routen entscheidet das zentral (`policyHook`, Vertrag `POLICY`); ein Test hält 403 fest.
- **Kein zweiter Weg zu einem Befehl.** Der Hub führt nichts aus, was eine Anfrage nennt. Die
  Kennung wählt einen Eintrag, den der Mensch selbst im Starter hat. Wer dort einen Eintrag mit
  schädlichem Befehl anlegt, kann ihn ohnehin anklicken.
- **Kein Zustand im Hub.** Lesen, Starten und Symbole schreiben nichts: kein Ereignis, keine
  Tabelle. Es gibt nichts, das K5 oder K7 betrifft. Der Start steht mit Kennung und Aufrufer im
  Protokoll des Hubs.

## Folgen

- Vertrag additiv: `DesktopApp`, `DesktopAppsState`, `DesktopAppStart`, `DESKTOP_APP_ID` und die
  zwei Policy-Operationen. Kein bestehendes Feld ändert Bedeutung.
- Am Handy geöffnet, erscheint das Fenster am Rechner des Hubs. Die Oberfläche sagt es vor dem
  Übernehmen und nach dem Start (PM125-5).
- Der Hub ohne Starter (Server, Container) meldet `unavailable`; die PWA bietet die Übernahme
  dann nicht (PM125-4).
- Einbetten fremder Seiten bleibt beim Bau der PWA ([#1713](https://github.com/securesight-ai/AncientVoid/issues/1713));
  für den Rechner des Hubs ersetzt der Start aus dem Starter das Einbetten.
- Tests: `apps/hub/test/features/apps/` (Auswertung, Einlesen, Routen, Policy), ab T125.4 die
  Geräteliste der PWA, ab T125.6 `e2e/specs/apps-starter.spec.ts`.
