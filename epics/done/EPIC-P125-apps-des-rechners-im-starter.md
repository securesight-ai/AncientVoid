# EPIC-P125 — Apps des Rechners wie im Starter: übernehmen und von AncientVoid starten

**Status:** abgeschlossen 2026-12-26 (Code + automatisierte Tests grün; live seit 25.12.2026, 20:35 CET mit `b8767b958`, Laufstand = Checkout = Bündel) — [ADR-0167](../docs/adr/0167-apps-des-rechners-starten.md) hat der Eigentümer am 26.12.2026 angenommen; die Sichtprüfung am Gerät ist nach P000 verschoben (T125.8 → T000.74) · **Phase:** P125 · **Dauer:** geplant 1–2 Entwicklungstage, ohne Messung geschätzt; tatsächlich ein Nachmittag bis T125.7 und ein Abend für T125.5 (ohne Messung) · **Tracker:** [#1775](https://github.com/securesight-ai/AncientVoid/issues/1775).
**Abhängigkeit:** [P115](EPIC-P115-apps-kommandozentrale.md) ist abgeschlossen (24.12.2026);
gebaut wird auf seiner Geräteliste der Apps (Regeln 1–4) und seinen Fensterwegen.
P123 (T123.8) und die Laufzeit-Freigabe zum Einbetten ([#1713](https://github.com/securesight-ai/AncientVoid/issues/1713))
bleiben eigene Punkte und berühren dieses Epic nicht.

Startcheck für die Planung (25.12.2026): Basis `main 0c41a3653`, offener PR nur
#1719 (Lern-Loop, ohne Bezug). Laufende Sessions: Evo-Modellwechsel und voidz,
beide außerhalb des App-Features. P125 als Nummer frei. Keine PRs übernommen.

Anlass ist der Auftrag des Nutzers vom 25.12.2026: „Die Apps müssen alle wie bei
Omarchy integrierbar sein.“ Gemessen am Rechner des Nutzers: Der Starter von
Omarchy führt dort 31 Web-Apps (Zeichnen, Notizen, Mail, Chat, Video …) und
weitere Programme; AncientVoid kannte bislang drei Vorlagen, verlangte jede
Adresse von Hand und öffnete einen Weblink in einem Tab statt im Fenster des
Starters.

## 1. Ziel

Ich öffne AncientVoid, am PC wie am Handy, und finde jede App wieder, die der
Starter von Omarchy kennt. Ich übernehme sie in einem Schritt in „Apps“. Ein
Tipp öffnet dasselbe Fenster wie ein Tipp im Starter: dasselbe Symbol, dieselbe
Umgebung, ein schon offenes Fenster kommt nach vorn. Nichts davon verlangt eine
Adresse, einen Bau der PWA oder ein Terminal.

## 2. Scope

| In | Out |
|---|---|
| Der Hub liest die Einträge des Starters mit dessen Regeln (Vorrang des Nutzers, ausgeblendete bleiben aus) | Eigene App-Verwaltung neben dem Starter; Installieren und Entfernen von Apps |
| Der Mensch startet einen Eintrag über den Hub, mit dem Aufruf des Starters | Freie Befehle oder Adressen aus der Anfrage: Die Anfrage trägt nur die Kennung |
| Neue Variante `desktop` in der Geräteliste; „Vom Starter übernehmen“ mit Suche, mehrere auf einmal | Geräteliste am Hub speichern oder zwischen Geräten teilen (Regel 2 von P115 bleibt) |
| Das Symbol aus dem Starter, vom Hub ausgeliefert | Fremde Symbol-Adressen, HTML, Skripte (Regel 1 von P115 bleibt) |
| Eine App am Handy öffnen: bleibt die Vorlage „Weblink“ | Einbetten beliebiger Fremd-Seiten ([#1713](https://github.com/securesight-ai/AncientVoid/issues/1713) bleibt offen); Fensternhalte in AncientVoid zeigen; Bildschirmübertragung |
| Starten durch den Menschen; Agenten-Tokens bleiben außen vor | Starten durch Agenten, Flotte, Bridge, Companion, Display |

## 3. Design-Details

### Was der Starter tut (gemessen an Omarchy auf dem Rechner des Nutzers)

Der Starter von Omarchy ist `services/AppLibrary.qml` der Shell. Zwei Dinge
übernimmt dieses Epic unverändert:

- **Einträge.** Verzeichnisse in dieser Reihenfolge: `~/.local/share/applications`,
  dann `applications` unter jedem `XDG_DATA_DIRS`-Verzeichnis, dann
  `~/.nix-profile/share/applications`. Die erste Fundstelle einer Kennung
  gewinnt; Kennung ist der Pfad ohne `.desktop`, `/` wird `-`. Ausgeblendet
  bleiben Einträge mit `Hidden` oder `NoDisplay`, Einträge, die `OnlyShowIn`
  oder `NotShowIn` für die laufende Sitzung nicht treffen, und die Kennungen
  aus `default/omarchy/launcher.hides` (40 Stück, Stand 25.12.2026).
- **Start.** `AppLibrary.launch`: ein Terminal-Eintrag läuft über
  `omarchy-launch-tui` mit dem Befehl ohne Feldcodes, jeder andere über
  `uwsm-app -- gtk-launch -- <kennung>.desktop`.

### Verbindliche Regeln für die Umsetzung

1. **Lesen.** Die Auswertung einer Starter-Datei ist eine reine Funktion
   (Name mit Sprachvariante nach `LC_ALL`/`LC_MESSAGES`/`LANG`, die
   Maskierungen der Spezifikation, nur `Type=Application`); das Einlesen der
   Verzeichnisse liegt hinter einem Port in `infrastructure/`. Vorrang,
   Ausblendung und Ordnung sind mit nachgebauten Verzeichnissen getestet.
2. **Starten.** `POST /api/apps/desktop/<kennung>/start` trägt nichts als die
   Kennung. Der Hub prüft sie gegen die eben gelesene Liste, nimmt Befehl und
   Argumente aus dem Eintrag und startet abgelöst ohne Shell. Die Kennung
   beginnt mit Buchstabe, Ziffer oder Klammer und führt davon abgesehen nur
   Leerzeichen, Punkt, Unterstrich, Bindestrich, Plus, At und Klammern, bis
   128 Zeichen — der Starter benennt Web-Apps nach ihrem Namen („Google
   Maps“). Pfad-Trenner, Steuerzeichen und ein führender Punkt oder
   Bindestrich sind ausgeschlossen.
   Fehlt `uwsm-app`, startet der Hub `gtk-launch` direkt; fehlt beides, meldet
   der Zustand `unavailable`. Jeder Start steht mit Kennung und Aufrufer im
   Protokoll des Hubs.
3. **Policy.** Zwei eigene Operationen im Vertrag (`packages/contracts`):
   `apps.read` für Mensch und Flotte, `apps.start` nur für den Menschen. Ein
   Agenten-Token liest und startet nichts (403). Damit wächst der Vertrag nur
   zusätzlich; [ADR-0167](../docs/adr/0167-apps-des-rechners-starten.md) hält
   das fest.
4. **Geräteliste.** Neue Variante `desktop` mit `desktopId`. Sie gilt beim
   Lesen, Schreiben und Vorschau nach Regel 2 von P115; die Zielprüfung aus
   Regel 3 greift nicht, denn die PWA lädt kein Ziel: Sie nennt nur die
   Kennung. Gleiche Kennung zweimal ist kein zweiter Eintrag.
5. **Symbole.** Der Hub löst `Icon=` wie der Starter auf (Index über die
   Icon-Verzeichnisse, SVG vor PNG, größte Größe) und liefert die Datei unter
   `GET /api/apps/desktop/<kennung>/icon`. Inhaltstyp nach Signatur der Datei,
   SVG mit `Content-Security-Policy: sandbox`. Die PWA holt das Symbol mit
   ihrem Token als Datei und zeigt es aus dem Speicher, nie als fremde Adresse.
6. **Zustand.** Lesen, Starten und Symbole erzeugen kein Ereignis und keinen
   Zustand im Hub: nichts ist wiederherzustellen (K5, K7 unverändert).

### Grenzen, die die Meldung sagt

Ein Tipp auf einen übernommenen Eintrag öffnet die App am Rechner des Hubs,
auch wenn der Tipp am Handy fällt. Das Formular sagt es vor dem Übernehmen, die
Meldung nach dem Start. Fehlt der Eintrag im Starter, nennt die Meldung es und
bietet „Entfernen“.

## 4. Aufgaben

Reihenfolge T125.1 → T125.2 → T125.3 → T125.4 → T125.5 → T125.6. T125.1 bis
T125.4, T125.6 und T125.7 liegen in #1776; T125.5 liegt in #1779.

### Klärungen aus der Umsetzung (25.12.2026)

- **Die Kennung eines Web-App-Eintrags enthält Leerzeichen.** Der Starter
  benennt seine Dateien nach dem App-Namen („Google Maps“). Eine Regel ohne
  Leerzeichen ließ sechs der 31 Web-Apps des Nutzers still weg; `DESKTOP_APP_ID`
  lässt sie jetzt zu und weist nur Pfad-Trenner, Steuerzeichen, führenden Punkt
  oder Bindestrich und Längen über 128 ab.
- **Die Spec bildet den Starter nach, nicht der Test-Hub.** Der E2E-Hub der
  Suite hat keine Stelle für eigene XDG-Verzeichnisse; `apps-starter.spec.ts`
  beantwortet Liste und Start deshalb selbst. Den echten Weg vom Hub zum
  Starter prüfen die Hub-Tests mit nachgebauten Verzeichnissen und Attrappen.
- **Der Tipp öffnet die Seite des Eintrags, und sie startet.** So steht das
  Ergebnis dort, wo der Mensch hingeschaut hat — auch am Handy —, und ein
  gescheiterter Start hat einen Ort für Grund und „Erneut öffnen“.
- **Ein fehlendes Symbol ist kein Fehler.** Der Hub antwortet 404, wenn der
  Starter zu einem Eintrag kein Symbol findet. In der PWA warf das einen
  unbehandelten Fehler; jetzt bleibt es beim Symbol der Liste, das die Art der
  App nennt — auch bei einem Netzfehler. Ein Symbol ist keine Meldung wert.
- **Das Symbolverzeichnis liest der Hub nebenher.** Der Starter durchsucht
  alle Icon-Verzeichnisse des Rechners (beim Nutzer rund 116.000 Dateien).
  Synchron gelesen, blockierte das den Hub; jetzt gilt es eine Minute, die
  Starter-Liste fünf Sekunden — nur für Liste und Symbole. Der Start liest
  jedes Mal frisch.
- **Eine ICO-Datei ist ein Symbol.** Am Rechner des Nutzers verweist
  „magic-keys“ per absolutem Pfad auf eine ICO-Datei. Der Starter reicht einen
  absoluten Pfad an seinen Bildlader, und der kennt ICO; die Typerkennung des
  Hubs kannte es nicht. Mit ICO liefern am Rechner des Nutzers 143 von 143
  Einträgen ein Bild.
- **Die Fensterkarte am Handy zeigt dasselbe Symbol.** Der Wechsler zeigte für
  einen Starter-Eintrag das Symbol der Liste, Menü und Einstellungen das aus
  dem Starter. Jetzt zeigt die Karte es in Kopf und Wasserzeichen auch.
- **Belegt am laufenden Hub (25.12.2026, 20:35 CET, `b8767b958`).** Der Start
  über den laufenden Hub mit einer sichtbaren Probe antwortete HTTP 200, und
  die Probe lief. Über den Weg der Route liefern 143 von 143 Einträgen ein Bild
  (93 SVG, 46 PNG, 3 JPEG, 1 ICO), die erste Anfrage in 337 ms. Im Browser im
  Handy-Format zeigt der Übernahme-Dialog 143 Zeilen mit 143 geladenen
  Symbolen; Einstellungen und Blatt „Mehr“ zeigen dieselben. Das echte Gerät
  bleibt P000 (T000.74).

- [x] **T125.1 ADR und Vertrag** (K5, K7) — #1776. ADR „Apps des Rechners
  starten“: was der Hub starten darf, warum nur der Mensch es verlangt und
  warum die Anfrage nur eine Kennung trägt. Vertrag `DesktopApp`,
  `DesktopAppsState`, `DesktopAppStart` in `packages/contracts/src/apps/`
  samt der zwei Policy-Operationen. → AC-P125-3
- [x] **T125.2 Der Hub liest den Starter** — #1776. Reine Auswertung, Port,
  Verzeichnisse nach XDG, `GET /api/apps/desktop`, Route-Inventar. Tests mit
  nachgebauten Verzeichnissen: Vorrang, Ausblendung, Sprachvariante.
  → AC-P125-1
- [x] **T125.3 Der Hub startet einen Eintrag** — #1776. Startweg wie der
  Starter, ohne Shell, abgelöst; Agent 403; unbekannte Kennung 404; ohne
  `gtk-launch` 501. → AC-P125-2, AC-P125-3, AC-P125-4, AC-P125-8
- [x] **T125.4 PWA: Variante, Übernahme, Start** — #1776. Lesen und Schreiben der
  Variante `desktop`; „Vom Starter übernehmen“ mit Suche; Tipp im Menü startet
  und meldet. Unit-Tests der Geräteliste. → AC-P125-5, AC-P125-6
- [x] **T125.5 Symbole aus dem Starter** — #1779. Index und Auslieferung im Hub,
  Anzeige in Menü, Formular, Übernahme-Dialog und Fensterkarte. → AC-P125-7
- [x] **T125.6 E2E mit nachgebildetem Starter** — #1776. Spec mit einem
  nachgebildeten Starter: Liste und Start antwortet sie selbst, kein Fenster
  geht auf. → AC-P125-5, AC-P125-6, AC-P125-8
- [x] **T125.7 Doku** — #1776. `docs/apps-einrichten.md`, Funktionsinventar,
  Guide.
- [ ] **T125.8 Sichtprüfung am Gerät** (K10) — verschoben nach P000 (T000.74)
  ([T000.74](EPIC-000-testsuite-fuer-menschen.md)); abgehakt wird nur dort.
  Fenster, Umgebung und „nach vorn“ am PC des Nutzers gegen den Starter.

## 5. Acceptance Criteria

- **AC-P125-1:** Wenn der Hub auf einem Rechner mit Starter-Einträgen läuft,
  dann muss `GET /api/apps/desktop` genau die Einträge liefern, die der Starter
  führt: erste Fundstelle gewinnt, ausgeblendete fehlen. Beweis: Unit-Tests der
  Auswertung und des Einlesens in `apps/hub/test/features/apps/`.
- **AC-P125-2:** Wenn ein Mensch einen Eintrag startet, dann muss der Hub
  denselben Aufruf absetzen wie `AppLibrary.launch` des Starters. Beweis:
  Integrationstest mit aufgezeichnetem Aufruf (Web-App, Programm, Terminal-Eintrag).
- **AC-P125-3:** Wenn ein Agenten-Token liest oder startet, dann muss der Hub
  403 melden und nichts starten. (← PM125-2) Beweis: Integrationstest.
- **AC-P125-4:** Wenn die Anfrage eine Kennung nennt, die der Starter nicht
  führt, dann muss 404 kommen und kein Prozess entstehen. (← PM125-3) Beweis:
  Integrationstest.
- **AC-P125-5:** Wenn ich unter Einstellungen → Apps „Vom Starter übernehmen“
  wähle, dann muss ich mehrere Einträge auf einmal übernehmen können und die
  Liste darf keine Kennung doppelt führen. Beweis:
  `e2e/specs/apps-starter.spec.ts`.
- **AC-P125-6:** Wenn ich einen übernommenen Eintrag unter „Apps“ antippe, dann
  muss die Anfrage den Start am Hub auslösen und AncientVoid muss „am Rechner
  des Hubs geöffnet“ melden; verweigert der Hub, dann muss die Meldung den Grund
  nennen. Beweis: Spec; das echte Fenster in P000 (T000.74).
- **AC-P125-7:** Wenn der Eintrag ein Symbol trägt, dann muss AncientVoid dieses
  Symbol zeigen. Beweis: Test der Auflösung und Spec.
- **AC-P125-8:** Wenn der Hub nicht starten kann, dann muss die Übernahme in den
  Einstellungen fehlen und ein Tipp auf einen vorhandenen Eintrag den Grund
  nennen. (← PM125-4) Beweis: Spec mit Hub ohne `gtk-launch`.

## 6. Premortem

1. **PM125-1 Vom Dienst gestartet fehlt die Sitzung.** Apps öffnen ohne Thema
   oder gar nicht, weil der Hub unter systemd läuft. ⇒ gleicher Aufruf wie im
   Starter (`uwsm-app`), Nachweis am Gerät (T000.74).
2. **PM125-2 Ein Agent startet Programme am Rechner des Menschen.** ⇒ eigene
   Policy-Operationen, nur der Mensch; 403 ist geprüft.
3. **PM125-3 Über die Kennung läuft ein beliebiger Befehl.** ⇒ enges Format,
   Abgleich gegen die gelesene Liste, Befehl nur aus dem Eintrag, kein Shell.
4. **PM125-4 Der Hub kann nicht starten.** ⇒ Zustand `unavailable` statt
   still; die Oberfläche bietet die Übernahme dann nicht.
5. **PM125-5 Am Handy öffnet ein Tipp ein Fenster am PC.** ⇒ Formular und
   Meldung sagen „am Rechner des Hubs“; am Handy bleibt der Weblink der Weg.
6. **PM125-6 Die Liste weicht vom Starter ab.** ⇒ dieselben Verzeichnisse,
   Reihenfolge und Ausblendungen; Abgleich am Rechner des Nutzers (T000.74).
7. **PM125-7 Planungsunsicherheit, kein Störfall:** Die Shell listet über
   Quickshell, dies hier über eine eigene Auswertung. Treten Abweichungen auf,
   ist das ein Fund gegen AC-P125-1, kein offener Entwurf.

## 7. Definition of Done

- [x] `verify` und `e2e-pr` auf dem Abschluss-PR grün — #1779: `verify` und
  `e2e-pr` in vier Teilen. Jeder neue Ablauf mit Spec in `e2e/specs/`; lokal
  gezielte Tests und `check:*`, kein `npm run gate` (Nutzerentscheid 16.11.2026).
- [x] `npm run check:architektur`, `check:arch`, `check:knip` grün; kein
  `node:*` in `domain/`, `application/`, `presentation/`.
- [x] ADR-0167 angenommen und vollständig umgesetzt — angenommen am 26.12.2026
  vom Eigentümer im Chat („Das ist in Ordnung, bitte erledige das entsprechend“);
  umgesetzt mit #1776 und #1779, live seit 25.12.2026, 20:35 CET.
- [x] Funktionsinventar und `docs/apps-einrichten.md` nachgezogen; „Vom
  Starter übernehmen“ ohne Umweg erreichbar.
- [x] Die Kette Lesen → Übernehmen → Start ist automatisiert belegt; das echte
  Fenster ist nach P000 (T000.74) delegiert.
- [x] Alle PRs mit Bezug zu #1775 — #1776 und #1779.
