# Stand

## Eigene Spracherkennung für das Diktat (30.12.2026, `sim/P0073`, ADR-0195)

- Der Hub lädt, prüft, startet und überwacht Cohere Transcribe 2 selbst: Wunsch liegt auf der Platte, der Download setzt fort,
  Prüfumme wird geprüft, nach einem Absturz startet er selbst, nach drei Fehlschlägen fünf Minuten Ruhe und Rückfall auf die
  bisherige Quelle, im Leerlauf gibt er den Speicher frei.
- Diktat durchgehend: Schnitt an Sprechpausen (höchstens 14 s), Vorschau alle 2,5 s oder an Pausen, danach der ganze Abschnitt
  noch einmal. Gemessen: 3 von 100 Wörtern falsch, höchstens 0,6 s Warten nach dem Loslassen (auch nach zwei Minuten Sprechen).
- App: die Vorschau wird **ersetzt** statt angehängt (Rahmen trägt `replace`); fehlt die Erkennung auf dem Rechner, fragt die
  Fläche beim ersten und jedem zehnten Diktat — mit Grund, Installier-Knopf und Fortschritt. Der Einrichtungsassistent fragt
  beim ersten Aufbau (`--voice` / `--no-voice`) und gar nicht, wenn der Rechner sie nicht kann.
- Auf Kais Rechner eingeschaltet und nachgelaufen: Einrichten in 4,5 Minuten (2,29 GB), danach drei echte Sätze mit
  **0 von 70 Wörtern falsch** und richtiger Punktung, Warten nach dem Loslassen 0,01 bis 1,0 s, Zwischenstände als ganzer Text,
  Abbruch ohne Rest in der Eingabe. Die Erkennung belegt 2,3 GB Arbeitsspeicher und 2,2 GB Platte und startet nur bei Bedarf.
- Belegt: 53 Hub-Prüfläufe (Einrichtung, Abbruch, Netz weg, Datei beschädigt, Speicher voll, Absturz, Leerlauf), 3 neue für den
  Stream der App, 8 neue für den Hinweis, 4 neue für den Assistenten; typecheck, lint und die Prüfungen i18n, max-lines, arch,
  architektur, di, names, feature-cycles grün.
- Offen: Messung mit der Stimme des Menschen (ruhig und unterwegs); Einschalten auf Kais Rechner (Wunsch setzen, Rollout);
  breite Läufe bleiben in der Pipeline der PR.

## Halogen über AncientVoid wieder nutzbar (30.12.2026, `sim/P0071`)

- Ursache: Halogens Antworten liefen als einzige über den Vermittlerzugang `evo-qwen`, dessen Ziel nicht antwortet.
  Die Brücke nutzt jetzt den SSH-Weg `evo` wie die Pool-Modelle. Live in `~/.local/lib/ancientvoid-evo/bridge.mjs`
  (Sicherung `bridge.mjs.vor-p0069`); vor dem Merge des PR setzt `install.sh` aus `main` das zurück.
- Nach einem Halogen-Start können die ersten Antworten Minuten brauchen (`SVM mapping failed` auf dem Evo, neu seit 30.12.).
- Schonfrist 15 min für Halogen und Modellname `laufend` live; Zeratul fällt auf `laufend` und alle lokalen Modelle zurück.
- Offen: echter Fallback unter Z.ai-Limit; Langsamkeit beobachten (Vermutung: parallele Bild-/Videomodelle). `evo-qwen` selbst ist weiter kaputt
  (andere Nutzer: Modell-Pool-Zugriff der Agents, AncientFX-Wächter).

## Review-Angebot nach Programmieraufgaben (30.12.2026, `sim/P0069`, ADR-0190)

Der Hub nennt jeder Session den Skill `abschluss-review` und bittet um ein Angebot nach geändertem Code; im Chat ist es der erste
Vorschlag. Gemessen mit pi und FreeHand: Angebot 22 von 22, bei Fragen 0 von 8. Wirkt nach dem nächsten Hub-Neustart. Offen: Quote für
Claude, Codex und OpenCode über den Hub. Quelle des Skills ist ab jetzt dieses Repo, nicht mehr `KaiFelixBennett/skills`.

## Zeratul-Fallback, Terminals, NetBird-Lesezugang (29.12.2026, `sim/P0068`)

- Zeratul (Hermes) hat `av-evo/muse-glimmer` als Fallback außerhalb des Z.ai-Kontos. Noch nicht unter echtem Limit belegt.
- Terminals `hivemind` und `bmax` stehen in der Hub-Konfiguration (22:47), der Hub läuft seit 22:14: wirkt erst nach einem Neustart.
- NetBird-Lesezugang offen: Dienstnutzer mit Rolle Auditor im Dashboard anlegen, Regel per `sudo av-zugang-edit rules`.
- Die Studio-Brücke ist mit #2059 in `main`; #2061 bringt nur noch Tests. Der lokale Commit im Release-Checkout ist damit überholt.

## EPIC-P128 abgenommen (29.12.2026)

EPIC-P128 (Arbeitsplatz für parallele Sessions) ist abgenommen. Alle sechs Pakete sind gebaut und
implementiert (T128.1–T128.25). Die Menschen-Abnahmen T000.82–T000.86 in EPIC-000 sind markiert.
Bericht zu offenen Punkten in P118 und P122: `docs/bericht-p118-p122-offene-punkte.md`.

## Externe Messquellen und powermeter (29.12.2026, `sim/P0065`, ADR-0186 angenommen + Ergänzung `host`)

`hostMetrics.externalSources` liest `ancientvoid.messwerte/1` von fremden Programmen; Brücke für powermeter in
`scripts/messquellen/`. Werte zählen in keiner Summe. Live auf omarchy, hivemind, evo (seit #2034): je vier
`ext:powermeter:*`-Punkte mit Verlauf. hivemind misst seit der RAPL-Freigabe auch CPU (udev-Regel in `%k`-Form;
`MODE=` und die Glob-Form wirken nicht, P0065 V6); evo wartet auf Jans sudo. bmax (kein Hub, kein Node dort): die
Brücke liest über ssh mit erzwungenem Befehl und `from=`, `host: "bmax"` macht den Eintrag im Hub zum Host der
Art `external` — Code im PR, Sichtbarkeit im Hub nach Rollout (P0065 V7). Was aus tokdeck kommt:
`docs/2026-12-29_tokdeck-uebernahme.md`, wartet auf EPIC-P131.

## Benachrichtigungen und Wächter (29.12.2026, sim/P0062, sim/P0064, BUG-0513)

- Das Benachrichtigungs-Panel ist 360 bis 420 px breit und rollt nie waagrecht (P0062, #2026). Den
  Einklapp-Griff für den Session-Kopf aus P0062 hat main inzwischen durch einen einzeiligen Kopf ersetzt
  (P0063, ADR-0185).
- Toasts verdecken das offene Panel nicht mehr. Beim Öffnen verschwinden sie, und bei offenem Panel
  entstehen keine neuen (P0064, `toasts-unter-panel.spec.ts`).
- BUG-0513 behoben: `css-tokens` und `ui-primitives` laufen per `import.meta.glob` bei jeder PWA-Änderung
  im PR mit, ohne Änderung an `ci.yml`.
- `funktionsinventar.spec.ts` ist wieder grün (11/11). Der Test kannte zwei gewollte Änderungen von main
  nicht: Am PC fährt die Chatsteuerung auf einen Griff ein (Hover nötig), und der Provider-Status steht unter „System“.
- Als Nächstes: Sichtprüfung am Gerät nach dem Rollout.

## Live-Stand (29.12.2026, 11:02)

Der Live-Hub läuft auf `7a53c6ac8` (Sessions-Eintrag und Alt+Super, Swarm-Leitstand, Sitzungssteuerung,
BUG-0487-Fix, Netz-Analyse, Chat-Fläche). Rollout: `kiosk-release.EzpXWt/rollout/2026-12-29-sammel`; der Hub
startete ohne Hänger und ohne Notfall, 14 Sessions wiederhergestellt. Eine wartende Codex-Session steht danach
auf `error` (`codex app-server` endete mit dem Neustart). evox2 und silenttz-server laufen weiter auf
`61f03c68f`. Offen: Sichtprüfung am Gerät, dafür die App einmal neu laden.

## Chat-Verlauf: Sachnamen und Löschen am ✕ (29.12.2026, `sim/P0061`)

Alle 14 Gespräche des Chat-Arbeitsplatzes tragen kurze Sachnamen (`title_source=manual`, der
Titel-Verschreiber überschreibt sie nicht); die Zeitstempel wurden aus den Ereignissen zurückgesetzt,
sonst steht die Liste komplett auf „gerade eben“. Am ✕ jeder Verlaufszeile geht ein Gespräch weg: ein
Tipfen fragt in der Zeile nach, das zweite löscht, „Behalten“ bricht ab. Nötig dabei: `deleteNow` lehnt
jede Sitzung ab, die im Hintergrund noch lebt (409) — die Fläche schließt vorher und löscht danach.
Verlauf und Löschen wohnen jetzt in `application/history-store.ts` (conversation.ts wieder 395 Zeilen).
Belegt: 20 gezielte Tests, Typecheck/Lint/check:i18n/check:max-lines/check:arch/check:di grün; Live-Ablauf
am laufenden Hub gespielt (angelegt → ✕ → Nachfrage → weg: Datenbankzeile, Worktree, Sitzungsordner).
Nebenbefund behoben: die Liste zeigte ein neu angelegtes Gespräch erst nach dem Neuladen.

## Hub-Start-Hänger (BUG-0487, 29.12.2026, `sim/P0053`)

Ursache im Test nachgestellt: verwaiste Worker-FIFOs blockierten Nodes Threadpool. Behoben mit `O_RDWR`, seit dem
Rollout um 11:02 live. bei erneutem Hänger zuerst die `wchan` der Hub-Threads lesen.
Netz-Tab: Alarme und Fehler öffnen „Neue Session“ mit Analyse-Auftrag (`sim/P0043`, PR #1995), noch nicht live.

## Session und Paketprüfung (29.12.2026, sim/P0056)

Die Glocke bündelt gleiche Fehler und Warnungen je Host und Sitzung und zeigt den Lesestand vor dem Öffnen.
Filter Alle und Neu sowie zwei Stunden Ruhe für identische In-App-Hinweise lokal geprüft (P0056 V7–V8).
Beim Abgleich mit main erhielt diese Akte P0056. Routeninventar und 76 weitere Tests grün.

Die Chat-Karte für neue API-Zugänge ist lokal für die eigene Sitzung getestet (ADR-0183).
Die Paketprüfung ist ab Werk aus. Im aktiven Traumzyklus sind Stunde, Prüfquelle und optionales
Modell einstellbar. Erst Ja in der Glocke sendet einen Titel an GitHub. 48 gezielte Tests und
fünf Chromium-Fälle grün, externe Dienste simuliert. Die vorigen Änderungen am Desktopdialog
und an der Chatsteuerung bleiben erhalten.

Offen bleiben Rollout und Live-Abnahme. Der laufende Hub weist den Vorschlag noch mit 403 ab.
Live-Abgleich über hub-lesen erfolgreich. Von 29 Fehlern betreffen 23 den Fetch von origin/main bei voidz.
Je zwei Meldungen betreffen Netz, Kontingent und Adapter. github-issues und paket-modell fehlen.
## ARTEX: drei LLM-Profile angelegt, Schlüssel fehlen noch (29.12.2026, `sim/P0061`)

ARTEX läuft auf `127.0.0.1:8087` (health ok). Profile: `halogen` (Flash Next,
Schlüssel gesetzt), `glimmer` (Evo-Gateway, `muse-glimmer-1.5-30b-uncensored`)
und `deepseek` (api.deepseek.com, `deepseek-flash`) — letztere beiden als
Schalen ohne Schlüssel, weil der Vermittler sie nicht injizieren kann (Broker
bindet nur `127.0.0.1`, Container erreicht die Ports nicht; `av-zugang` hat
kein Inject-Kommando). Nächster Schritt: Schlüssel in der ARTEX-Konsole
nachtragen. Doku `docs/pentest-seite.md` korrigiert (8087, `artex.key`,
`llmProfile: halogen`). Kein Vermittler-Zugang für ARTEX nötig: Login ist
Passwort→JWT, der Hub-Adapter loggt per `credentialsFile` ein. Offen: visuelle
Live-Anzeige laufender Läufe auf der Pentest-Seite (Zwischenstatus/Fortschritt
wird im Adapter verworfen) — Entscheidung des Nutzers ausstehend.

## Chat-Knöpfe am PC: Meldung nicht reproduziert, ein Weg behoben (29.12.2026, `sim/P0052`, BUG-0515)

## Swarm-Leitstand mit Workflow-Besetzung (29.12.2026, sim/P0054, sim/P0055, ADR-0182)

PR #2007 (Entwurf, Branch `feat/swarm-workflow-besetzung`), nicht live. P103 ist abgeschlossen
(Retro in `epics/done/EPIC-P103-rahmen-a-leitstand.md`, Geräteabnahme T000.55). Swarms laufen ohne
Koordinator aus einem Workflow oder der Learning-Loop. Harness und Modell gelten je Phase, Skill oder
Aufgabe, Vorrang Aufgabe > Skill > Phase > Workflow. Skills setzt nur der Mensch, ein fehlender Skill
stoppt den Worker-Start. Die Sternkarte zeigt Phasen-Bahnen mit Zustandsanimationen.
Belegt: swarm.spec.ts 20/20 (desktop, mobile), 93 Unit-Tests, Prüfskripte grün.

Offen: P111 bleibt gesperrt: V2-Negativtest, V4-Restore-Test und V7 brauchen Handgriffe am NetBird-Netz,
V10 einen Dienstnutzer. P117 T117.18/.19 warten auf T000.62 (echte Konten und Budget).
BUG-0516: Akten- und ADR-Nummern kollidieren zwischen parallelen Zweigen.

## Chat-Knöpfe am PC: Meldung nicht reproduziert, ein Weg behoben (29.12.2026, `sim/P0054`, BUG-0516)

Die Chat-Einstiege (Kopfzeile, Seitenleiste, Kachel) waren am PC laut Meldung weg. Am Live-Stand `e998acfbd`
und auf main sind sie in frischen Profilen überall da, auch im Fenster „Bildschirm 2“ und im echten Fenster
(Aufnahme 09:44 Uhr). Belegt ist ein Weg: Scheitert der Abruf von `/api/chat/profile` beim Start, blieben alle
drei bis zum Neuladen weg (behoben, #2010). Dieser Weg war aber nicht die Meldung: Das Journal zeigt am PC
jeden Profil-Abruf mit 200 und keine Lücke. Offen: welches Fenster der Nutzer meinte.

## Chat-Flaeche: sechs Funde aus der Nutzung (29.12.2026, `sim/P0049`)

Uhrzeit an jeder Blase; die Statuszeile nennt, was gerade geschieht (suchen / lesen /
erledigen) statt eines ewigen „Ich pruefe etwas“; „Woher diese Antwort?“ zeigt zuerst in
Alltagsworten, was der Zug getan hat und hält Adapter, Ordner und Kennung dahinter;
Vorlesen spricht auch ohne Sprachdienst am Hub (Stimme des Geraets); die Flaeche rollt nach
dem Fragen mit; ein Vorschlag ohne Fragesatz traegt kein Fragezeichen. Dazu: Quellen-Pills sind
echte Links, Dateien und Bilder des Unterhaltungsordners werden klickbar bzw. sichtbar, und eine
angesprochene Video-Adresse wird eine Karte, deren Spieler erst nach dem Klick (cookie-frei)
laedt.

## Chat-Fläche: Zuhören bis zum Knopfdruck, Vorschläge ohne Selbstwiederholung (29.12.2026, `sim/P0048`)

Nutzerwunsch: das Mikrofon im Chat soll mitlaufen und von Hand beendet werden, und die
Vorschlagsfragen sollen nicht die Fragen wiederholen, die die Antwort selbst schon stellt.
Die gemeinsame Erkennung hat jetzt ein durchgehendes Zuhören (kein Zeitlimit, kein Ende beim
ersten Stück); die Alltagsweisung schließt Selbstwiederholungen und allgemeine Angebote aus,
und die Fläche filtert wortgleiche Wiederholungen zusätzlich heraus. Beleg: 9/9, 2/2 und 6/6
Prüfungen plus Browsernachweis (Knopf bleibt an bis zum zweiten Drücken, Text bleibt stehen).


## Chat-Fläche: Nachlese der letzten Änderungen (29.12.2026, `sim/P0047`)

Nach dem Zusammenführen wurde die eigene Arbeit noch einmal komplett gelesen. Drei Funde:
ein gemeldetes Merkmal (ruhiger Strich an der wachsenden Antwort) war nie im Code; fehl-
geschlagene Volltext-Anfragen blieben über den Wechsel der Unterhaltung gemerkt und schnitten
dort eine holbare Antwort ab; und eine nicht holbare lange Antwort stand doppelt in der Fläche.
Alle drei korrigiert. Beleg: zwei neue Tests sind vorher rot, nachher 16/16 grün; der Strich
ist im Browser nachgemessen (45 → 1015 → 1820 Zeichen, danach eine Blase pro Antwort).


## Sessions-Übersicht: fehlender Eintrag und Alt+Super (29.12.2026, `sim/P0045`)

Der Eintrag „Sessions“ fehlte am PC, weil er in der gespeicherten Seitenleiste ausgeblendet war; kein
Codefehler. Gespeicherte Stände holen ihn jetzt einmal unter „Start“ zurück (V2). Neu: Alt+Super kurz antippen öffnet die Übersicht
(Unit- und Browser-Test). Offen: an echter Tastatur unter Hyprland prüfen, danach ausrollen. Netz: die
nächtliche Beobachtung steht pausiert unter „Automationen“, `netz.sollDatei` ist am Live-Hub nicht gesetzt.

## Netz: Fehler direkt analysieren (29.12.2026, `sim/P0043`)

Alarme, Host-Meldungen und fehlgeschlagene Dienste sind anklickbar und öffnen „Neue Session“ mit vorbereitetem
Analyse-Auftrag (erst lesen, Ursache belegen, ändern erst nach Freigabe). Plattenwerte gerundet, ungemessene Hosts
grau statt grün. Noch nicht live. Als Nächstes: BUG-0487 (Hub hängt beim Start vor `listening`).

## EPIC-P131 Inferenz-Seite: alle Modelle, Echtzeitwerte (29.12.2026, Go erteilt)

Nutzerauftrag: die Inferenz-Seite soll neben Halogen die Modelle des Evo erkennen und ihre Echtzeitwerte zeigen;
Nachtrag: Inferenz-Schicht und Sonde abgekapselt für jede künftige Engine. **Sonde am Evo 29.12.: `loom-serve` meldet
`/metrics` mit Token-Zählern, Live-Zustand und TTFT-Histogramm — die Epic-Annahme war falsch; Stufe 1 gilt, echte „tok/s“**
(`sim/P0059`). T131.1–T131.8 gemergt (#2021, #2022, #2024, #2027, #2028, #2030, #2032, #2035, #2037).
**Am Evo ausgeliefert (29.12., 22:10–22:18 MEZ):** Pool, Brücke mit Tafel; drei Funde beim Ausliefern behoben —
`install.sh` vergaß die zwei neuen Module (#2053, gemergt), Brücke hielt im Leerlauf den alten Stand („lädt“ nie
sichtbar), Pool bat die Engine nicht um `usage` (beides #2054, offen). Live belegt: Kaltstart 3,2–6,0 s, „lädt“ ab
+1,4 s; Token je Antwort gefüllt; zwei Modelle zugleich — unabhängige Zähler, 82 und 78 tok/s, `aktiv` ≤ 1
(`docs/messlauf/2026-12-29-evo-tafel-live.md`, `sim/P0059` V2). **Blockiert: Hub-Rollout** — der Live-Checkout
`kiosk-release.EzpXWt/AncientVoid` trägt uncommittete Arbeit einer anderen Session (Studio-Routen, `policy-operations.ts`,
`ANCIENTVOID_STUDIO=1`; `runtimeDirty: true`); das Rollout-Skript bricht bei unsauberem Checkout ab. Bis der Hub auf
main steht, zeigt die Seite die Evo-Modelle nicht; dann noch `kind: "pool"` in die Live-Konfiguration und der Screenshot.

## Evo-Modelle über pi: Werkzeuge wieder nutzbar (29.12.2026, `sim/P0042`, BUG-0511)

Muse Glimmer schrieb den Werkzeugnamen mit Namensraum (`bash.bash`, je nach Prompt 8 von 8), pi kannte
ihn nicht, und jede Session stoppte am ersten Aufruf. Der Pool löst den Namen jetzt an der
Werkzeugliste der Anfrage auf und schreibt `evo rename` ins Journal (Issue #1989). Der Pool auf dem
Evo läuft mit dem Fix: 8 von 8 `bash`, pi führt `bash` und `read` aus. Der Zugang `evo` stand am
29.12.2026 wieder (`av-zugang check evo` OK, 00:31 Uhr); `evo-securesight` und `evo-qwen` sind nicht
neu geprüft. Offen: Die Brücke auf dem Hub-Rechner steht noch auf dem 26.12.2026 —
`bash scripts/evo/install.sh` holt sie auf main. Die zwei betroffenen Sessions neu starten statt
fortsetzen: Ihre Historie enthält die Fehlaufrufe.
## Chat-Fläche: fünf Nutzerwünsche (28.12.2026, `sim/P0044`, ADR-0179)

Fünf Punkte aus der Rückmeldung zur Chat-Fläche, jeweils im Browser geprüft (1280x720 und 390x844):

1. **Einstellungen immer sichtbar** — die Schubladen lagen im Gespraechsstrom und verschwanden
   beim Lesen. `ChatFrame.tsx` rahmt die Flaeche: Verlauf links, Einstellungen rechts als eigenes
   Feld. Nachweis: Gespraech bis 14.565 px gescrollt, Dialog oeffnet sich vollstaendig im
   Sichtbaren und ist erreichbar.
2. **Mitlaufende Antwort** — der Hub schickt Teiltexte seit ADR-0083, der Chat hat sie nie
   angenommen. `tail.ts` gibt sie weiter, `domain/live-text.ts` fuellt sie zur Blase. Nachweis:
   0 → 132 → 1897 Zeichen in zwelf Sekunden, Uebergabe ohne Doppelung.
3. **Folgefragen vom Modell** — ADR-0179: die Alltagsweisung setzt eine Zeile
   `Folgefragen: … | … | …`, `domain/followup-line.ts` macht Knöpfe daraus, feste Aktionen bleiben
   der Ausweich.
4. **Verlauf als Leiste** — auf dem Desktop standardmäßig offen und einklappbar, auf dem Handy zu
   und als Ebene oeffnbar.
5. **Ehrlicher Status** — „Ich pruefe etwas“ erschien ohne Pruefung; jetzt „Ich schreibe eine
   Antwort“, „Ich pruefe etwas“ nur bei Werkzeugereignissen, und waehrend die Antwort waechst steht
   kein Statustext.

Nebenbefund und behoben (`sim/P0044`):

**Mikrofon im Chat (`sim/P0046`):** der Chat hatte eine eigene Aufnahme und fragte nur den Hub —
dieser Hub hat keine lokale Erkennung, also begann nie eine Aufnahme (24 Stunden Protokoll: kein
einziger Erkennungs-Aufruf vom Chat). Jetzt hört der Chat über dieselbe Stelle wie das Diktat
der Arbeitsfläche: Quelle, Wahl und Gründe sind eins, die eigene Aufnahme ist weg. Nachweis im
Browser: eine Erkennungs-Instanz des Browsers entsteht, Sprache gesetzt, ehrlicher Hinweis statt
Stillschweigen; Tests `speech-port.test.ts` (3) und `speech-probe.test.ts` (4). ausgelagerte Antworten (K5) wurden nur beim Verbinden
nachgeladen, live eingetroffene blieben angeschnitten stehen (260 von 4117 Zeichen).

## Chats starten in Alltagssprache (28.12.2026, `sim/P0035`, ADR-0177)

Chat-Sitzungen (Adapter und Projekt aus `chat` in `hub.config.json`) bekommen keinen
Werkstatt-Block mehr: keine Sitzungsregeln, keine Learning-Loop, keine Fortschrittsdatei, keine
Plan-Meldung. Stattdessen hängt der Hub die Alltags-Weisung aus `contracts/chat/face.ts` an — ohne
Dateinamen, Git-Wörter, Akten und Fehler-Nummern, mit Nachfragen statt eigener Werkstatt-Arbeit.
Beweis: `apps/hub/test/features/sessions/chat-face.test.ts` (3 Fälle am Adapter-Prompt) und zwei
frische Sitzungen am laufenden Hub; Antworten enthielten kein Technik-Wort. Arbeitssitzungen sind
unverändert (`session-rules.test.ts` 11/11 grün).
Nachbesserung im Selbstreview: die Weisung schreibt keine Antwortlänge mehr vor — die Oberfläche
wählt sie — und die Chat-Erkennung vergleicht aufgelöste Ordnerpfade. Bewiesen an einer frischen
Sitzung mit ausführlicher Antwortlänge: 4444 Zeichen, 16 Absätze, kein Technik-Wort.
Nicht hochgeladen: main ist lokal drei Schritte voraus und vier zurück.

## System-Seite, Provider-Status, EPIC-P95 (28.12.2026)

Seitenleiste: ein Eintrag „System“ für Provider-Status, Netz, Statistik, Pentest, Release-Notes und PC (PR #1977).
Terminal-Ladefehler nach Hub-Update behoben (`sim/P0036`, PR #1971, gemergt). Harness-Versionen je Adapter aus dem
echten Programm (PR #1973). Netz zeigt Platten- und Swap-Werte der Peers aus deren Host-Metriken (PR #1974, gemergt);
Die Peers sind seit dem 29.12. aktualisiert.
EPIC-P95 abgeschlossen für claude/codex und lokale Engines (`sim/P0040`, ADR-0178): Kontingentbalken mit Rest und
Neustart, Stand überlebt Hub-Neustart (`<dataDir>/usage-snapshots.json`), Ø-Strom 5 h/7 d je Engine-Rechner.
Seit 29.12.: GLM-Kontingent und DeepSeek-Guthaben als eigene Karten (`accountQuota` in der Hub-Config, `sim/P0041`);

## EVO (28.12.2026, P0029 V5/V6)

Gemma und Muse haben mit Pi und OpenCode live geantwortet. Der Netzweg steht.
Schutz gegen parallele Abbrüche und überlappende Starts sowie automatisches Nachprüfen
sind im Arbeitsbaum getestet. Keine Produktivdienste neu gestartet.
[Nächste Schritte](docs/2026-12-28_p129-manuelle-abnahme.md).

## P129 (28.12.2026)

[Plan und Nachweise](epics/EPIC-P129-sessionstart-companions-harnesses.md). Gemergt mit
Companions, Sessionliste, Startdialog, bedarfsgeladenem Harness-Katalog und Harness-Vergleich.
P0038: Die echte `trials.csv.gz` (165.425 Versuche, 29 Harnesses) lässt sich importieren
(Limit jetzt 128 MiB, 15 von 18 Vergleichen rangierbar). ACP-Handshake bestanden: Qwen Code
(`qwen-code`), Vibe, Goose, Cline, OpenHands, Crush, FreeHand. Offen: Kimi Code CLI statt des
eingestellten kimi-cli, OpenClaw-Gateway, OPPi (kein ACP), Einträge in `hub.config.json`.
P0039 (Startdialog, vormals P0036) bleibt wegen streuender Latenz offen. Die Chat-Blase braucht `chat.enabled` und
`chat.adapter` in der Hub-Config, live fehlt der Block.

## Routing-Journal (28.12.2026, EPIC-P102 T102.4)

Journal mit Rückmeldung (`apps/hub/src/features/routing/`) und Router-Datensatz mit Rechtefeld je Merkmal
(`packages/contracts/src/routing/`, Nachtrag in ADR-0159). Noch ruft niemand das Journal auf: Das kommt mit T102.6
(Swarm) und T102.8 (ralph); erst dann ist AC-P102-4 „jede Entscheidung“ erfüllt.
Der lokale Branch `feat/p102-routing-stufe-1` (ungepusht) ist nicht übernommen: Für T102.6 bis T102.9 enthält er nur
Testdateien, die ihre Funktionen selbst definieren.
T102.5 (Skill-Karten, Skill-Treue, S-Stichprobe als reine Regeln) ist darauf gestapelt; der Dispatch ruft sie erst mit
T102.6.
Von T102.6 ist nur das Plan-Lesen gebaut (PR #1968, AC-P102-17). Nächstes: Klasse, Risiko und Prüfbefehl im Plan,
Policy-Datei und Verfügbarkeit verdrahten, Dispatch über `routeTask` samt Journal, 🧍-Gates.
Nebenbei: PR #1964 (Bug-Akten), #1965 (BUG-0501), #1966 (BUG-0497/0498). Beim Menschen: BUG-0438 (darf der Hub den
alten cliamp-Daemon beenden?).

## Sessions-Modal: Karten (28.12.2026, `sim/P0032`, BUG-0510)

Git-Kürzel stehen in einer Zeile, die überfahrene Karte hebt sich mit glühendem Rand ab. Anheften, Archivieren und Löschen
liegen im Modal unter „⋯“ und im Rechtsklick. Der laufende Hub hat den Stand noch nicht.

## Netz-Cockpit und Traumzyklus (28.12.2026, EPIC-P110)

Umgesetzt: Peers, Seite „Netz“ mit Reiter „Träume“, Lesegeschwindigkeit, Prüfreihen, Traumlauf mit Freigaben, Push bei
`crit`, Anleitung `docs/netz-cockpit.md`, Automation „Netz: Nachtlauf beobachten“ (pausiert angelegt), eigene
Soll-Datei über `netz.sollDatei`. Automationen lassen sich löschen (BUG-0508).
Nächstes, beim Menschen: live nehmen, Automation aktivieren, drei Nächte ansehen; Soll-Datei lokal erzeugen.
Offen: Datenbank-Sammler und Grafana (T110.5), Seiten Agenten/Workflows/Datenbanken/Sicherheit (T110.14), SMART und
Hosts ohne Hub, Abschluss-Gate (T110.20). An einer gealterten SSD ist nichts gemessen.

## Laufzeit und Last (28.12.2026)

| Was | vorher | nachher | Nachweis |
|---|---|---|---|
| Laufender Hub: Hauptthread beschäftigt, 60 s Profil | 58 % | 15 % | `sim/P0017` |
| PR nach main mit E2E: Wartezeit (Median) | 36 min | unter 3 min | `sim/P0007`, ADR-0169 |
| Architektur-Guards (`check:architektur`, `-note1`) | 11,2 s, 7,9 s | 7,6 s, 4,7 s | `sim/P0008` |
| Pre-Push (lint, typecheck) mit warmem Cache | 53 s | 13 s | `sim/P0009` |
| Test-Hub-Start je E2E-Test (Median, Platte) | 2,0 s | 1,35 s | `sim/P0012` |

Verworfen: `TMPDIR` im RAM für Vitest in CI (4 %, `sim/P0013`), Trace und Video im Nightly aus (`sim/P0014`),
Vorlage für die Testwelten der Dark-Loop-Tests (Aufbau höchstens 12 % der `git`-Aufrufe der größten Datei),
Nachladen selten geöffneter PWA-Seiten (PR #1889): Die App muss ohne Netz funktionieren (`sim/P0018`).
Mehr E2E-Worker im Nightly ist nicht gemessen.

## Übrig gebliebene Testprozesse (28.12.2026, `sim/P0023`)

Zwei Ursachen, beide im Produkt und behoben: Der Hub beendete laufende Befehle weder beim Stopp noch beim Archivieren
oder Löschen (BUG-0494); die Freigabe-Brücke lief nach dem Ende von claude bis zu eine Stunde weiter (BUG-0493).
Nachweis: Die Spec mit den Dauerbefehlen 18 → 0 Überlebende, die Specs mit offenen Freigaben 31 → 0. Das E2E-Harness
räumt Reste im Temp-Ordner eines Tests jetzt weg und meldet sie als „Testrest beendet“ — taucht die Zeile auf, ist eine
neue Quelle da. Stürzt der Hub ab (`SIGKILL`), bleiben seine Befehle weiterhin stehen.

## Sessions überleben den Neustart (28.12.2026, `sim/P0024`)

BUG-0499: Der Wiederanlauf beendete bei Manifest-Freigabe und externer Hintergrundarbeit den laufenden Agenten; nach einem
Rechner-Neustart hing eine offene Freigabe für immer. Regel seitdem: Kein Zweig übergeht einen lebenden Worker, ohne
Worker wird fortgesetzt. Wächter: `e2e/specs/recovery-sessions.spec.ts`. Der laufende Hub hat den Stand noch nicht.

## Arbeitsplan der Session (28.12.2026, `sim/P0027`, ADR-0174)

Gebaut auf `feat/session-fortschritt`, noch nicht gemergt: Der Hub kennt den Plan jeder Session und zeigt ihn nach Zugende,
Verdichtung und Neustart. Claude Code, pi und FreeHand sind live geprüft, Codex und OpenCode nur am Protokoll, Cursor ohne
Mitschnitt. FreeHand braucht `planTool: false` in seiner Registrierung. Von selbst planen Claude und pi erst mit eingeschalteten
Sitzungsregeln (6 von 6 Läufen, ohne 0 von 2).
Neu sind `hubctl plan` und `hubctl checkpoint`; Letzteres ersetzt hier genau einen Abschnitt. Der Wortlaut der Sitzungsregeln
(Fassung 2) braucht einen menschlichen Blick.

## Chat und To-do in jeder Sitzung (28.12.2026, PR #1959, `sim/P0033`, `sim/P0034`)

Die Kopfzeile einer geöffneten Sitzung erhält dieselbe Chat-Blase wie die Übersicht. Der
Plan-Zähler zeigt jetzt `☑` statt nur eine Zahl. Live auf `https://cachyos-ai.taila03493.ts.net/`
fehlte die Blase zusätzlich, weil die Produktivkonfiguration kein `chat`-Feld enthielt. Nach
Ergänzung und Neustart meldet `/api/chat/profile` `enabled:true`; der Hub läuft auf main
`9a40e70e...` (PWA `dirty:false`). Die vier Aufgaben der aktuellen Sitzung sind sichtbar.

## Chat-Betrieb und Startzeiten (28.12.2026, PR #1820, `sim/P0030`, ADR-0175)

PR #1820 ist in main gemergt (`9677481d7`). Die Warteschätzung verbindet laufende Hub-Auslastung,
frühere Zugdauern und gemessene Startdauern. Der Hub liest Start- und Ready-Marken aus der jeweils
konfigurierten Installation und faltet Mediane pro Adapter, Engine und Modell. Auf diesem Rechner
erkannte `llm-switch` sieben Kombinationen; `paiton/q4pide` misst 141 s, was die Oberfläche als
`2 min 21 s` anzeigt. Ohne Quelle sagt sie ausdrücklich „keine Messwerte“. Der produktive Hub auf
Port 7373 läuft weiterhin `live/main-1228c` und muss für diese Funktionen erst ausgeliefert werden.

## Lokale Modelle im Formular (28.12.2026, `sim/P0029`)

Die Meldung im Formular stimmt jetzt: Der Hub reicht den Satz der Brücke durch, die Brücke nennt die Zeile von ssh
oder curl, nach dem Fehler steht keine alte Phase mehr (BUG-0505, BUG-0506, PR #1926). Der Ausfall selbst bleibt:
Das Mesh-Netz führt den Evo seit 10:24 Uhr als „Idle“, alle drei Vermittler-Zugänge scheitern mit `No route to host`.

## Offen

- EPIC-P131: Go erteilt (29.12.), #1996 + #2021 gemergt; PRs #2022, #2024, #2027, #2028, #2030, #2032, #2035 und der Doku-PR zu T131.9 offen (gestapelt). Alles ohne Evo möglich ist gebaut.
- **Hub-Rollout für EPIC-P131 (T131.9) läuft (29.12., 22:38 MEZ):** Einheit `av-rollout-2026-12-29-p131`, Protokoll `kiosk-release.EzpXWt/rollout/2026-12-29-p131/rollout.log`. Der Live-Checkout war sauber auf dem lokalen Studio-Commit `99c470b8c` (nicht gepusht, bewusst); das Skript mischt `origin/main` (`79869031d`) dort ein (Merge bleibt lokal), ergänzt `inference.engines` um `evo` (pool), baut die PWA und hebt den Hub mit Wachhund; Rückfall ist `99c470b8c` samt Config-Sicherung. Wartet (≤30 min) auf Leerlauf. Danach offen: Nachweis `/api/inference/sources` zeigt `evo:*`, Screenshot „in der App“ (AC-P131-15).
- PR #2054 offen: Brücke liest frisch bei Auftrag, Pool bittet um `usage` — beide Fixes sind am Evo schon live (aus dem Zweig installiert).
- **Deployment-Fenster am Evo:** T131.5/6 ändern Pool und Brücke; `bash scripts/evo/install.sh` startet beide neu und unterbricht laufende Antworten. Erst ausliefern, wenn `ps -C loom-serve` leer ist und der Parallellauf der anderen Session vorbei ist.
- Parallellauf zweier Modelle (`sim/P0059` V2): in zwei Fenstern (12:54–13:11 und 13:12–13:43 UTC) nicht beobachtet — kein Modell geladen. Kein weiterer Sampler; nach dem Deployment zeichnet die Tafel den nächsten Parallellauf von selbst auf.
- `sim/`: Akten-Nummern kollidieren, wenn parallele Sessions denselben Index hochzählen (P0035 und P0043 fremd doppelt auf main; meine Worktree-Akte dreimal kollidiert, jetzt P0065). Der Index wird per Skript gebaut, die Nummer aber von Hand vergeben — Vorschlag: Nummer beim Anlegen über den Hub reservieren oder aus dem Zeitstempel bilden (eigener Auftrag).
- `sim/P0065` (vormals P0043, P0053, P0063 — dreimal kollidiert; jeweils nächste freie Nummer): Frische Session-Worktrees haben kein `node_modules`
  und leihen die Pakete des nachhängenden Haupt-Checkouts — der pre-push-Hook meldet dann fremde TypeScript-Fehler. `npm ci`
  im Worktree hilft (6 s). Der Hinweis steht seit V2 in den Skills `gates` und `git-workflow`; Wirkung offen — misst die
  nächste frische Worktree-Session (Erwartung steht in der Akte).
- `sim/`: P0035 und P0043 sind auf main weiterhin doppelt (fremde Akten, parallel angelegt) — der Index führt je zwei Zeilen.
- `sim/P0043`: Frische Session-Worktrees haben kein `node_modules` und leihen die Pakete des nachhängenden
  Haupt-Checkouts — der pre-push-Hook meldet dann fremde TypeScript-Fehler. `npm ci` im Worktree hilft (6 s).
  Der Hinweis steht seit V2 in den Skills `gates` und `git-workflow`; Wirkung offen — misst die nächste frische
  Worktree-Session (Erwartung steht in der Akte).
- Der produktive Hub läuft noch `live/main-1228c`; er braucht einen Neustart/Auslieferung auf main,
  damit Session-Plan und dynamische Startzeiten dort sichtbar werden.
- Der Wächter setzt `automerge` auf jeden PR, der kein Entwurf ist, auch in den Kreuzfreigabe-Bereichen
  (`.github/**`, ADRs). Dort hält bisher nur das Entfernen des Labels von Hand.
- BUG-0441: `stt-modus` und `stt-routes` gehärtet (`sim/P0025`); zwei E2E-Fälle ohne Fehlerbild bleiben.
- Der Weg zum Evo steht seit 28.12.2026, 10:24 Uhr: `sudo systemctl restart netbird` auf dem Hub-Rechner oder am Evo,
  dann `av-zugang check evo`; die neue Brücke kommt mit `bash scripts/evo/install.sh` (`sim/P0029`).
- E2E läuft für main nur noch im Nightly. Ein Hänger in #1889 fiel erst im vollen E2E-Lauf auf, nicht in Unit-Tests.
  Ein roter Nightly braucht jemanden, der ihn liest.
- Im Hub-Profil bleiben `tmux list-sessions` und die `git`-Messung des Arbeitsstands die größten Posten, bei 15 % Last.
- `3d-tiefe.spec.ts:78` reißt unter parallelen Workern gelegentlich seine 200-ms-Messlatte (`sim/P0025`).
- Der Nightly-Job `vitest-full` war am 27.12. rot; das Log ist über den Vermittler nicht abrufbar. Zu Testfristen unter
  CI-Last gibt es die Akten BUG-0497 und BUG-0498 einer anderen Session.
- PRs nach main fahren nur `vitest --changed`; Ratchet-Brüche können so auf main landen. `ci-voll` fährt alles.

## Arbeitsplatz P128 (28.12.2026)

Alle sechs Pakete laut EPIC-P128 sind gebaut: Öffnen im zuletzt gewählten Fenster mit Tausch, das
Sessions-Modal, die Vorgabe der Seitenleiste, der Würfel überall, der Hintergrund mit Schaltern, weitere Bildschirme
mit eigenem Layout, Kürzel lernen und Befehl sprechen, Terminal, Dateieditor und Notizen (`sim/P0002`, `sim/P0003`),
Provider-Status (`sim/P0020`) und Automationen (`sim/P0021`).
Als Nächstes P118 für den Zustand je lokalem Modell.
Offen am Gerät: T000.82 bis T000.86, darunter K2 mit drei Bildschirmen und K6 beim Befehl.
Entwürfe: `sim/P0015`, Kürzel: `sim/P0016`. Formatieren im Editor: `sim/P0022`. Übersicht einklappen: `sim/P0026`.
Notizen im gewählten Aufbau: `sim/P0028`.


## Eigene Bilder in /chat: ansehen und speichern (2026-12-30, `sim/P0077`, ADR-0197)

**Auftrag (Kai):** „Die Bilder die ich in /chat reinpaste kann ich nicht vergrößern, oder auch
downbloaden wenn ich draufklicke.“

**Gemessen (ausgelieferter Stand c39d94230, 390x840):**
- Vorschau in der Eingabekarte ist ein nacktes `<img>` (`ChatComposer.tsx:158`) — kein Klickpunkt.
- Anhang einer gesendeten Frage ist ein `<a href="#/sessions/<id>/anhang/<id>">` (`AttachmentChip.tsx`).
  Der Klick ändert die URL; die Chat-Fläche bleibt unverändert stehen, es erscheint kein Bild und kein
  Speichern-Knopf. Auch `#/anhang/<id>` direkt lässt die Chat-Fläche stehen (Hauptfenster entscheidet
  nach `route.view`, die Chat-Ansicht gewinnt).

**Vermutung:** Die Großansicht fehlt nicht im Ganzen — sie ist in /chat schon vorhanden
(`useChatImage` + `ports.renderLightbox` mit Speichern-Link, genutzt für Bilder in Antworten,
`ChatSurface.tsx:297`). Nur die eigenen Bild-Anhänge (Eingabe-Vorschau und Chips der Frage) nutzen sie
nicht, sondern den Weg der klassischen Ansicht, der in der Chat-Ansicht ins Leere läuft.

**Erwartung vor dem Test:** wenn die eigenen Bild-Anhänge dieselbe Großansicht bekommen, öffnet ein Tipp
darauf ein Bild in der Unterhaltung mit Speichern-Knopf, ohne dass die URL sich ändert.

**Plan (kein neues Konzept, alles vorhandene Bausteine):**
1. `AttachmentChip.tsx`: bei Bild-Anhängen kein Sprung, sondern ein Knopf, der `onShow({url, name})`
   aufruft — dieselde aufgelöste Quelle, die die Vorschau schon holt. Dokumente bleiben unverändert.
2. `ChatThread.tsx` / `ChatSurface.tsx`: `onShow` = `image.show` (vorhandener Zustand + Lightbox-Port).
3. `ChatComposer.tsx`: die Vorschau in der Eingabekarte wird ein Knopf auf dieselbe Großansicht
   (Ortsadresse der Datei, Speichern heißt die Datei wie sie heißt).
4. Prüfen: render-Test für den Chip (Bild ruft `onShow`, Dokument behält den Sprung), dann Buildersicht
   390x844 und 1280x720 mit eingefügtem Bild: Tipp auf die Vorschau, Tipp auf den Chip, Speichern-Link.

**Grenze:** Nicht Bilder bleiben wie sie sind (Sprung in die klassische Ansicht) — der Auftrag sind
Bilder; die Datei-Ansicht in /chat ist eine eigene, offene Frage.

**Ergebnis (Buildersicht Vite 5202, echter Hub, 390x844):** der Chip eines eigenen Bildes öffnet die
Großansicht **in der Unterhaltung** — ein Bild und ein `<a download>` im Licht, `location.hash` bleibt
`#/chat/…`; die Einfüge-Vorschau ist ein Knopf („… vergrößern“) und öffnet dasselbe mit dem echten
Dateinamen als Ziel. Die Vorschau-Knöpfe sind 44 px erreichbar, Fokus sichtbar. Wächter grün
(`check:max-lines` Required: ChatSurface/ChatComposer wieder unter 300 Zeilen). Nicht nachgewiesen: der
echte Upload in der Automatisierung (agentischer Token 403 auf `POST /api/attachments`) — für die
Einfüge-Vorschau war er eingesetzt, die Bild- und Speicherwege liefen gegen echte Anhänge einer echten
Unterhaltung.

