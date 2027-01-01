# Funktionsinventar der PWA

**Art:** referenz

**Prüfung 2027-01-01:** EPIC-P131 T131.9 (Abschluss). G115 am echten Evo nachgesehen: Pool und Brücke sind
seit dem 29.12. ausgeliefert; während zwei gleichzeitiger Antworten zeigte die Seite je Modell Tempo in tok/s
aus den Zählern der Engine, Zeit seit dem ersten Stück und belegten Speicher
([Messlauf](messlauf/2027-01-01-p131-live-in-der-app.md)). Zwei Funde des Nachweises sind behoben
(BUG-0520, BUG-0521). Am Live-Hub zeigt die Seite die Modelle erst, wenn `inference.engines` den Eintrag
mit `kind: "pool"` trägt und der Hub neu gestartet ist (P000 T000.92).

**Prüfung 2026-12-29:** EPIC-P131 T131.8. Neu: G115 (die Modelle des Evo auf der Inferenz-Seite, je Modell
eine Quelle mit Zustand). Die Seite liest dafür nur das Vertragsfeld `pool` und die `features`, nie die
Engine-Art (ADR-0184); ein nicht geladenes Modell zeigt „verfügbar, nicht geladen“ mit Planwert. Der zugehörige
Pool und die Brücke (T131.5/T131.6) sind gebaut, aber **noch nicht am Evo ausgeliefert** — bis dahin zeigt die
Seite die Modelle nur, wenn die Brücke vor Ort den neuen Pfad `GET /v1/status` hat (T131.9, Evo-Fenster).

**Prüfung 2026-12-28:** EPIC-P110 T110.8 (Netz-Cockpit). Neu: G109. Die Seite steht am PC ab Werk nicht in
der Leiste (wie die anderen Werkzeuge seit Paket 1): Weg über die Suche oder nach dem Einblenden unter
Einstellungen → Sidebar; „Mehr → Netz“ meint am PC den eingeblendeten Eintrag.

**Prüfung 2026-12-28:** EPIC-P128 Paket 1. Neu: G94 (Sessions-Modal, ersetzt die Textliste hinter demselben Knopf) und G95
(Vorgabe der Seitenleiste). Swarms, Fabric, Medien, Analyse, Statistik, Release-Notes, Pentest und „Am PC eintippen“ stehen am
PC ab Werk nicht mehr in der Leiste: Weg über die Suche oder nach dem Einblenden unter Einstellungen → Sidebar. „PC: Leiste“
meint bei ihnen den eingeblendeten Eintrag. Am Handy ändert sich nichts. Keine Funktion entfällt. Paket 2 und 3: G96 (weitere
Bildschirme) und G97 (Hintergrund) sind neu. Paket 4: G98 bis G100 (Kürzel lernen, nächste Frage, Befehl sprechen) sind neu.
Paket 5: G101 bis G103 (Terminal, Dateieditor, Notizen) sind neu. Paket 6: G104 und G105 (Provider-Status, Automationen) sind neu.
Nachtrag: G106 (Formatter je Sprache) ist neu. G107 (Kopf der Übersicht einklappen) ist neu: Ansichten, Archiv, Gefunden und
Filter der Übersicht sowie die Kachelleiste sind ab Werk eingeklappt und liegen einen Schritt tiefer. Keine Funktion entfällt.
G108 (linken Rand automatisch ausblenden) ist neu und ab Werk aus.

**Prüfung 2026-12-27:** Chat-Fassade (P0003, ADR-0170). Neu: G101–G104. Die Chat-Sitzungen stehen
unverändert auch in der klassischen Übersicht; Datei-, Sprach- und Darstellungsfunktionen ohne
E2E stehen unten unter „Bekannte Lücken“.

**Prüfung 2026-12-27:** BUG-0479 und BUG-0480 (Main-Sync im Hub). Geändert: G75 — Einmischen
läuft auch auf wartenden Sessions mit fortbestehendem Worker, und ungesicherte Dateien, die der
Merge nicht berührt, halten ihn nicht mehr auf. Keine Funktion entfällt oder entsteht; der
Nachweis ohne E2E steht unten unter „Bekannte Lücken“.

**Prüfung 2026-12-26:** EPIC-P126 (Befehle aus dem Chat). Neu: S100 und S101.

**Prüfung 2026-12-25:** EPIC-P125 (Apps aus dem Starter). Neu: G92 und G93. Die Zeilen G88–G91
bleiben unverändert.

**Prüfung 2026-12-23:** Drift-Review (105 von 100 Commits in `apps/pwa/src/`). Seit der letzten
Berührung zwei Nutzerbefunde: BUG-0443 (Bilder in Chat-Antworten werden als Bild gezeigt statt
als Text und Dateilink) und BUG-0444 (der Falt-Balken über dem Composer heißt auf Berührung
44 px hoch und trägt seinen Namen — vorher nur `▴` zwischen 👁 und ✕). Zeile S30 ist darauf
angepasst; der Inventar-Spec läuft unverändert, es entfällt und entsteht keine Funktion. Die
Bild-Darstellung selbst ist durch `apps/pwa/test/shared/markdown.test.ts` (Unit) belegt und
steht bewusst nicht als `inventar`-Zeile hier — dieser Nachweis nimmt nur E2E-Specs an (siehe
„Bekannte Lücken“).

**Prüfung 2026-12-23:** Drift-Review (101 von 100 Commits in `apps/pwa/src/`, gezählt auf dem Merge-Stand von
#1711). Seit der letzten Berührung: der Umbau aus EPIC-P112 (T112.145–T112.147: Port-Typen und Hooks, ohne
Funktionsänderung), „Mehr“ ohne Sessions-Knopf (Nutzerentscheid 21.12.2026; keine Zeile betroffen), Kosten statt
Kontingent in der Statuszeile, EPIC-P122 (Auswahlen über dem Eingabefeld), BUG-0443 (Bild im Chat) und
EPIC-P115 T115.2–T115.4 (Apps). Neu: G88–G90 und S93. Geändert: S20 und S88; T115.7 ergänzt G88 (Klartext nur zu diesem
Rechner). Zwei Nachweise ohne E2E stehen
unten unter „Bekannte Lücken“.

**Stand:** 2026-12-31 (G75 angepasst; S99 ergänzt; P43-Basis, P43.5-Abschluss integriert; S27/S29 nach Nutzerentscheidung vom 21.11.2026 entfallen — „nehmen zu viel Platz weg und lenken ab“; S79 kehrt am selben Tag als Ablage-Sprachnachricht zurück; G79 ergänzt (EPIC-P61 T61.10); G80 ergänzt (EPIC-P75); G81 ergänzt (EPIC-P80); S83/G82 ergänzt (EPIC-P90); S84/S85 ergänzt (Nutzerwunsch 28.11.2026 — Kopf kürzen/ausklappen, Eingabe leeren); S82 um Link-Policy/Visualizer-Registry (EPIC-P85) ergänzt; S88 ergänzt (Nutzerwunsch 2026-12-03 — Dateipfade im Chat klickbar, Antwort klappt nicht ungerendert auf); G88–G90 ergänzt (EPIC-P115 T115.2–T115.4); S93 ergänzt (EPIC-P122); S20 um die Kostenanzeige, S88 um Bilder im Chat (BUG-0443) ergänzt; G88 um Obsidian ergänzt, G91 neu (EPIC-P115 T115.5); S71 und S92 um Herkunft, Name, Laufzeit und Ende ergänzt (EPIC-P123 T123.7); S94–S96 ergänzt (EPIC-P123 T123.5); G94/G95 ergänzt (EPIC-P128); G96–G100 ergänzt (EPIC-P128); G109 ergänzt (EPIC-P110 T110.8); G110–G114 ergänzt (P0003 / ADR-0170)) · **Zweck:** Leitplanke E10 — beim Umbau der Oberfläche
geht keine Funktion verloren. · **Gate:** [`e2e/specs/funktionsinventar.spec.ts`](../e2e/specs/funktionsinventar.spec.ts)

Jede Zeile ist eine Funktion, die ein Mensch in der PWA erreichen kann. Die letzte Spalte
nennt den Nachweis:

- Für jeden Weg mit `inventar` prüft [das Demo-Inventar](../e2e/specs/demo-inventory.spec.ts)
  den Zusatz vor dem Nachweis. `demo:ok` verlangt denselben Weg im gebauten Bündel.
  `demo:nicht-verfügbar` verlangt einen konkreten Grund. Eigene Szenarien mit
  `spec:` bleiben bei ihrer jeweiligen Prüfung.
- `inventar` — der Inventar-Spec erreicht die Funktion über den hier beschriebenen Weg, am
  Handy (412 px), am Tablet (800 px) und am PC (1280 px). Der Spec prüft, dass Dokument und
  Spec dieselben IDs führen.
- `spec:<datei>` — die Funktion braucht einen besonderen Zustand (laufender Zug, Freigabe,
  zweites Gerät …) und ist in diesem bestehenden Spec belegt. Der Inventar-Spec prüft, dass
  die Datei existiert. Mehrere Specs als Nachweis einer Funktion: `spec:a.spec.ts, b.spec.ts`
  (jede muss existieren).

**Beta** in der Funktionsspalte (Nutzerauftrag 23.12.2026): Die Funktion ist unfertig — gebaut und
testet, aber nicht abgenommen oder mit bekanntem Schwachpunkt. Sie trägt in der PWA an ihrem Einstieg ein
sichtbares Schild mit Grund ([beta-kennzeichnung.spec.ts](../e2e/specs/beta-kennzeichnung.spec.ts)); niemand
soll mit gesichertem Ergebnis rechnen. Betroffen: G51 und G67 (Swarm — in der Messreihe vom 23.12.2026
war dasselbe Modell allein zuverlässiger und sparsamer,
[EPIC-P117](../epics/EPIC-P117-multi-modell-sessions.md) T117.17), S49 (Einmalwahl), S89 und S90
(EPIC-P117: Menschenabnahme offen, BUG-0486 und BUG-0446).

**Regeln.** Ein Umbau ändert Weg, Zeile und Spec-Eintrag im selben Commit. Eine Zeile entfällt
nur mit dokumentierter Nutzerentscheidung (Datum, Wortlaut in der Zeile). Obergrenze für
`inventar`-Zeilen: höchstens drei Interaktionen ab Start oder ab geöffneter Session; der Spec
zählt mit. Wo heute mehr nötig sind, steht die Zahl in der Zeile und die Zielaufgabe behebt es.

Wo eine Funktion nach P43 hingehört, steht im
[Design-Review §5](2026-11-10_ux-next-level-designreview.md); die Spalte „Ziel“ nennt die
Aufgabe, die den Weg ändert („—“: bleibt).

## Global

Ausgangspunkt „Start“ ist die Übersicht (`#/`). Am PC steht das Dock in der Listenspalte, die
Werkzeugseiten füllen die Detailspalte.

| ID | Funktion | Weg heute | Ziel | Nachweis |
|---|---|---|---|---|
| G01 | Start (Übersicht) | Dock „Start“ | — · demo:ok | inventar |
| G02 | Neue Session | Dock-Haupttaste „＋“ | — · demo:ok | inventar |
| G04 | Entdeckt (gefundene Sessions) | Start → Chip „Gefunden“ rechts vom Archiv-Button | T43.3 · demo:nicht-verfügbar Die Aufnahme enthält keine Sitzungssuche auf dem Host. | inventar |
| G05 | Medien | Dock „Mehr“ → „Medien“; PC: Leiste | — · demo:ok | inventar |
| G06 | Swarms | Dock „Mehr“ → „Swarms“; PC: Leiste | Nutzerentscheid 21.12.2026 · demo:ok | inventar |
| G07 | Notizen | Dock „Mehr“ → „Notizen“; PC: Leiste | — · demo:ok | inventar |
| G08 | Automationen | Dock „Mehr“ → „Automationen“; PC: Leiste | Nutzerentscheid 21.12.2026 · demo:ok | inventar |
| G09 | Einstellungen: Darstellung (Erscheinungsbild, Akzent, Größe) | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G10 | Einstellungen: Schrift | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G11 | Einstellungen: Vorschau | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G12 | Einstellungen: Benachrichtigungen | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G13 | Einstellungen: Geräte | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G14 | Einstellungen: Flotte | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G15 | Einstellungen: Dienste | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G16 | Einstellungen: Sicherheit & Verbindung | Dock „Mehr“ → „Einstellungen“; PC: Leiste | — · demo:ok | inventar |
| G17 | Helles Erscheinungsbild | „Mehr“ → Einstellungen → „Hell“ | — · demo:ok | inventar |
| G18 | PC-Eingabe (Am PC eintippen) | „Mehr“ → Einstellungen → „PC-Eingabe“ | — · demo:nicht-verfügbar Die Aufnahme für die PC-Eingabe liefert HTTP 404. | inventar |
| G19 | Freigaben-Seite | Deeplink `#/freigaben` | T43.3 · demo:ok | inventar |
| G20 | Provider-Status | Nyx → Provider-Status | T43.3 · demo:ok | inventar |
| G21 | Benachrichtigungen | Glocke | — · demo:ok | inventar |
| G21a | Glocken-Glow nach Dringlichkeit (rot Fehler, gelb offene Frage, grün Lauf beendet; statisch bei reduzierter Bewegung) | Glocke, sobald offen/ungelesen | P64 | spec:notifications-glow.spec.ts |
| G21b | Glocke am PC im Kopf der Übersichtsliste (zugeklappt/Handy: Fenstereck), Panel hängt an der Glocke — nie mittig | Kopf der Listenspalte bzw. Fenstereck | P64 | spec:notifications.spec.ts |
| G22 | Auftrag in Worten | Lupe in der Kopfzeile | T43.6 · demo:ok | inventar |
| G23 | Auftrag in Worten per Tastatur (nur PC) | Strg+K | T43.6 · demo:ok | inventar |
| G24 | Umschalter Projekte | Start → „Projekte“ | — · demo:nicht-verfügbar Die Projektliste der Demo ist leer. | inventar |
| G25 | Umschalter Hosts | Start → „Hosts“ | — · demo:ok | inventar |
| G26 | Archiv | Start → Chip „Archiv“; wird das Archiv leer (letztes Stück gelöscht oder zurückgeholt), zeigt die Übersicht wieder die aktiven Sessions | T43.3, Nutzerentscheid 21.12.2026 · demo:ok | inventar |
| G27 | Sessions filtern (ab fünf Sessions) | Start → Filterfeld | T43.3 · demo:nicht-verfügbar Der Filter erscheint erst ab fünf Sessions, die Demo hat vier. | inventar |
| G28 | Session öffnen | Start → Karte | — · demo:ok | inventar |
| G29 | Karte: Repo-Graph | Start → Symbol an der Karte (Maus: beim Überfahren) oder „⋯“ → „Repo-Graph“ | T43.3 · demo:ok | inventar |
| G30 | Karte: Anheften und Lösen | Start → „Anheften“ an der Karte (Maus: beim Überfahren) oder „⋯“ → „Anheften“ | T43.3 · demo:nicht-verfügbar Die Demo speichert keine angehefteten Sessions. | inventar |
| G31 | Karte: Archivieren, Zurückholen, direktes Löschen nach Bestätigung | Start → „Archivieren“/„Löschen“; Archiv → „Zurückholen“/„Löschen“ — an der Karte beim Überfahren/langem Drücken oder über „⋯“ | T43.3 · demo:nicht-verfügbar Die Demo schreibt keine Änderungen ins Archiv. | inventar |
| G32 | Verbindungsanzeige | Kopfzeile, immer sichtbar | T43.2 · demo:ok | inventar |
| G33 | Marke führt zur Übersicht | Kopfzeile „AncientVoid“ | — · demo:ok | inventar |
| G34 | Banner „Freigabe wartet“ führt zur Freigaben-Seite | Start, bei offener Freigabe | T43.3 | spec:workspace.spec.ts |
| G35 | Freigabe entscheiden (Erlauben/Ablehnen, Begründung, Passkey) | Freigaben-Seite bzw. Session | T43.3 | spec:harness.spec.ts |
| G36 | Abzeichen „eigenes Fenster“ holt das Fenster nach vorn (nur PC) | Karte in der Liste | — | spec:windows.spec.ts |
| G37 | Filter „nur wartende“/„nur aktive“ und sein Chip | Auftrag in Worten | — | spec:commands.spec.ts |
| G38 | Zuletzt bearbeitete Session ist markiert | Start | — | spec:navigation-desktop.spec.ts |
| G39 | Fehlerkarte „Erneut versuchen“, Offline-Stand | Start, ohne Verbindung | — | spec:qol.spec.ts |
| G40 | Anmeldung mit Geräte-Token | erster Start | — | spec:auth.spec.ts |
| G41 | Teilen aus einer anderen App füllt „Neue Session“ | Teilen-Menü des Systems | — | spec:share-target.spec.ts |
| G42 | Push einschalten und testen | Einstellungen → Benachrichtigungen | — | spec:push.spec.ts |
| G43 | Akzentfarbe wählen (mit Ähnlichkeitswarnung) | Einstellungen → Darstellung | T43.1 | spec:accent-color.spec.ts |
| G44 | Schrift und Schriftgröße wählen | Einstellungen → Schrift | T43.1 | spec:appearance-font.spec.ts |
| G45 | Neue Session: Projekt (Git-Worktrees als Varianten unter ihrem Haupt-Checkout, mit Branch und Kennzeichnung), Pfad, Adapter, Modell (bei passendem Katalog auch nach Aufgabe), Loop, Arbeitsort | Neue Session | — | spec:session.spec.ts, projektauswahl-worktrees.spec.ts |
| G46 | Eigene Modelle | Neue Session → Modell | — | spec:custom-models.spec.ts |
| G47 | Loops starten | Neue Session → Loop | — | spec:loops.spec.ts |
| G48 | Factory-Lauf | Neue Session → Loop „Factory“ | — | spec:factory.spec.ts |
| G49 | Gefundene Session übernehmen oder beobachten | Entdeckt | — | spec:discovery.spec.ts |
| G50 | Video analysieren und in Session verwenden | Analyse (bis #775: Medien) | — | spec:media.spec.ts |
| G51 | **Beta:** Swarms in drei Schritten anlegen, Phasen verfolgen und Rückfragen beantworten; ohne Koordinator mit Workflow oder Learning-Loop, Harness und Modell je Phase, Skill oder Aufgabe festlegen | Swarms | — | spec:swarm.spec.ts |
| G52 | Notiz anlegen, lesen, bearbeiten | Notizen | — | spec:vault.spec.ts |
| G53 | Automation in drei Schritten anlegen, Tagesvorschau, pausieren, jetzt senden | Automationen | — | spec:automations.spec.ts |
| G54 | Flotte: Sessions anderer Hosts | Start bzw. Hosts | — | spec:fleet.spec.ts |
| G55 | Projekt im Dateibaum öffnen | Start → Projekte → Karte | — | spec:project-explorer.spec.ts |
| G56 | Oberflächengröße (Strg +/−/0, Strg+Rad) | Tastatur bzw. Einstellungen | — | spec:oberflaeche.spec.ts |
| G57 | Querformat am Handy: Drehen baut um (Liste links, Laufleiste aus, Chat bleibt Leshöhe) | Gerät drehen | BUG-0053, BUG-0181 | spec:querformat.spec.ts |
| G58 | Neue Session: Skill oder Agent wählen | Neue Session → „+ Skill/Agent“ | — · demo:nicht-verfügbar OpenCode ist im Demo-Adapterkatalog nicht auswählbar. | inventar |
| G59 | Provider-Status über „Mehr“ (Handy; Tablet direkt im Dock) | Dock „Mehr“ → „Provider-Status“; ab 700 px direkter Dock-Eintrag | — · demo:ok | inventar |
| G60 | Suchen im Kopf (öffnet das Befehlsfeld) | Lupe in der Kopfzeile | T43.6 · demo:ok | inventar |
| G61 | Freigabe auf der Karte entscheiden (Erlauben/Ablehnen) | Start → Karte unter „Du bist dran“ | — | spec:start-warteschlange.spec.ts |
| G62 | „Ruhig“ auf- und zuklappen | Start → Gruppenkopf „Ruhig“ | — | spec:start-warteschlange.spec.ts |
| G63 | Alle Freigaben zeigen | Start → „Du bist dran“ → „alle zeigen“ | — | spec:start-warteschlange.spec.ts |
| G64 | Schnellsuche: Springen zu Sessions, Projekten, Dateien, Werkzeugen, Befehlen | Strg+K bzw. Dock „Suchen“ → Treffer. **Bewusste Grenze (P51 T51.11):** tiefe Sprungziele unterhalb der Werkzeug-/Session-Ebene (z. B. einzelne Notizen, Graph/Galaxie einer Session, Host-Detail) sind absichtlich nicht eigene Schnellsuche-Treffer — sie liegen einen Sprung + einen Tap entfernt (Werkzeug/Session → Tab), eine zweite Navigationsschicht wäre Doppelstruktur; Vault-Suche bleibt minimal (ADR-0063) | T43.6 + P51 T51.11 | spec:schnellsuche.spec.ts |
| G65 | Nyx: Gesamtzustand in der Kopfzeile; Blatt mit allen wartenden Freigaben und Fragen (Vorauswahl, Ja/Nein mit einem Tipp, Begründung/Passkey → Session); am PC auch als eigenes Fenster | Kopfzeile → Nyx | T43.8 | spec:nyx-blatt.spec.ts |
| G66 | Echtes Live-Streaming: Teiltexte erscheinen im Chat, bevor der Block eintrifft — die Antwort als „antwortet“-Blase, das Denken als Denk-Notiz wie jede andere (BUG-0195); der Block rückt beim Eintreffen ein (kein Nacherzählen fertiger Bloecke) | Sitzung → Chat | BUG-0178, ADR-0083, BUG-0195 | spec:live-streaming.spec.ts |
| G67 | **Beta:** Swarm-Detail: Aufgabenkarte mit Koordinator, Abhängigkeiten und Status, Karten je Worker-Task (Adapter/Modell, Versuch, Fortschritt, Session-Link, Ergebnis-Vorschau), Rückfragen als Karten mit Stopp, Offline-Stand mit Zeitstempel | Swarms → Swarm | P60/P83 | spec:swarm.spec.ts |
| G68 | Quellenchips: Code-Befund, Review-Notiz, Browser-Element, CI-Befund als sichtbare Quelle im Composer — Vorschau zeigt den `<quellen>`-Block, der beim bewussten Absenden mitgeht (kein Auto-Send, K5-gekappt) | Befund „In den Composer“ → Composer der Session | P43.5 T43.5-1 | spec:quellenchips.spec.ts |
| G69 | Quellen und eigene Statusnotizen in der Schnellsuche; Tastatur-/Touch-Sprung bewahrt Entwurf und Verbindung | Suchen → Quelle/Statusnotiz | P43.5 T43.5-2 | spec:quellenchips.spec.ts |
| G70 | Versionierte lokale Darstellungs-Presets: Dichte, Chatbreite, getrennte Codegröße, Kontrastprüfung, Rasterbild, Import/Export/Reset | Einstellungen → Darstellungs- und Layout-Presets | P43.5 T43.5-3 | spec:appearance-presets.spec.ts |
| G71 | Benannte Geräte-Layouts mit Kachelgrößen und erreichbaren Fenstern; Browser-Fenster-Preset Handy | Einstellungen → Darstellungs- und Layout-Presets | P43.5 T43.5-4 | spec:appearance-presets.spec.ts |
| G72 | Metrik-Seite: Auslastung des lokalen KI-Servers — jede Zahl mit Quelle und Alter, „nicht gemeldet“ ≠ 0, Offline behält letzte Daten | Dock „Mehr“ → „Metrik“ | P59 | spec:ki-server-metriken.spec.ts |
| G73 | Terminal: Shell auf Allowlist-Zielen (SSH-Alias oder Hub-Host), herdr aus PATH als Ziel (TUI im dimensionierten PTY), Live-Resize, Tastenleiste im Termux-Muster (Pfeile, Esc/Tab, Sticky Ctrl/Alt), tastaturfest über der Bildschirmtastatur | Dock „Terminal“; PC: Leiste | ADR-0087, Nutzerentscheid 21.12.2026 | spec:terminal.spec.ts |
| G74 | Töne: Master, Kategorien an/aus, Variante und Lautstärke mit Vorschau, Panel-Knopf stumm/laut | Einstellungen → Töne | EPIC-P65 | spec:sounds.spec.ts |
| G75 | Main-Sync: neue Sessions starten auf origin/Hauptbranch (Fetch mit hartem Timeout, Fallback + sichtbares Event); laufende Prüfung je Projekt mit Modi melden/fragen/automatisch; Session-Hinweis „N hinter main“ mit Prüfen/Einmischen im ⋯-Menü (Einmischen auch auf wartenden Sessions mit fortbestehendem Worker; was der Merge nicht berührt, bleibt ungesichert liegen); Benachrichtigung mit Aktionsknopf | Einstellungen → Main-Synchronisation · Session ⋯-Menü · `hubctl main-sync` | EPIC-P67 / ADR-0088 · BUG-0479 · BUG-0480 | spec:main-sync-session.spec.ts |
| G76 | Release-Notes: pro PR Was (Commits, Dateien, ±Zeilen) und Warum (PR-Beschreibung) aus dem lokalen Git-Verlauf; Subjects ohne Notation bleiben roh sichtbar | Dock „Mehr“ → „Release-Notes“; PC: Leiste | — | spec:release-notes.spec.ts |
| G77 | Wissensquellen: MCP-Wissensserver (z. B. Librarian) anbinden — Adresse, Anmeldung Bearer/eigener Header/keine, Token write-only; Prüfen mit sichtbarem Status je Quelle; durchsuchen und Treffer lesen (fremder Text, keine Anweisung) | Einstellungen → Wissensquellen | EPIC-P74 / ADR-0096 | spec:knowledge-sources.spec.ts |
| G78 | Token-Tempo der Inferenz-Engines: Decode/Vorbehandlung/Zeit-bis-1.-Token, Verteilungen nur bei Engines mit Einzel-Requests, Gegenwert-Engines erklären sich, Ausfall bleibt sichtbar | Statistik → Inferenz | EPIC-P79 / ADR-0125 | spec:inference-tempo.spec.ts |
| G79 | Oberflächensprache umschalten (Deutsch/English); Sprache bleibt über Reload und Offline erhalten | Einstellungen → Sprache | EPIC-P61 / ADR-0101 | spec:i18n-language.spec.ts |
| G80 | Sprachausgabe: Assistant-Antworten und offene Fragen per Knopf vorlesen (Hub-Proxy zum lokalen TTS-Dienst, Sprache/Tempo/Timeout in den Einstellungen, Hörprobe, sichtbare Kürzung am Text-Cap, ohne Dienst aus mit Grund) | Session → Vorlesen-Knopf · Einstellungen → Sprachausgabe | EPIC-P75 / ADR-0097 | spec:tts.spec.ts |
| G81 | Pentest-Seite: Backend-Status sichtbar; gelistetes Ziel mit Profil und Werkzeug scannen; Funde und Rohoutput aus der Antwort; Verlauf aus dem Hub-Journal; Ziel außerhalb der Allowliste bricht sichtbar ab; ohne Backend erklärt die Seite die Lage | Dock „Mehr“ → „Pentest“ | EPIC-P80 / ADR-0118 | spec:pentest-seite.spec.ts |
| G82 | Evaluation je Repo: Serien nach Repository getrennt; A/B-Vergleich (Kontext-, Skill-, Hook-, Guardrail-, Regeländerung) mit Befund je Aufgabe (verbessert/verschlechtert/kein Mehrwert/Evidenz fehlt), Prüfwerten beider Arme, Laufbeleg-Links und konkretem nächsten Prüfschritt; registrierte Messprotokolle starten direkt von der Seite, Laufzustand und Abbrüche bleiben sichtbar; ein Repo ohne Korpus nennt den fehlenden Vorbereitungsschritt | Statistik → Evaluation: Repository wählen, ggf. „Vergleich starten“ | EPIC-P90 / ADR-0126 (Nachtrag P90) | spec:evaluation.spec.ts |
| G83 | Zugänge: Pfad der Zugangsdatei mit Kopieren, hinterlegte Namen, Dateiprobleme, offene Hinweise, Funde der Rechner-Überwachung mit Rechte-/Passphrase-Warnung, „Jetzt prüfen“; Grenze der Stufe sichtbar; mit Vermittler dessen Pfade, Regeln mit Bereitschaft, noch nicht umgezogene Namen, Ausfall und docker-Warnung; nie ein Wert. Zugang anlegen: „Formular öffnen“ ohne Vorschlag — nur, wenn die Eingabe-Origin antwortet; sonst steht ihr Zustand da (nicht eingerichtet, mit dem Einrichtungsbefehl; oder eingerichtet und still, mit dem, was zu prüfen ist) und der Weg über den Editor; offene und kürzlich entschiedene Vorschläge mit „Anzeigen“. Eingaben mit Geheimnis werden angehalten („Trotzdem senden“) | Einstellungen → „Zugänge“; Meldung in der Glocke führt dorthin | EPIC-P97 / ADR-0137, ADR-0139; EPIC-P124 / ADR-0166 | spec:zugaenge-hinweis.spec.ts, zugaenge-editor-hinweis.spec.ts |
| G84 | Dark Fabric: Projektliste mit Phase/Topologie/Blockern; Detail mit DAG, Budget (Laufzeit/Reserve), Evidence-Zählern, Capture/Sync-Status; Soft-Stop, Resume und Cancel mit Bestätigung; LoopPanel der Session unverändert | Dock „Mehr“ → „Fabric“; PC: Leiste | EPIC-P96 / ADR-0143, Nutzerentscheid 21.12.2026 | spec:fabric.spec.ts |
| G85 | Analyse: Fähigkeits-Chips der Medien-Analyse (Transkript, Zusammenfassung …) — seit #775 eine eigene Seite neben dem Medien-Hub, der die Registry-Reiter führt | Dock „Mehr“ → „Analyse“; PC: Leiste | EPIC-P104 / ADR-0147 · demo:nicht-verfügbar Die Aufnahme enthält keine Analysefähigkeiten. | inventar |
| G86 | Sitzungsregeln: Wortlaut und Schalter des Betreibers lesen (To-do-Liste und Learning-Loop gelten immer); Fortschrittsdatei je Projekt führen (Dateiname, ein/aus; ein ungültiger Name bleibt im Gerät) | Einstellungen → Sitzungsregeln | EPIC-P114 / ADR-0153 | spec:session-rules-settings.spec.ts |
| G87 | Skill-Vorschlag je Projekt: wiederkehrende Befehlsfolge mit Häufigkeit und Sessions in der Projektkarte; Ansehen, Anlegen (öffnet Neue Session mit vorbereitetem Auftrag, schreibt keine Datei), Nicht mehr vorschlagen; höchstens eine neue Karte je Projekt und Tag | Übersicht → Projekte → Karte im Projekt | EPIC-P114 | spec:skill-suggestions.spec.ts |
| G88 | Einstellungen: Apps — Eintrag anlegen (Weblink, eingebettetes Excalidraw oder Obsidian), ändern, ordnen, ausblenden, entfernen; die Liste gilt für diesen Browser, beschädigte Einträge werden gemeldet; Einbetten nur für beim Bau freigegebene Ursprünge (HTTPS, oder Klartext zu `127.0.0.1`, `localhost`, `[::1]`), nie in den Hub; ist die App gerade offen, fragen Entfernen und Zielwechsel nach | Dock „Mehr“ → „Einstellungen“ → „Apps“; PC: Leiste | EPIC-P115 T115.2, T115.4, T115.5, T115.7 | spec:apps-settings.spec.ts, apps-window.spec.ts, apps-obsidian.spec.ts |
| G89 | Apps öffnen: Bereich „Apps“ im Menü aus der Geräteliste (am PC in der Leiste, am Handy im Blatt „Mehr“; ohne sichtbare Apps gibt es ihn nicht); Seite `#/apps/<uuid>` trägt Eingebettete im Rahmen (die Seite erfährt die Adresse von AncientVoid nicht), Weblinks öffnen erst nach dem Klick; verweigert die Seite den Rahmen oder ist das Ziel nicht freigegeben, lädt nichts und „Extern öffnen“ ist sofort da; ein Ziel in der Adresse öffnet keine Seite | Dock „Mehr“ → „Apps“ → Eintrag; PC: Leiste „Apps“ | EPIC-P115 T115.3 | spec:apps-embed.spec.ts |
| G90 | Eingebettete App im eigenen Fenster (nur PC): die Quelle — Karte oder Seite — bleibt und fragt; „Hier weiter, Fenster schließen“ liest den Stand neu ein, „Im Fenster weiter, diese Ansicht schließen“ gibt die Quelle frei; ein zweiter Klick holt das offene Fenster nach vorn, ein blockiertes Fenster wird gemeldet; am Handy ist jede App-Seite ihr eigenes Fenster mit Namen im Wechsler, der Knopf öffnet die App in einem neuen Tab | Kopf der App-Seite → „In eigenes Fenster öffnen“ | EPIC-P115 T115.4 | spec:apps-window.spec.ts |
| G91 | Notiz in Obsidian öffnen: ein Obsidian-Eintrag mit Zuordnung zu einem Notizen-Ordner gibt jeder Notiz dieses Ordners den Link „In Obsidian öffnen“; der Menüeintrag öffnet nur den Vault. Die Zuordnung gilt für dieses Gerät — ohne sie bleibt es bei der Notiz, und es startet nichts an einem anderen Gerät | Notizen → Notiz → „In Obsidian öffnen“; Dock „Mehr“ → „Apps“ → Obsidian-Eintrag | EPIC-P115 T115.5 | spec:apps-obsidian.spec.ts |
| G92 | Apps aus dem Starter übernehmen: „Vom Starter übernehmen“ führt die Einträge, die der Starter am Rechner des Hubs kennt (Web-App, Programm, Terminal; alphabetisch, ausgeblendete fehlen), mit Suche und ihrem Symbol aus dem Starter; mehrere auf einmal, eine Kennung nur einmal, schon übernommene bleiben; ohne Starter am Rechner des Hubs sagt der Dialog es und bietet nichts an | Einstellungen → „Apps“ → „Vom Starter übernehmen“ | EPIC-P125 / ADR-0167 | spec:apps-starter.spec.ts |
| G93 | Starter-Eintrag öffnen: ein Tipp unter „Apps“ startet die App am Rechner des Hubs mit dem Aufruf des Starters — einmal je Besuch; die Seite sagt es, nennt bei Scheitern den Grund und bietet „Erneut öffnen“; fehlt der Eintrag im Starter, „Eintrag entfernen“. Das Symbol ist das aus dem Starter, vom Hub als Datei geliefert; ohne bleibt das der Liste. Nur der Mensch: ein Agenten-Token liest und startet nicht (403) | Dock „Mehr“ → „Apps“; PC: Leiste „Apps“; Seite `#/apps/<uuid>` | EPIC-P125 / ADR-0167 | spec:apps-starter.spec.ts |
| G94 | Sessions-Modal: alle Karten im Raster, Filter nach Titel, Projekt, PR und Agent, Zustände, Archiv; öffnet im zuletzt gewählten Fenster, eine offene Session tauscht den Platz | PC/Tablet: Leiste → „Sessions“ | EPIC-P128 | spec:sessions-modal.spec.ts |
| G95 | Seitenleiste ordnen, ein- und ausblenden, zurücksetzen; angepasste ältere Stände bleiben | Einstellungen → Sidebar | EPIC-P128 | spec:seitenmenue.spec.ts |
| G96 | Weiterer Bildschirm: volle App in einem weiteren Browserfenster, Sessions tauschen und verschieben, geschlossene wieder öffnen (ab 1280 px) | Leistenfuß „Weiterer Bildschirm“, Kachelleiste „Auf Bildschirm …“, Schnellsuche | EPIC-P128 | spec:bildschirme.spec.ts |
| G97 | Würfel und Farbverlauf im Hintergrund einzeln ein- und ausschalten | Einstellungen → Darstellung | EPIC-P128 | spec:backdrop.spec.ts |
| G98 | Kürzel lernen: kurzer Hinweis von unten, Lernstand mit Vergessen, Übungsblatt, Kürzel an Knöpfen (aus, Alt halten, immer) | Klick auf Knöpfe mit Kürzel, `?`, Einstellungen → Tastatur und Sprache | EPIC-P128 | spec:kuerzel-lernen.spec.ts |
| G99 | Zur nächsten offenen Frage und ins Antwortfeld springen, Fragen ohne Maus beantworten | Alt+J, Alt+A, Freigabe-Hinweis der Übersicht | EPIC-P128 | spec:kuerzel-lernen.spec.ts |
| G100 | Befehl sprechen: Lesendes sofort, Schreibendes nach Enter, Freigaben nie | Alt+B, Mikrofon in der Befehlsleiste | EPIC-P128 | spec:kuerzel-lernen.spec.ts |
| G101 | Terminal: Verlauf als markierbarer Text, bestätigtes Kopieren, Ort der Shell, mehrere Zeilen erst nach Prüfung einfügen, Dateien daneben öffnen | Terminal → „Als Text“, „Einfügen“, „Dateien“ | EPIC-P128 | spec:terminal-eingabe.spec.ts |
| G102 | Textdatei bearbeiten mit Pfad, Kodierung, Zeilenenden, Einrückung und Änderungsansicht; nach fremder Änderung zwischen beiden Fassungen wählen, Entwurf übersteht Neuladen; „Formatieren“ mit Vorschau, Syntaxprüfung für JSON und Python beim Speichern | Dateibaum → Datei → „Bearbeiten“ | EPIC-P128 | spec:file-viewers.spec.ts |
| G103 | Notizen als Sammlung mit Kopf, Index und Blatt, dazu Vorschau, Anheften, zuletzt genutzten Ordnern, Entwurf auf dem Gerät; im Konflikt beide Fassungen behalten | Notizen → Notiz → „Bearbeiten“, „Anheften“; „Ordner wechseln“ | EPIC-P128 | spec:vault.spec.ts |
| G104 | Provider-Status je Anbieter, Konto und Rechner: Verbindung, Anmeldung, Modelle und Kontingent getrennt, mit Quelle, Alter und Gültigkeit | Mehr → Provider-Status | EPIC-P128 | spec:provider-status.spec.ts |
| G105 | Automationen: Fehler oben, letzte sieben Läufe, zwei Termine vor dem Speichern, Wiederholen mit Rückfrage, Beispiel im Leerzustand | Mehr → Automationen | EPIC-P128 | spec:automations.spec.ts |
| G106 | Formatter je Sprache: automatisch, fest gewählt oder aus; Formatieren beim Speichern abschaltbar; fehlende Programme mit Installationsbefehl | Einstellungen → Formatter | EPIC-P128 | spec:formatter-settings.spec.ts |
| G107 | Kopf der Übersicht und Kachelleiste ein- und ausklappen, je Gerät gemerkt; mit der Maus klappen sie beim Überfahren auf | Start → „Sessions“ über der Liste; PC: „Layout“ über den Kacheln | EPIC-P128 | spec:uebersicht-einklappen.spec.ts |
| G108 | Linken Rand automatisch ausblenden: Seitenleiste und eingeklappte Sessionliste kommen, wenn die Maus den Rand berührt; ab Werk aus, nur mit Maus | Einstellungen → Sidebar | EPIC-P128 | spec:linker-rand.spec.ts |
| G109 | Netz-Cockpit: Ampel je Host mit „seit wann“ und den Quellen, die der Bericht nicht lesen konnte; Reiter Hardware (Platten, RAID), Dienste (Zustand, Art, Wortsuche), Backups (Zustand) und Datenorte (Soll × Ist, nur Menschen); Host-Filter bleibt über Reiter und Neuladen; „Warum“ öffnet die Vault-Notiz des Hosts | Mehr → Netz | EPIC-P110 / ADR-0154 | spec:netz-cockpit.spec.ts |
| G110 | Chat-Fassade als zweite Vollfläche: Schalter in der klassischen Kopfzeile nur bei Hub-Profil; `#/chat` zeigt Marke, drei Vorschläge, eine große Eingabekarte, Antwortlänge Kurz/Standard/Ausführlich und den Rückweg zur letzten klassischen Adresse; Entwurf und Stil bleiben am Gerät; ohne Profil (`chat.enabled` aus) sagt die Fläche es und die klassische Oberfläche bleibt unverändert; Chat-Sitzungen stehen dort wie normale Sessions | Kopfzeile „Chat“ · `#/chat` | P0003 / ADR-0170 | spec:chat-oberflaeche.spec.ts |
| G111 | Chat-Gespräch: Frage senden, veränderliche Statuszeile in Alltagssprache und Antwort; Denken, Werkzeuge und Systemzeilen erscheinen nie als Text; die Adresse `#/chat/<id>` trägt die Sitzung über den Reload; die klassische Oberfläche zeigt dieselbe Sitzung weiter | Chat-Eingabekarte → Senden | P0003 / ADR-0170 | spec:chat-oberflaeche.spec.ts |
| G112 | Chat-Anhänge: Datei, Foto oder Audio wählen oder Dateien per Drag/Drop ablegen; Chip mit Name und Größe, Entfernen vor dem Senden, ehrliche Fehler bei leer oder über 20 MB; der Anhang geht als Referenz mit der Frage, sein Text erscheint nicht als Prompt; Adapter ohne Datei/Bild blenden den Upload aus | Chat-Composer: Datei/Foto/Audio · Drag/Drop | P0003 / ADR-0170 | spec:chat-oberflaeche.spec.ts |
| G113 | Chat-Freigabe und Auto-Scroll: offene Freigabe steht als Karte im Verlauf und wird bei Ankunft in den Blick gerollt; Erlauben lässt das Tool laufen und die Antwort nennt die Ausgabe, Ablehnen verhindert den Lauf und die Antwort sagt es; neue Antworten bleiben am Fuß, wenn der Verlauf dort steht | Chat-Verlauf: Freigabekarte | P0003 / ADR-0170 | spec:chat-oberflaeche.spec.ts |
| G114 | Chat-Betrieb: ein kompakter Kopf zeigt Harness und tatsächlich gemeldetes Modell; wählbar sind nur vom Adapter gemeldete, startbereite Ziele; Hub-Auslastung, frühere Zugdauern und aus Installation-Logs gemessene Startdauern pro Modell und Engine ergeben eine live aktualisierte Warteschätzung; der Modellwechsel braucht Bestätigung, ein Harness-Wechsel nutzt die bestehende verlinkte Übergabe | Chat-Kopf → Betrieb | P0003 / ADR-0170 | live im Browser |
| G115 | Inferenz-Seite: die Modelle des Evo als eigene Quellen (Chips mit Zustand lädt/wartet/gesperrt), nicht geladen ehrlich mit Planwert, Echtzeit-Tempo aus den Zählern der Engine, Zeit bis zum ersten Stück und letzte Antworten aus dem Stromweg, Ausfall der Brücke an allen Evo-Chips sichtbar | Statistik → Inferenz | EPIC-P131 / ADR-0184 | spec:inferenz-pool-echtzeit.spec.ts |
| G116 | Suche im Chat-Verlauf: Feld über der Liste, Treffer beim Tippen mit Fundstelle und hervorgehobenem Wort; verzeiht Tippfehler und andere Wortformen, versteht ganze Sätze und Zeiten wie „gestern“ oder „letzte Woche“; mit Hilfsmodell auch nach dem Sinn („Könnte passen“); ein Tipp öffnet das Gespräch an der Nachricht | Chat → Verlauf → „Gespräche durchsuchen“ | P0070 / ADR-0191 | spec:chat-suche.spec.ts |
| G117 | Standort im Chat: Stecknadel in der Eingabe schaltet ihn ein und aus, bei Fragen nach etwas in der Nähe bietet der Chat ihn an; Antworten nennen Orte mit echtem Fußweg in Kilometern und Minuten, Öffnungszeiten und Bewertung samt Quelle; abgelehnt, ungenau oder kein Empfang sagt eine Zeile mit Ausweg; der genaue Punkt steht nie im Verlauf | Chat → Stecknadel in der Eingabe | P0072 / ADR-0193 | spec:chat-standort.spec.ts |
| G118 | Modellwechsel im Chat: das Betriebs-Blatt zeigt, welches lokale Modell auf dem Rechner des Hubs läuft oder startet, und startet ein anderes; vorher nennt ein Dialog die Dauer und die Zahl der Gespräche, die dabei abbrechen; Fragen warten so lange im Hub und gehen danach von selbst los, auch bei geschlossener App; nur bei eingetragenen Modellen (`chat.engines`) | Chat-Kopf → Assistent → Modell auf diesem Rechner | P0084 / ADR-0199 | live im Browser |

## Session

Ausgangspunkt ist die geöffnete Session. Am Handy und Tablet stehen die Reiter unten, am PC
als Leiste links in der Kachel.

Zusätzliche Chat-Regressionen (angehefteter Auftrag, große Denktexte und Werkzeugdetails):
[`chat-lesbarkeit.spec.ts`](../e2e/specs/chat-lesbarkeit.spec.ts).

| ID | Funktion | Weg heute | Ziel | Nachweis |
|---|---|---|---|---|
| S01 | Chat mit angepinntem letztem Auftrag (Klick springt zur Nachricht), aufklappbaren Denktexten und Werkzeugschritten | Reiter „Chat“ | T43.4 / K2, K7, K10 · demo:ok | inventar |
| S02 | Verlauf mit Größenfilter | Chat → „Verlauf“ → „Große Ausgaben ausblenden“ (am PC zusätzlich „Steuerung einblenden“) | T43.4 · demo:ok | inventar |
| S03 | Bericht | „Mehr“ → „Bericht“; auch unter dem Diff in „Änderungen“ | T43.5 · demo:ok | inventar |
| S04 | Diff | Reiter „Änderungen“ (immer sichtbar, mit Zahl der Dateien); ohne Änderungen Satz und „Zum Chat“ — Nutzerentscheid 19.12.2026 (EPIC-P119 T119.1) | T43.5, P119 T119.1 · demo:ok | inventar |
| S05 | Repo-Graph | „Mehr“ → „Graph“ | T43.4 · demo:ok | inventar |
| S07 | GitLab | „Mehr“ → „GitLab“ | T43.4 · demo:ok | inventar |
| S08 | Suche | Reiter „Suche“ — seit EPIC-P119 T119.1 immer sichtbar | T43.4, P119 T119.1 · demo:ok | inventar |
| S91 | Git-Graph der Session | Reiter „Git“ — seit EPIC-P119 T119.1 immer sichtbar | P119 T119.1 · demo:ok | inventar |
| S09 | Code (Befehle, Dateibaum) | Reiter „Befehle“ mit Terminal-Symbol; die frühere Ansicht „Mehr“ → „Datei“ ist darin aufgegangen (Nutzerentscheid 19.12.2026, EPIC-P119 T119.1) | T43.5, P119 T119.1 · demo:ok | inventar |
| S10 | Umgebung-Reiter für Workspace-Laufzeit oder eine am PC offene Sitzung | „Mehr“ → „Umgebung“ | T43.4, Umgebungs-Fix 2026-11-24 · demo:ok | inventar |
| S11 | Zurück zur Übersicht (Handy/Tablet) | „←“ im Kopf; ab 700 px Dock „Start“ | — · demo:ok | inventar |
| S12 | Stop | Handy über „Steuern“, PC im Kopf | T43.4 · demo:ok | inventar |
| S13 | Umbenennen | „⋯“ → „Umbenennen“ | — · demo:ok | inventar |
| S14 | Anheften/Lösen | „⋯“ → „Anheften“ | — · demo:ok | inventar |
| S15 | Archivieren/Zurückholen | „⋯“ → „Archivieren“ | — · demo:ok | inventar |
| S16 | Löschen | „⋯“ → „Löschen“ | — · demo:ok | inventar |
| S19 | Kopf: Projekt, Adapter, Modell, Host, Zustand, Arbeitsort, Verbindung | immer sichtbar | T43.2/T43.4 · demo:ok | inventar |
| S20 | Tokens, Kontext, Kontingent, Kontextleiste | Statuszeile unter dem Kopf: „erzeugt“ und „verarbeitet“ stehen getrennt da (ADR-0084, BUG-0184); Restkontingent nach Antippen des Titels, Kontingent und Fenster auch im Bericht; ohne Kontingent die geschätzten Sitzungskosten (`≈ 0,04 $`, Tooltip mit Detail) — nur, wenn der Adapter eine Preisliste hat | T43.4; Kostenanzeige 22.12.2026 · demo:ok | inventar |
| S21 | Antworten und Senden | Composer | T43.4 · demo:ok | inventar |
| S22 | Anhang | Composer → Büroklammer | T43.4 · demo:ok | inventar |
| S23 | Eingabe maximieren | Composer → „⤢“ | T43.4 · demo:ok | inventar |
| S24 | Spracheingabe | Composer → Mikrofon | T43.4 · demo:ok | inventar |
| S25 | Prompt verbessern; vorhandenen Skill anzeigen/anpassen | Composer antippen → „Verbessern“: Vorschau: lokales Modell zuerst, gepinnte Engine konfigurierbar, Adapter-Fallback mit Grund, optionaler Repo-Scan; Empfehlung → „Anpassen“ → Vorschlag oder Editor → „Datei speichern“ (Konfliktschutz) | T43.4, T68.2–T68.7, P90 · demo:ok | inventar |
| S26 | Slash-Commands | „/“ im Composer | — · demo:ok | inventar |
| S28 | Modus und Modell | über dem Composer | T43.4 · demo:nicht-verfügbar Der Dummy-Adapter bietet keine Modellwahl. | inventar |
| S30 | Steuerung ein- und ausblenden | „▾“/„▴ Steuerung einblenden“ — der Balken heißt, was er tut, und ist auf Berührung 44 px hoch (BUG-0444) | T43.4 · demo:ok | inventar |
| S31 | Kopieren je Ereignis | Taste am Ereignis | T43.5 · demo:ok | inventar |
| S32 | Dateibaum | Reiter „Befehle“ → „Dateibaum“; ohne Session Dock „Dateibaum“ (PC: Leiste „Projektansicht“) | T43.5, Nutzerentscheid 21.12.2026 · demo:ok | inventar |
| S73 | Epic-Statuspunkte im Dateibaum | EPIC-*.md tragen einen Statuspunkt (grün abgeschlossen · amber Code/Exit offen · blau in Umsetzung · grau offen/gesperrt), Tooltip = Statuszeile der Datei | Nutzerwunsch 14.11.2026 | spec:dateibaum-epic-status.spec.ts |
| S33 | Browser-Arbeitsplatz | Adresse `#/sessions/<id>/browser` (Befehl mit Loopback-Adresse oder ⧉) | T43.4, T119.6 · demo:ok | inventar |
| S34 | Graph in eigenes Fenster (nur PC) | Reiter „Graph“ → „⧉ Eigenes Fenster“ | T43.7 · demo:ok | inventar |
| S35 | Pause und „Weiter“ | Handy über „Steuern“, PC im Kopf, während ein Zug läuft | T43.4 | spec:pause-queue.spec.ts |
| S36 | Vormerken, Zustellung wählen (Uhr „am Zugende“ / Blitz „lenken“, Chip rechts vom Hauptknopf), Warteschlange nachträglich ändern (✎ Text, ↑↓ Reihe), „Jetzt senden“, Streichen | Composer, während ein Zug läuft | T43.4 | spec:pause-queue.spec.ts |
| S37 | Arbeitsplan des Agenten: Zähler, Prozent, laufender Schritt, Liste mit Beschreibungen, letzter Checkpoint; bleibt nach Zugende und Neustart stehen | Laufleiste, Antippen klappt auf | T43.4 | spec:session-plan.spec.ts, progress.spec.ts |
| S38 | Freigabekarte mit Laya-Einschätzung und „Regeln“ | Session, bei offener Freigabe | T43.3 | spec:harness.spec.ts |
| S39 | Rückfrage des Agenten mit Optionen beantworten | Session, bei offener Frage | T43.8 | spec:harness.spec.ts |
| S40 | Ja/Nein-Rückfrage ohne Tippen | über dem Composer | T43.4 | spec:quick-confirm.spec.ts |
| S41 | Übergabe an einen anderen Adapter bei Provider-Ausfall | Leiste über dem Composer | — | spec:harness.spec.ts |
| S42 | Unterbrochene Session fortsetzen oder archivieren | Banner „unterbrochen“, bei Writer-Konflikt „Session reparieren“ | — | spec:interrupted-session.spec.ts |
| S43 | Fortsetzung am PC und Host-Befehle | „Mehr“ → „Umgebung“, Bericht | — | spec:pc-offen.spec.ts |
| S44 | Ins Projekt übernehmen | Bericht bzw. Code | T43.5 | spec:deeplink.spec.ts |
| S45 | Arbeitsort Worktree/Projekt direkt | Neue Session, Abzeichen im Kopf | — | spec:session-workspace-mode.spec.ts |
| S46 | Code durchsuchen, Zeile öffnen, Zeilen-Deeplink | Reiter „Code“ | T43.5 | spec:code.spec.ts |
| S47 | Review-Notizen an Zeilen und Versand an den Agenten | Reiter „Diff“ | T43.5 | spec:review-feedback.spec.ts |
| S48 | Anhänge hochladen und senden | Composer | — | spec:attachments.spec.ts |
| S49 | Modus und Modell wechseln; **Beta:** Modell nur für diese Nachricht (Einmalwahl, EPIC-P117 T117.6) | über dem Composer | — | spec:modus-modell.spec.ts |
| S50 | Slash-Command ausführen | Composer | — | spec:slash-commands.spec.ts |
| S51 | Lokale Spracherkennung; ist die eigene Erkennung nicht erreichbar, meldet der Hub das ehrlich und die App nimmt beim nächsten Drücken die Browser-Erkennung | Composer → Mikrofon | BUG-0214 | spec:stt-ausfall-rueckfall.spec.ts |
| S52 | „Neu seit deinem letzten Besuch“ | Chat, nach Abwesenheit | — | spec:qol.spec.ts |
| S53 | Markieren kopiert in die Zwischenablage | Chat | — | spec:selection-copy.spec.ts |
| S54 | Dateien ansehen (Quelltext, Markdown, Bild, Diagnosen) | Dateibaum bzw. Ansicht „Befehle“ | T43.5 | spec:file-viewers.spec.ts |
| S55 | Browser bedienen, Element anmerken, Testfall | Browser-Arbeitsplatz | — | spec:browser-workspace.spec.ts |
| S56 | Umgebung starten, Vorschau, Aktionen | „Mehr“ → „Umgebung“ | — | spec:workspace-runtime.spec.ts |
| S57 | GitLab: MR, Pipeline, Review | „Mehr“ → „GitLab“ | — | spec:forge-review.spec.ts |
| S58 | Repo-Galaxie: Suche, Auswahl, System, Vollbild, Datei öffnen | „Mehr“ → „Graph“ | P52 | spec:repo-galaxie.spec.ts |
| S59 | Loop-Steuerung | Loop-Session | — | spec:loops.spec.ts |
| S60 | Entwurf auf mehreren Geräten, Konflikt | Composer | — | spec:drafts.spec.ts |
| S61 | Antwort steuern, Schreibrecht übernehmen | Composer | — | spec:steer.spec.ts |
| S62 | Session per Link wieder öffnen | Deeplink | — | spec:deeplink.spec.ts |
| S63 | Wiederanlauf nach Hub-Neustart | — | — | spec:recovery.spec.ts |
| S64 | Leseposition bleibt beim Scrollen und Tippen | Chat | T43.4 | spec:session-scroll.spec.ts |
| S65 | Android-Testgeräte: Liste, Start/Stop, Lease, Standbild (EPIC-P42); In-App-Setup: SDK einrichten (JDK, cmdline-tools, Lizenzen, Pakete) und AVD anlegen — komplett ohne CLI | „Mehr“ → „Geräte“ | T43.5, In-App-Setup 2026-11-24 | spec:device-setup.spec.ts |
| S66 | Android-Testgeräte in eigenes Fenster (PC) | Geräte → „⧉“ | T43.7 · demo:ok | inventar |
| S67 | Android-Testgeräte bedienen: Tippen, Wischen, Tasten, Ausrichtung, URL (mit Lease) | Geräte-Panel | — | spec:android-device.spec.ts |
| S68 | Chat in Zügen: Arbeit gefaltet, Schritte mit Ein- und Ausgabe | Reiter „Chat“ | T43.4 | spec:chat-zuege.spec.ts |
| S69 | Antwortfeld einzeilig bis zur Eingabe | Composer | T43.4 | spec:chat-zuege.spec.ts |
| S70 | Gescheiterte Wiederaufnahme abbrechen oder an andere Session übergeben | Entscheidungsbanner im Session-Chat | — | spec:session-robustheit.spec.ts |
| S71 | Hintergrundarbeit hält die Session aktiv; ein beendeter Lauf bleibt mit Ergebnis (Erfolg oder Fehler) und Dauer an der Session-Karte, bis ein neuer beginnt; über `hubctl activity` Gemeldetes trägt die Herkunft „Agent“, und der Zugang dazu steht jeder Session in ihrer Arbeitsumgebung | Aktivstatus und Hinweis im Session-Chat; Ergebnis an der Session-Karte | — | spec:session-robustheit.spec.ts |
| S72 | Laufenden Hub, PWA-Build und Checkout vergleichen | Status → Ausgelieferter Stand | — | spec:session-robustheit.spec.ts |

| S74 | Composer maximieren/verkleinern als Icon-Button mit mindestens 40 px Ziel | Composer → ⤢/⤡ | P43.5 T43.5-6 | spec:quellenchips.spec.ts |
| S75 | Eigene fachliche Arbeitsnotiz auf diesem Gerät, getrennt vom Laufzeitstatus und ohne Auto-Senden | Session → Weitere Aktionen → Arbeitsnotiz (oder Schnellsuche) | P43.5 T43.5-2 | spec:quellenchips.spec.ts |
| S76 | Installierter Stand: Modus, Fenster-Ausrichtung, Winkel, Manifest, Worker-Stufe; dreht das Gerät nicht, erzwingt die App Querformat oder nennt die Abweisung | Einstellungen → Geräte | BUG-0186 | spec:installations-stand.spec.ts |
| S77 | Ein langes Gespräch bleibt bis zu seinem Anfang lesbar: hochscrollen (oder der Knopf „frühere Einträge“) holt die früheren, die Lesestelle hält ihre Position | Session → Chat oder Verlauf → nach oben scrollen | BUG-0211 | spec:chat-aeltere-laden.spec.ts |
| S78 | Kopiertes bleibt greifbar: die Ablage hält sechs sichtbare Stufen (Diktat, Markierung, Befehl, Eintrag, Kennung) und fügt sie wieder ein — Token bleiben draußen | Composer → Ablage-Knopf; oder Text markieren/kopieren | ADR-0090 | spec:clipboard-shelf.spec.ts |
| S79 | Diktat-Aufnahmen bleiben als Sprachnachricht in der Ablage (drei neueste, höchstens 12 MB) und lassen sich neu erkennen — auch nach einem Ausfall der eigenen Erkennung; ersetzt wird nur ein unveränderter Text | Composer → Ablage → Sprachnachricht → „neu erkennen“ | ADR-0092 (Nachträge) | spec:voice-local.spec.ts |
| S80 | Die Ablage nimmt beim Wiederkommen auch extern Kopiertes auf — Text als „Andere App“, Screenshots als Bild-Stufe mit Vorschaubild — und hängt ein solches Bild an die Session an | Ablage-Blatt; automatisch beim Fokus | ADR-0093 | spec:clipboard-aussen.spec.ts |
| S81 | Welche Spracheingabe ein Gerät benutzt, ist pro Gerät wählbar — Automatisch, Lokal (Hub) oder Browser (meist Cloud) — mit ehrlicher Quellenangabe, und „Lokal“ fällt nie still in die Cloud zurück | Mikro-Knopf gedrückt halten (Menü) oder Einstellungen → Spracheingabe | ADR-0095 (mit Nachtrag) | spec:stt-modus.spec.ts |
| S82 | Screenshot/Bilddatei als Anhang mit Vorschaubild; Agenten-Bildlese zeigt Vorschau über die Visualizer-Registry (alle Familien mit feingranularen tool_use-Ereignissen); externer Chat-Link öffnet den Standardbrowser bzw. die Ablage-Rückmeldung, eigener Hub-Link bleibt in-app | Eingabefeld: Einfügen/Ablegen; Chat-Vorschau; Link `#/anhang/<id>`; Klick-Policy | EPIC-P85 / BUG-0290 | spec:anhang-bilder.spec.ts, link-policy.spec.ts |
| S83 | Der erste Gedanke einer Sitzung bleibt: der unveränderliche Ursprung steht in Kopf und Karte; der änderbare Fokus (Umbenennung, thematisch abweichende Übergabe, Modell-Bitte) übersteuert den Titel, und eine angenommene Übergabe trägt das ↪-Badge, ohne den Titel zu beschlagnahmen | Sitzungskopf/Karte: Ursprungszeile, Fokus als Titel, ↪-Badge; „⋯“ → „Umbenennen“ | EPIC-P90 / ADR-0127 | spec:session-naming.spec.ts |
| S84 | Startprompt im Titeldialog aufklappbar. Kopf kürzt sich selbst: Titel und Ursprungszeile sind je eine Zeile mit Auslassung — der Kopf fraß sonst die Bildfläche (am Handy gemessen ~160 px Höhe allein für den Ursprung). Antippen klappt beide Zeilen aus und wieder zu | Sitzungskopf: Titel oder Ursprungszeile antippen | Nutzerwunsch 28.11.2026 | spec:session-naming.spec.ts |
| S85 | Eingabe mit einem Tipp leeren, statt den Text von Hand zu löschen; die Taste taucht erst mit Inhalt auf | Composer → „×“ (zwischen Ablage und Maximieren) | Nutzerwunsch 28.11.2026 | spec:qol.spec.ts |
| S86 | Was ein Agent im Zug neu erzeugt (kein Programmtext), steht als Karte unter der Antwort — Tipp öffnet den Betrachter, Knopf lädt herunter; was er ausdrücklich nennt, wird als Snapshot gesichert und überlebt den Arbeitsordner | Chat: Karte unter der Antwort → Öffnen/Herunterladen/Sichern; Link auf relatives Ziel der eigenen Session | EPIC-P92 / ADR-0130 | spec:ergebnisse-im-chat.spec.ts |
| S87 | Anhänge und Arbeitsordner-Dateien teilen sich einen Betrachter — dieselben Formate, mit Download; ein hochgeladenes PDF oder Dokument öffnet ihn mit Download-Knopf | Chat-Chip oder Ergebnis-Karte → Betrachter → „herunterladen“ | EPIC-P92 / ADR-0058 | spec:anhang-betrachter.spec.ts |
| S88 | Dateien, die eine Antwort nur nennt (relativer Pfad, nackt oder in Backticks, auch mit `:Zeile`), sind klickbar und öffnen den Datei-Tab; die Antwort selbst klappt dabei nicht noch einmal ungerendert auf; ein Bild `![Alt](pfad)` in der Antwort steht als Bild im Chat (die Bytes kommen über die Session, nicht als direkter Abruf), was die Session nicht hergibt, wird zum Dateilink statt zu einem rohen 404 | Chat: Pfad in der Antwort antippen | Nutzerwunsch 2026-12-03, BUG-0443 | spec:dateipfade-im-chat.spec.ts |
| S89 | **Beta:** Hier weiterarbeiten: die Führung an eine neue oder eine verknüpfte Session abgeben und in sie zurückkehren; die Session zeigt, ob sie führt, wechselt, abgegeben hat oder der Status unklar ist; offline letzter Stand mit Zeitstempel und Versand gesperrt | Kartenmenü ⋯ → „Hier weiterarbeiten…“; Führung im Kopf der Session | EPIC-P117 T117.15 | spec:session-continuation.spec.ts, beta-kennzeichnung.spec.ts |
| S90 | **Beta:** Zweitmeinung anfordern: im Vollprofil direkt, sonst über ⋯ an einer Antwort und in der Diff-Leiste; die Vorschau zeigt, was gesendet wird; die Karte trägt Zustand, Herkunft, Abbruch und Ergebnis (fremde Daten); offline letzter Stand mit Zeitstempel und Versand gesperrt | Chat: Taste „Zweitmeinung anfragen“ unter einer Antwort · Reiter Änderungen: Leiste | EPIC-P117 T117.12 (ADR-0155) | spec:second-opinion.spec.ts, beta-kennzeichnung.spec.ts |
| S92 | Nebenstatus neben „bereit“: Background Task, Sub-Agents und Cron mit eigener Farbe, Form und Wort; die Marke trägt ihre Herkunft (Harness H, Agent A) als Kürzel; laufende Läufe mit Zahl, Name (erste Zeile, höchstens 60 Zeichen, ganzer Text als Tooltip) und Laufzeit; ab zwei Stories einklappbare Sektion „Nebenläufe“ | Session-Karte, Projektansicht, Hosts-Ansicht, Handy-Karte (Fensterwechsler), Session-Kopf (Sektion darunter) | P100, P123 | spec:session-side-status.spec.ts |
| S93 | Über dem Eingabefeld in einer Zeile (auch am PC): Modus, Modell, Effort-Stufe, Einmalwahl und Verlauf; Modellversion und Effort-Stufe gehören zur Session, eine Stufe, die das Modell nicht kennt, startet nichts | über dem Composer | EPIC-P122 / ADR-0158 | spec:composer-kopfzeile.spec.ts, modus-modell.spec.ts |
| S94 | Sitzungsstand an der Karte: ein Etikett (Freigabe nötig, Arbeitsordner fehlt, Fehler, arbeitet, erledigt, CI rot, ohne PR, PR offen, nicht committet, gemergt, unbekannt, bereit) mit Faktenzeile aus Quelle und Alter; Zahlen nur aus Messwerten; ein offener PR ist das Thema der Session, sein Titel reiner Text; ohne Verbindung der letzte Stand mit Zeitstempel | Session-Karte in der Liste | EPIC-P123 T123.5 / ADR-0165 | spec:session-stand.spec.ts |
| S95 | „Erledigt“ und „Erledigt aufheben“: setzt und hebt nur ein Mensch, im Kartenmenü und im Session-Kopf; ein Merge setzt es nie, ein neuer Auftrag hebt es auf | Kartenmenü „⋯“ · Session-Kopf-Menü | EPIC-P123 T123.4 / ADR-0162 | spec:session-stand.spec.ts |
| S96 | Projektansicht: Zähler je Gruppe (blockiert, in Arbeit, unfertig, erledigt), darunter die blockierten Titel; Blockiert zuerst | Übersicht → Projekte | EPIC-P123 T123.5 | spec:session-stand.spec.ts |
| S97 | Karte „Zugang anlegen“ (EPIC-P124): was eine Session für einen API-Zugang vorschlägt — Ziel und Pfade in voller Länge, Kopfzeile, Grund als reiner Text; „Zugang anlegen“ öffnet den Dialog, „Formular öffnen“ darin das Formular der Eingabe-Origin im eigenen Fenster (vorausgefüllt, nur der Schlüssel fehlt); „Ablehnen“ braucht den zweiten Tipp; das Ergebnis — abgelegt mit Probe oder abgelehnt — nimmt die Karte weg und steht als Zeile im Chat; meldet eine andere Session denselben Zugang, kommt keine zweite Karte, sondern eine Zeile mit dem Knopf zur ersten; ein Wert kommt nie in Chat, Hub oder Session | Chat der Session → Karte; Einstellungen → „Zugänge“ → Vorschlag „Anzeigen“ | EPIC-P124 T124.5 / ADR-0166 | spec:zugaenge-eingabe.spec.ts |
| S98 | Eine Antwort ist eine Nachricht, auch wenn der Adapter sie in Abschnitten meldet (omp: alle 1,5 s): im Chat ein Text mit einem Aufklappen, Kopieren, Vorlesen und Zweitmeinung; ein Link auf einen ihrer Abschnitte öffnet sie. Ein neuer Auftrag, ein Werkzeugaufruf, ein Fehler, eine Systemzeile oder neues Denken beendet die Nachricht; „Alles“ zeigt die Abschnitte als Ereignisse. Eine Meldung zwischen zwei Schritten bleibt ebenfalls stehen — auch wenn im selben Zug noch Arbeit folgt (Erinnerung des Harness, Rückfrage); nur eine Einleitung von höchstens 100 Zeichen gehört zur gefalteten Arbeit | Reiter „Chat“: Überblick und Details | BUG-0471, BUG-0474 | spec:nachricht-aus-abschnitten.spec.ts |
| S99 | „Kopieren“ trifft am Handy auch neben dem Wort (die Fläche reicht in den Freiraum darunter und seitlich, das Bild bleibt); fehlt die Clipboard-API oder lehnt sie ab, schreibt die App über den Rückfall — auch beim Zurückholen aus der Ablage | Taste am Ereignis · Ablage | BUG-0478 | spec:selection-copy.spec.ts |
| S100 | Befehl ausführen: `!` mit Leerzeichen vor dem Text führt ihn im Arbeitsordner der Session aus (nur am eigenen Rechner; `!wichtig` bleibt ein Prompt); Karte im Chat mit Zustand, „Stoppen“, Ende der Ausgabe und Kopieren, ganzer Lauf unter „Befehle“ | Composer: `! npm test` → Senden | P126 | spec:befehle-aus-dem-chat.spec.ts |
| S101 | Vorgeschlagenen Befehl übernehmen: Shell-Code-Block einer Antwort → Feld mit `! …`, ausgeführt wird erst nach dem Senden | „Übernehmen“ am Code-Block (am Handy zuerst „Ganze Nachricht zeigen“) | P126 | spec:befehle-aus-dem-chat.spec.ts |

## PC-Arbeitsfläche

Nur ab 1280 px Breite.

| ID | Funktion | Weg heute | Ziel | Nachweis |
|---|---|---|---|---|
| P01 | Einklappbare Layoutwahl (sechs Layouts) | Leiste über den Kacheln | — · demo:ok | inventar |
| P02 | Fokus ‹ ›, Tauschen, Layout, Leeren | Leiste über den Kacheln | T43.6 · demo:ok | inventar |
| P03 | Liste einklappen | Leiste über den Kacheln | — · demo:ok | inventar |
| P04 | Tastaturhinweise | ?-Kürzelübersicht (Registry) | P51 T51.7 · demo:ok | inventar |
| P05 | Kachel in eigenes Fenster (Taste) | Kachelkopf „⧉“ | T43.7 · demo:ok | inventar |
| P06 | Kachel am Griff herausziehen | Kachelkopf „⠿“ | T43.7 · demo:ok | inventar |
| P07 | Kachel leeren | Kachelkopf „×“ | — · demo:ok | inventar |
| P08 | Hub-Status (Verbindung, Flotte, Zähler, fokussierte Kachel) | Nyx im Kopf | T43.7 · demo:ok | inventar |
| P09 | Werkzeugseite: eigenes Fenster und Schließen | Kopf der Werkzeugseite | T43.7 · demo:ok | inventar |
| P10 | Ansichten im Kachelkopf | Kopf der Kachel: Griff, Titel, Zustand, Reiter (Chat, Änderungen, Git, Suche, Befehle, „Mehr“ — EPIC-P119 T119.1), rechts Herauslösen | T43.6, P119 T119.1 · demo:ok | inventar |
| P11 | Weitere Kachel öffnen | Strg-Klick in der Liste | — · demo:ok | inventar |
| P12 | Eigene Fenster: Session, Werkzeugseite, Graph, Datei, Notiz, Browser, Android-Geräte; Zurückholen | „⧉“ an der jeweiligen Ansicht | T43.7 | spec:windows.spec.ts |
| P17 | Herauslösen: Änderungen, Dateien, Bericht, GitLab, Suche, Umgebung, Warteschlange als eigenes Fenster; Platzhalter mit „Fenster zeigen“/„Zurückholen“; Zähler „⧉ n Fenster“ (nur PC) | „⧉ Herauslösen“ im Kopf der Ansicht | T43.7 | spec:herausloesen.spec.ts |
| P13 | Kacheltastatur (Alt+1–4, Alt+Umschalt+1–4, Alt+L, Alt+W) | Tastatur | — | spec:workspace-tiles.spec.ts |
| P14 | Kachelgröße ziehen | Trenner zwischen Kacheln | — | spec:resize.spec.ts |
| P15 | Werkzeugseiten in der Detailspalte, Esc schließt | Dock | — | spec:tool-pane.spec.ts |
| P16 | Tablet/Z Fold: Sessions stehen ab 760 px links als Spalte neben der Session (hoch wie quer), darunter als Streifen; ab 1280 px Arbeitsfläche | Gerät ausklappen, drehen | T43.6, BUG-0180 | spec:tablet-layout.spec.ts |

## Erststart

Ausgangspunkt ist ein frischer Hub ohne Sessions bzw. das Token-Gate (EPIC-P57 T57.9). Der Fortschritt liegt nur
im lokalen Speicher des Geräts (K7).

| ID | Funktion | Weg heute | Ziel | Nachweis |
|---|---|---|---|---|
| E01 | Einstieg im Leerzustand: Bedienprofil (auch in Einstellungen), Anweisung, Probe-Session, Hinweis aufs Tutorial (Filter- und Archiv-Leerzustände bleiben) | Start auf einem Hub ohne Sessions | — | spec:erststart.spec.ts |
| E02 | Probe-Session (dummy) per Knopf | Start → „Probe-Session (dummy)“ | — | spec:erststart.spec.ts |
| E03 | Einmaliges, schließbares Erfolgssignal nach der ersten entschiedenen Freigabe | Start nach dem Entscheiden | — | spec:erststart.spec.ts |
| E04 | Token-Gate: eigene Meldung für leeres Token, abgelehntes Token, unerreichbaren Hub (mit letzter Verbindung) | Anmeldung → „Verbinden“ | — | spec:erststart.spec.ts |

## Bekannte Lücken

Funktionen, für die es **keinen** E2E-Nachweis gibt. Sie bleiben im Blick, bis die genannte
Aufgabe sie belegt; „kein Nachweis“ zählt nie als Pass.

| Funktion | Stand | Aufgabe |
|---|---|---|
| „Heute: mind. $…“ (Tageskosten in Start) | kein E2E | T43.3 |
| „Alle N zeigen“ in „Zuletzt“ (ab 16 Sessions) | kein Test | T43.3 |
| Kontextleiste: Schimmer und Schwellen | Unit-Test `run-stats.test.ts`, kein E2E | T43.4 |
| Echtes Handy (Pixel), echtes Tablet | nur Emulation; `npm run test:phone` braucht das Gerät | T43.9 |
| Geschätzte Kosten statt Kontingent in der Statuszeile (22.12.2026) | Preisrechnung und Anzeigetext nur im Unit-Test; `chat-zuege.spec.ts` belegt nur das Schweigen ohne Preisliste | noch keine |
| Bild im Chat als Bild (BUG-0443) | nur `markdown.test.ts`, kein E2E | noch keine |
| Main-Sync auf wartenden Sessions mit fortbestehendem Worker und mit unberührten ungesicherten Dateien (BUG-0479, BUG-0480) | nur `main-sync-session-manager.test.ts` und `main-sync-engine.test.ts`, kein E2E | noch keine |
| Übergabe an Obsidian (EPIC-P115): das Betriebssystem öffnet die App | die Specs zeichnen das Ziel am Öffnungsaufruf auf; Obsidian ist im Test nicht installiert | T000.71 in P000 |
| Chat-Sprache (Sprechen/Vorlesen), Kopieren und gemeinsame Anpassung (Aussehen/Theme) | live im Browser geprüft (WP4), kein E2E | noch keine |
| Chat-Verlauf, Quellen und „Warum diese Antwort?“ | live im Browser geprüft (WP3/4), kein E2E | noch keine |
| Chat: Weiterfragen des Modells, Zwischenansagen, Denkstufe am Eingabefeld, Rückfrage bei einem Passwort | `chat-weiterfragen`, `chat-denkstufe`, `chat-passwort` | noch keine |
| Chat-Anhänge Foto/Audio und Entfernen vor dem Senden | live im Browser geprüft (WP4), E2E belegt Drag/Drop | noch keine |
| Chat-Freigabe-Ablauf nach Frist (10 min) | live im Browser geprüft (WP5), kein E2E | noch keine |

## Vorher-Bilder

Stand vor dem Umbau (Commit `4c37a81`, E2E-Hub mit Attrappen, dunkles Erscheinungsbild), je
Ansicht in den vier Breiten aus AC-P43-6. T43.9 legt die Nachher-Bilder daneben.

| Ansicht | 412 px | 800 px | 1280 px | 1600 px |
|---|---|---|---|---|
| Start | [Bild](assets/p43-vorher-start-412.webp) | [Bild](assets/p43-vorher-start-800.webp) | [Bild](assets/p43-vorher-start-1280.webp) | [Bild](assets/p43-vorher-start-1600.webp) |
| Session (Verlauf) | [Bild](assets/p43-vorher-session-412.webp) | [Bild](assets/p43-vorher-session-800.webp) | [Bild](assets/p43-vorher-session-1280.webp) | [Bild](assets/p43-vorher-session-1600.webp) |
| Session mit Freigabe | [Bild](assets/p43-vorher-freigabe-412.webp) | [Bild](assets/p43-vorher-freigabe-800.webp) | [Bild](assets/p43-vorher-freigabe-1280.webp) | [Bild](assets/p43-vorher-freigabe-1600.webp) |

Weitere Vorher-Bilder zu einzelnen Befunden stehen im [UX-Audit](2026-11-10_p43-ux-audit.md).

## Nachher-Bilder

Stand nach T43.1–T43.8 (Commit `05a6607`, E2E-Hub mit Attrappen, dunkles Erscheinungsbild, dieselben Breiten und
Bildgrößen wie oben). Dieselben drei Ansichten: Start mit wartender Freigabe, einer laufenden und einer ruhigen Session;
eine fertige Session (Verlauf); eine Session mit Freigabe.

| Ansicht | 412 px | 800 px | 1280 px | 1600 px |
|---|---|---|---|---|
| Start | [Bild](assets/p43-nachher-start-412.webp) | [Bild](assets/p43-nachher-start-800.webp) | [Bild](assets/p43-nachher-start-1280.webp) | [Bild](assets/p43-nachher-start-1600.webp) |
| Session (Verlauf) | [Bild](assets/p43-nachher-session-412.webp) | [Bild](assets/p43-nachher-session-800.webp) | [Bild](assets/p43-nachher-session-1280.webp) | [Bild](assets/p43-nachher-session-1600.webp) |
| Session mit Freigabe | [Bild](assets/p43-nachher-freigabe-412.webp) | [Bild](assets/p43-nachher-freigabe-800.webp) | [Bild](assets/p43-nachher-freigabe-1280.webp) | [Bild](assets/p43-nachher-freigabe-1600.webp) |

Aufgenommen mit einem temporären Spec (Playwright-Chromium, `deviceScaleFactor` 2, auf die Größe der Vorher-Bilder
verkleinert), der nicht committet ist — wie die Vorher-Bilder. Kein echtes Gerät (siehe Lücke „Echtes Handy“ oben).
