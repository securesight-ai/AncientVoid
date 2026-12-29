# EPIC-P103 — Rahmen A und Leitstand: Fünf Bereiche, Session-Kopf, Swarms & Automationen

**Status:** abgeschlossen 29.12.2026 (Retro unten; Geräteabnahme nach P000 T000.55) — zuvor in Arbeit (A–C seit 16.12.2026) — Phase A–C starten nach Landung von P101, Phase D–E zusätzlich nach `lo`-Freigabe der Swarms-/Automationen-Screens · **Phase:** P103 · **Dauer:** 2–3 Agenten-Wochen · **Abhängigkeit:** [P101](EPIC-P101-architektur-feature-schichten.md) (Zielstruktur `apps/pwa/src/app/` und `features/*`; Abschluss mit #1259) und [P99](EPIC-P99-mockup-werkstatt-design-planung.md) (Entwurfssätze; Entscheidungen vom 03.12.2026). P30/P31 bleiben On hold. · **Tracker:** [#740](https://github.com/securesight-ai/AncientVoid/issues/740).

Quelle: Nutzerauftrag 04.12.2026 — „Was ist aus unseren Entwürfen geworden für die
Swarms, die Fabric-Icons und die verbesserte Menüführung? Das UI sieht noch alt aus."
Befund am selben Tag: entschieden, aber nicht umgesetzt.

**Nachtrag 20.12.2026 (Nutzerauftrag, [#1496](https://github.com/securesight-ai/AncientVoid/pull/1496)):**
Die Automationen-Seite ist vor der `lo`-Freigabe neu gegliedert (Abschnitte Aufgabe,
Zeitplan und Details; einmalige Sessions aufklappbar), ebenso Swarms (Fortschritt je
Swarm) und Fabric (Projektkarten). Das weicht von §3 ab: Die temporäre Session bleibt,
„Externe Jobs“ stehen offen, das Anlegen läuft in einem Formular. T103.13–T103.15 bleiben
offen und greifen von diesem Stand aus.

| Entwurf | Entscheidung | Stand im Code |
|---|---|---|
| Icons Swarm/Fabric ([`2026-12-02_swarm-automationen`](../docs/mockups/2026-12-02_swarm-automationen)) | Swarm = S1 Wabe, Fabric = F1 Pyramide (03.12.) | **fehlt** — beide nutzen `teams` |
| Navigation A und Session-Kopf A ([`2026-12-03_navigation`](../docs/mockups/2026-12-03_navigation)) | Rahmen A (Fünf Bereiche), Kopf A (Drei Zeilen) (03.12.) | **fehlt** — zwei Kataloge (16 flach + 13 im Mehr-Blatt), keine Status-Pille |
| Fenster ([`2026-12-03_fenster`](../docs/mockups/2026-12-03_fenster)) | Wechsler A ohne Griff | umgesetzt (#731, `PhoneWindows.tsx`) |
| Swarms & Automationen im Leitstand | Richtung 1 Leitstand | `lo`-Screens seit #739; UI **fehlt** |

## 1. Ziel

Die entschiedenen Entwürfe stehen in der PWA — auf Handy, Tablet und PC mit
demselben Modell: fünf Bereiche überall gleich, ein Ort für den Hub-Zustand,
ein Session-Kopf mit Menü in Gruppen, Swarms und Automationen als Leitstand,
der auf einen Blick sagt, was läuft, was wartet und was der Nutzer als Nächstes
tun muss. Es geht keine Funktion verloren (Leitplanke E10 aus
[P43](EPIC-P43-ux-next-level.md)): jedes heutige Ziel hat einen neuen Ort,
höchstens zwei Tipps entfernt.

## 2. Scope (In / Out)

**In**

- PWA-Rahmen (`apps/pwa/src/app/`): ein Katalog für Leiste, Dock und Mehr-Sheet;
  Kopf mit Suche und einer Status-Pille; die PC-Statusleiste entfällt.
- Session-Kopf (`apps/pwa/src/features/session/presentation/`): drei Zeilen,
  „Steuern“ am Handy, Menü „⋯“ in Gruppen.
- Icons in `apps/pwa/src/shared/ui/TabIcon.tsx`: `swarms`, `fabric`.
- `features/swarm/*` und `features/automations/*` nach den `lo`-Screens.
- i18n de/en je Feature; E2E-Specs; Funktionsinventar; Geräteabnahme nach P000.

**Out**

- Neue Hub-Routen oder Verträge für Swarms/Automationen: die Phasen „Prüfung“ und
  „Lieferung“ werden aus `status` und `archived` abgeleitet, der Start- und
  Speicher-Payload bleibt unverändert (`SwarmStart`, `AutomationDefinition`).
- Neue Befehlspalette: Strg K bleibt das vorhandene Feld, nur der Ort wechselt in
  den Kopf.
- Fenster (umgesetzt, #731), Fabric-UI (P96), Dark Factory, P30/P31.
- `hi`-Fassung der Entwürfe, Routen und Hashes (bleiben stabil).

## 3. Design-Details

### 3.1 Ein Katalog für alle Geräte

`apps/pwa/src/app/shell/areas.ts` ist die einzige Quelle. Die Reihenfolge der
Bereiche ist fest; Unterseiten lassen sich ausblenden (heutige Einstellung der
Leiste, `ancientvoid.sidebar.v1`).

| Bereich | Unterseiten (Routen aus `route.ts`) | Handy |
|---|---|---|
| Start | `dashboard` | Dock |
| Sessions | Session-Liste, nach Projekt gruppiert („Projektansicht“ heißt künftig „Sessions“) | Dock |
| Agenten | `swarms` · `fabric` · `automationen` | Dock „Agenten“, Unterseiten als Segment |
| Wissen | `vault` (Notizen) · `media` · `mockups` (Entwürfe) | „Mehr“ |
| System | `statistics` · `terminal` · `pentest` · `releasenotes` · `status` (Anbieter-Status) · `pc` | „Mehr“ |
| Konto | `settings` | „Mehr“; am PC unten in der Leiste |

Nicht in der Navigation: `new` (die ＋-Taste), `approvals` (Freigaben über die
Status-Pille; die Route bleibt), Dateibaum (Schalter: Kürzel und Ansicht-Menü),
3D-Tiefe (Schalter in Einstellungen → Darstellung, bereits vorhanden).

Am PC füllen Werkzeugseiten weiter die Detailspalte (`TOOL_PAGE_IDS`); das
Segment oben im Bereich wechselt sie. Am Handy-Dock stehen **Start · Sessions ·
＋ · Agenten · Mehr**; das Mehr-Sheet zeigt Wissen, System und Konto in
denselben Gruppen.

**Nachtrag 21.12.2026 (Nutzerentscheid):** Das Handy-Dock zeigt **Start ·
Dateibaum · ＋ · Terminal · Mehr**. Sessions und Agenten sind ins Mehr-Sheet
gewandert, das nun alle fünf Bereiche in Katalogordnung führt (Sessions ·
Agenten · Wissen · System · Konto); was direkt im Dock steht, wiederholt das
Blatt nicht. Die PC-Leiste ist unverändert. Specs `dock-visibility.spec.ts`,
`navigation.spec.ts`, `terminal.spec.ts`.

**Zweiter Nachtrag 21.12.2026 (Nutzerentscheid):** Der Sessions-Knopf steht
nicht mehr im Mehr-Blatt — unter der gleichnamigen Gruppen-Überschrift war er
eine Doppelung. Das Blatt führt am Handy vier Bereiche (Agenten · Wissen ·
System · Konto). Die nach Projekt gruppierte Liste „Sessions“ bleibt in der
PC-Leiste; am Handy sind die Sessions über die Übersicht (Start) mit ihrem
Filterfeld erreichbar.

### 3.2 Kopf und Status-Pille

Kopf: Marke · Suche/Befehl (Strg K; am Handy die Lupe) · **eine Status-Pille**
(Verbindungspunkt, Freigaben-Zahl, Glocke). Nyx bleibt das Gesicht der Pille.
Geöffnet zeigt die Pille, was heute die PC-Statusleiste und der Kopf zerstreut
melden: Hub (Verbunden, sonst „keine Verbindung, letzter Stand …“), Flotte,
Sessions nach Zustand, Freigaben öffnen, offene Fenster, Anbieter-Status.
`status-summary.ts` speist die Pille; `StatusBar.tsx` wird entfernt. Die Uhr
der Statusleiste entfällt — Zeitstempel stehen weiter an den Daten (K10).

### 3.3 Session-Kopf A

Drei feste Zeilen: **Identität und Steuerung** (Titel, Pause/Stopp; am Handy
ein Knopf „Steuern“ mit beiden) · **Kontext-Chips** · **Ansichten-Tabs**. Das
Menü „⋯“ ist gegliedert in **Session** (Umbenennen, Anheften, eigenes Fenster)
· **Main** (Main prüfen, Main einmischen) · **Gefahr** (Archivieren, Löschen —
zuletzt und abgesetzt). ⧉ bleibt am Handy im ⋮-Menü (Entscheidung Fenster-Satz).

### 3.4 Leitstand Swarms

- **Phasen-Schiene** Plan → Arbeit → Prüfung → Lieferung, abgeleitet in
  `features/swarm/domain/status.ts`: Plan = `planning`; Arbeit = `running`;
  Prüfung = `done` und nicht archiviert („fertig — dein Zug“); Lieferung =
  archiviert. `failed` und `cancelled` sind Endzustände mit eigener Form.
- **Rückfrage** (`awaiting_gate`) ist keine Phase: Amber-Kante an der Karte,
  Frage und Antwort-Knöpfe direkt in der Karte, dazu die Leiste „Du bist dran“
  über der Liste.
- Reihenfolge der Übersicht: Rückfrage → läuft → plant → fertig → fehlgeschlagen.
- Statuswort und Punkt stehen getrennt; die Karte zählt „n von m Aufgaben fertig“
  statt „0/0“.
- Start als Assistent in drei Schritten (Ziel · Team · Los): Adapter als
  Schalter, Koordinator als Auswahl, Modelle als Chips, Parallelität als Zähler.
- Am PC Liste und Auswahl nebeneinander; am Handy ist das Detail eine eigene Seite.

### 3.5 Leitstand Automationen

- **Zeitleiste der nächsten 24 Stunden** aus `nextOccurrences`, mit Lauf-Markern
  nach Zielart (Session, Swarm, Skript).
- **Planzeile**: Schalter (aktiv/aus über `automationSetEnabled` mit
  `generation`), Name, Art, Zeitplan, nächster Lauf, letztes Ergebnis.
- Ein unklarer Start ohne Referenz (`unknown`, ADR-0072) steht mit „Prüfen“ vorn;
  Aufgeben bleibt nur dort möglich.
- „Temporäre Session“ entfällt — die ＋-Taste startet dieselbe Session ohne
  Automation-Claim. „Externe Jobs“ bleiben am Fuß als eigener, zugeklappter Block.
- Anlegen in drei Schritten (Was · Wann · Sichern); gespeichert ist eine neue
  Automation aus, Aktivieren bleibt ein eigener Schritt nach dem Terminvorschau.

### 3.6 Disziplin

Farbe ist nie alleiniges Signal (Form und Wort, P43); Amber nur für „du bist
dran“; Tippflächen ≥ 44 px; `prefers-reduced-motion`; K10 — offline bleibt der
letzte Stand mit Zeitstempel lesbar, Änderungen sind gesperrt; K2 — Polls der
Navigation und der Pille rendern den Session-Tail nicht neu.

## 4. Aufgaben (Checkliste T103.m)

Startcheck 16.12.2026 auf main 2fd66d660. P101-Abschluss auf main
mit 5c2c798cc (#1259). Offene PRs geprüft, keine konkurrierende Arbeit am
Bereichskatalog erkennbar. Parallele Hub-Sessions wegen HTTP 401 unbekannt.
Die Freigabe der Entwürfe für D/E (#739) bleibt gesondert zu prüfen.

#### T103.6 · Zielplan vor dem Umbau

IDs aus dem [Inventar](../docs/funktionsinventar.md). Die Tabelle beschreibt
den Sollzustand. Die Abnahme erfordert zusätzlich die Specs aus Phase B.

| Ziele | Heute | Neu |
|---|---|---|
| G01, G04, G24–31, G37–39, G49, G54–55, G61–63 | Start, Karten, Projekte | bleiben, zusätzlich Sessions nach Projekt |
| G02, G41, G45–48, G58 | ＋ oder Teilen | unverändert |
| G05, G07, G50, G52, Analyse, Entwürfe | Mehr oder Leiste | Wissen, mobil unter Mehr |
| G06, G08, G51, G53, G67, G84 | Swarms, Automationen, Fabric | Agenten mit drei Unterseiten |
| G09–18, G42–44, G70–71, G74, G79–80, 3D | Einstellungen, 3D auch im Dock | Konto → Einstellungen, 3D in Darstellung |
| G19–21b, G32, G34–35, G59, G65 | Kopf, Banner, Mehr, Direktlink | Status-Pille, Banner und Direktlink bleiben, Anbieter auch unter System |
| G22–23, G60, G64, G69 | ✦, Suchen, Tastatur | Suche im Kopf und Strg K |
| G72–73, G76, G78, G81, PC | Mehr oder Leiste | System, mobil unter Mehr |
| S01–02, S31, S68 | Chat und Verlauf | Chat mit Auge für den Stream (P113) |
| S11–16, S19–20, S35, S75, S84 | Session-Kopf und ⋯ | Identität und Steuerung, Kontext, Tabs, Menü nach Aktion gruppiert |
| S09, S32, S73, Projektansicht | Dateien, Dateibaum | Dateien bleiben, Baum als Ansicht und per Kürzel |
| P08 | Statusleiste | Status-Pille, Uhr entfällt |
| P09, P15 | Werkzeuge in Detailspalte und Fenster | über Bereich und Unterseite, Fenster bleibt |
| alle übrigen G-, S- und P-IDs | jeweiliger Inventarpfad | innerhalb der Zielseite unverändert, auch Direktlinks und Kürzel |

Stand 16.12.2026, lokal geprüft. Merge und CI je PR nachhalten.

- T103.1/.2 [#1271](https://github.com/securesight-ai/AncientVoid/pull/1271), Katalog und Zeichen.
- T103.3 [#1274](https://github.com/securesight-ai/AncientVoid/pull/1274), Leiste, feste Gruppen und konfigurierbare Unterseiten.
- T103.4 [#1275](https://github.com/securesight-ai/AncientVoid/pull/1275), Dock und Projektliste. Dateibaum und 3D bleiben bis zur gesicherten Ablösung als Schalter zugänglich.
- T103.5/.6 Status im Nyx-Blatt. navigation-desktop, overview-shell, nyx-blatt,
  nyx-fab, layout-desktop, Zoom, Fensterzahl, Glocke und alle drei Gruppen
  im Funktionsinventar gezielt geprüft. Kein unabhängiger Timer für die Uhr mehr.

### Phase A — Icons

- [x] **T103.1** [PR #1271](https://github.com/securesight-ai/AncientVoid/pull/1271). `TabIcon` erhält `swarms` (S1 Wabe) und `fabric` (F1 Pyramide);
  `teams` entfällt, alle Nutzer (Dock, Katalog, Session-Menüs) sind umgestellt.
  Messlatte: P43 (Zeichen ohne Farbe lesbar). Spec `e2e/specs/dock-visibility.spec.ts`.

### Phase B — Rahmen A

- [x] **T103.2** [PR #1271](https://github.com/securesight-ai/AncientVoid/pull/1271). Katalog `app/shell/areas.ts` mit Unit-Test (rot-dann-grün):
  fünf Bereiche in fester Reihenfolge, jede Route genau einem Bereich zugeordnet,
  Schalter sind keine Seiten, alte `ancientvoid.sidebar.v1`-Einträge mit
  entfernten IDs laden fehlerfrei. Messlatte: K7 (Einstellungen bleiben lesbar).
- [x] **T103.3** [PR #1274](https://github.com/securesight-ai/AncientVoid/pull/1274). PC-Leiste aus dem Katalog: Gruppen mit Unterseiten-Segment oben
  im Bereich, Einstellungen unten, Ausblenden bleibt. Specs
  `navigation-desktop.spec.ts`, `tool-pane.spec.ts`.
- [x] **T103.4** [PR #1275](https://github.com/securesight-ai/AncientVoid/pull/1275). Handy-Dock Start · Sessions · ＋ · Agenten · Mehr und das
  Mehr-Sheet in denselben Gruppen. Specs `navigation.spec.ts`,
  `dock-visibility.spec.ts`, `tablet-layout.spec.ts`.
- [x] **T103.5** [PR #1276](https://github.com/securesight-ai/AncientVoid/pull/1276). Kopf: Suche im Kopf, Status-Pille mit Aufklappfeld; Statusleiste
  am PC entfernt, nachdem T103.6 ihren Inhalt abdeckt. Specs
  `overview-shell.spec.ts`, `nyx-fab.spec.ts`, `nyx-blatt.spec.ts`.
- [x] **T103.6** [PR #1276](https://github.com/securesight-ai/AncientVoid/pull/1276). Erreichbarkeit: Tabelle „heute → neu“ für jedes Ziel aus
  `docs/funktionsinventar.md` (G-, S-, P-Gruppe), Dateibaum und 3D als Schalter;
  Specs `funktionsinventar.spec.ts`, `layout-desktop.spec.ts`. Messlatte: E10.

### Phase C — Session-Kopf

- [x] **T103.7** [PR #1277](https://github.com/securesight-ai/AncientVoid/pull/1277). Drei Zeilen Identität und Steuerung · Kontext-Chips ·
  Ansichten-Tabs; „Steuern“-Blatt am Handy. Specs `layout.spec.ts`,
  `layout-desktop.spec.ts`.
- [x] **T103.8** [PR #1277](https://github.com/securesight-ai/AncientVoid/pull/1277). Menü „⋯“ in Gruppen Session · Main · Gefahr. Spec `layout.spec.ts`.

Fortsetzung 29.12.2026 auf Nutzerauftrag zur Umsetzung und Gestaltung. Startcheck auf
c016fcb2d, anschließend auf 8f9d0d060 aktualisiert (#1991, #1994). Keine offenen PRs mit
erkennbarem Überschneidungsbereich. Sessionliste mit Reporter-Zugang gesperrt (403).
Belege für D/E in `swarm.spec.ts`, `automations.spec.ts`, `automations-lifecycle.spec.ts`
und `external-jobs.spec.ts`. Die Zeitachse enthält nur die vom Hub gemeldete Vorschau.

### Phase D — Swarms (nach `lo`-Freigabe, #739)

- [x] **T103.9** `features/swarm/domain/status.ts`: Phase und Anzeige aus
  `status` und `archived`, Unit-Tests rot-dann-grün für planning, running,
  awaiting_gate in Plan und in Arbeit, done, archived, failed, cancelled.
  Umgesetzt 16.12.2026: PR #1358 (`swarmPhase`, Domain ohne UI).
- [x] **T103.10** Übersicht: Leiste „Du bist dran“, Reihenfolge, Karten mit
  Phasen-Schiene und Antwort-Knöpfen bei genau einer offenen Rückfrage.
  Spec `swarm.spec.ts`.
- [x] **T103.11** Detail: Aufgaben nach Zustand, Lieferungen mit Vorschau.
  Spec `swarm.spec.ts`.
- [x] **T103.12** Start-Assistent in drei Schritten, Payload unverändert.
  Spec `swarm.spec.ts`.

### Phase E — Automationen (nach `lo`-Freigabe, #739)

- [x] **T103.13** Übersicht: Zeitleiste, Planzeilen mit Schalter, „Prüfen“ bei
  unklarem Start, externe Jobs zugeklappt. Spec `automations.spec.ts`.
- [x] **T103.14** „Temporäre Session“ entfernt; die ＋-Taste führt zum selben
  Start. Specs `automations.spec.ts`, `navigation.spec.ts`.
- [x] **T103.15** Anlegen in drei Schritten. Spec `automations-lifecycle.spec.ts`.

### Abschluss

- [x] **T103.16** `docs/funktionsinventar.md`, Guide und Skill
  `architecture-best-practices` auf die neuen Pfade; Epic-Abschluss mit `retro`.
  Erledigt 29.12.2026 ([#2007](https://github.com/securesight-ai/AncientVoid/pull/2007)): G51 nennt die
  Workflow-Besetzung, Guide `page:swarms` beschreibt Planung, Vorrang und Phasen-Bahnen, der Skill
  nennt den Katalog `app/shell/areas.ts`. Retro unten.
  Geräteabnahme → [T000.55](../EPIC-000-testsuite-fuer-menschen.md).

## 5. Acceptance Criteria (AC-P103-k)

- **AC-P103-1:** Leiste am PC, Dock am Handy und Mehr-Sheet zeigen dieselben
  fünf Bereiche in derselben Reihenfolge, alle aus einem Katalog.
- **AC-P103-2:** Am Handy hat das Dock fünf Ziele (Start · Sessions · ＋ ·
  Agenten · Mehr); „Neue Session“ steht je Breite genau einmal.
  *Nachtrag 21.12.2026:* fünf Ziele bleiben — Start · Dateibaum · ＋ ·
  Terminal · Mehr (§3.1); die fünf Bereiche in Katalogordnung zeigt am Handy
  seitdem das Mehr-Sheet, im Dock nur noch Start. Zweiter Nachtrag: „Sessions“
  entfällt im Blatt, das vier Bereiche führt (§3.1).
- **AC-P103-3:** Der Hub-Zustand steht an genau einer Stelle (Status-Pille);
  die PC-Statusleiste ist entfernt, ihr Inhalt ist in der geöffneten Pille.
- **AC-P103-4:** Swarms und Fabric haben verschiedene Icons in Leiste, Dock und
  Mehr-Sheet.
- **AC-P103-5:** Der Session-Kopf hat drei feste Zeilen; das Menü „⋯“ ist in
  Session · Main · Gefahr gegliedert, Löschen zuletzt.
- **AC-P103-6:** Jeder Eintrag des Funktionsinventars bleibt mit höchstens zwei
  Tipps erreichbar — `funktionsinventar.spec.ts` grün, nichts übersprungen.
- **AC-P103-7:** Eine Swarm-Karte zeigt Statuswort und Phase getrennt; bei genau
  einer offenen Rückfrage stehen die Antwort-Knöpfe in der Karte.
- **AC-P103-8:** Ein Swarm lässt sich in drei Schritten starten; der Hub
  erhält denselben `SwarmStart`-Payload wie heute.
- **AC-P103-9:** Die Automationen-Übersicht zeigt Zeitleiste und je Plan
  Schalter, Zeitplan, nächsten Lauf und letztes Ergebnis; „Temporäre Session“
  gibt es nicht mehr, die ＋-Taste startet die Session.
- **AC-P103-10:** Ohne Farbe (forced colors) bleiben Bereich, aktive Unterseite
  und jeder Zustand über Form oder Wort unterscheidbar.

### Störfall-ACs (EPIC-P98)

<!-- p98-stoerfall -->

- **AC-P103-11:** Wenn ein früheres Navigationsziel nach dem Umbau keinen Erreichbarkeitspfad hat, dann muss das System (laut Epic-Scope) sicherstellen: `funktionsinventar.spec.ts` wird rot und nicht übersprungen (← PM103-1). Beweis: `e2e/specs/funktionsinventar.spec.ts`.
- **AC-P103-12:** Wenn die gespeicherte Leisten-Einstellung IDs enthält, die es nicht mehr gibt, dann muss der Katalog ohne Fehler laden und alle fünf Bereiche zeigen (← PM103-2). Beweis: Unit-Test `app/shell/areas` (T103.2).
- **AC-P103-13:** Wenn ein laufender Swarm archiviert wird, dann muss die Karte weiter „Arbeit“ zeigen und nicht „Lieferung“ (← PM103-3). Beweis: Unit-Test `features/swarm/domain/status` (T103.9).
- **AC-P103-14:** Wenn eine Karte mehr als eine offene Rückfrage hat, dann muss die Übersicht nur den Sprung ins Detail anbieten und keine Antwort-Knöpfe (← PM103-4). Beweis: Spec `swarm.spec.ts` (T103.10).
- **AC-P103-15:** Wenn der Hub nicht erreichbar ist, dann müssen Übersichten den letzten Stand mit Zeitstempel zeigen und Antwort-, Schalt- und Start Knöpfe gesperrt lassen (← PM103-5). Beweis: Spec `swarm.spec.ts`, `automations.spec.ts` (K10).
- **AC-P103-16:** Wenn eine E2E-Spec ein entfallenes Ziel oder einen alten Selektor anspricht, dann muss sie rot sein und darf nicht per Skip grün werden (← PM103-6). Beweis: `verify` auf jedem Aufgaben-PR.
- **AC-P103-17:** Wenn P101 noch nicht auf `main` ist, dann muss der Startcheck den Beginn von T103.1 verweigern (← PM103-7). Beweis: Startvermerk in dieser Datei nennt den Merge-Commit von P101.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM103-1 Funktion fällt unter den Tisch** — aus 16 flachen Einträgen und 13
   Mehr-Einträgen werden fünf Bereiche, Schalter verlassen die Navigation.
   ⇒ T103.6 legt vor dem Umbau die Tabelle „heute → neu“ für jeden
   Inventareintrag an; das Inventar ist Spec und Gate.
2. **PM103-2 Gespeicherte Leisten-Einstellungen verweisen auf entfernte Einträge**
   — `ancientvoid.sidebar.v1` kennt `search`, `depth3d`, `projects`.
   ⇒ Der Parser übernimmt nur bekannte Unterseiten; die Bereichsreihenfolge ist
   fest; Unit-Test mit Altdaten.
3. **PM103-3 Phasen lügen** — „Prüfung“ und „Lieferung“ sind abgeleitet, kein
   Hub-Status; ein laufender Swarm lässt sich archivieren.
   ⇒ Ableitung nur aus `status` und `archived`, `running` gewinnt gegen
   `archived`; Unit-Test für genau diesen Fall.
4. **PM103-4 Antwort in der Karte tippt daneben** — mehrere Rückfragen an einem
   Swarm, ein Tipp zu viel.
   ⇒ Antwort-Knöpfe nur bei genau einer offenen Rückfrage, sonst Sprung ins
   Detail; Stoppen bleibt hinter einer Bestätigung.
5. **PM103-5 Offline wirkt bedienbar** — K10: Listen zeigen den letzten Stand,
   ein Tipp täte nichts oder Schlimmeres.
   ⇒ Zeitstempel „Stand von …“, Schalter gesperrt, wie heute bei Swarms und
   Automationen; Spec für beide Seiten.
6. **PM103-6 E2E-Flut durch verschobene Ziele** — rund 20 Specs navigieren über
   `.dock-item`, `.more-item` und Seiten-IDs.
   ⇒ Hash-Routen und Kürzel bleiben stabil; jede Aufgabe zieht ihre Specs im
   selben PR nach; kein Skip als Ersatz.
7. **PM103-7 Konflikt mit P101** — der Umbau verschiebt nahezu jede PWA-Datei.
   ⇒ P103 startet erst auf gemergtem P101, ein Branch je Aufgabe, Reihenfolge
   in diesem Epic festgelegt.

Planungsunsicherheiten (kein Störfall): Die `lo`-Freigabe der Swarms- und
Automationen-Screens (#739) steht aus; Phase D–E warten darauf. Die `hi`-Fassung
(atmende Phase, echte Typografie) ist nicht Teil dieses Epics.

## 7. Definition of Done

Alle T103.* und AC-P103-* mit Evidenz. Gezielte Tests rot-dann-grün mit Spec-Name,
Lint und Typecheck grün; `npm run gate` vor dem Epic-Abschluss lokal grün;
GitHub `verify` auf jedem Aufgaben-PR grün. Jede neue Oberfläche und jeder
Ablauf hat eine Spec in `e2e/specs/`; das Funktionsinventar ist nachgezogen;
das Tracker-Issue ist im Abschluss-PR genannt. Menschen-Abnahme am Gerät nach
P000 T000.55 verschoben. P30/P31 bleiben unberührt.

## Retro

Epic: EPIC-P103 Rahmen A und Leitstand — 04.12.–29.12.2026 — 29 Commits mit P103/T103 im Text,
Abschluss im Swarm-Zweig ([#2007](https://github.com/securesight-ai/AncientVoid/pull/2007)). Belege am
29.12.2026 lokal gefahren: Vitest `apps/pwa/test/app/shell/*` und `features/swarm/status.test.ts`
24/24; Playwright (mobile + desktop) `automations`, `automations-lifecycle`, `layout`, `navigation`,
`navigation-desktop` grün, `swarm.spec.ts` 20/20; `funktionsinventar.spec.ts` grün nach #2008 (siehe AC-P103-6).
`npm run gate` nicht lokal (breite Läufe gesperrt), CI auf #2007.

### AK-Matrix

| AC | Bewertung | Beleg | Bemerkung |
|---|---|---|---|
| AC-P103-1 | 🟢 erfüllt | `apps/pwa/test/app/shell/areas.test.ts`, `sidebar.test.ts` | ein Katalog für Leiste, Dock und Mehr-Sheet |
| AC-P103-2 | 🟢 erfüllt | `navigation.spec.ts` („Neue Session und Einstellungen sind vom Dock erreichbar“), #1536 | Dock nach Nachtrag 21.12. |
| AC-P103-3 | 🟢 erfüllt | `navigation-desktop.spec.ts` (`.status-pill`) | Statusleiste entfernt (#1276) |
| AC-P103-4 | 🟢 erfüllt | #1271, `areas.test.ts` (`swarms`, `fabric` getrennt) | Wabe und Pyramide |
| AC-P103-5 | 🟢 erfüllt | `layout.spec.ts` | #1277 |
| AC-P103-6 | 🟢 erfüllt | `funktionsinventar.spec.ts` (desktop + mobile grün nach Merge von #2008, 29.12.2026) | Zwischenzeitlich rot an S01 „Reiter Chat“: Seit ADR-0180 hängt der Hub Vorgaben an jede Nachricht, die Attrappe zitierte die letzte Zeile. #2008 behob die Attrappe. Kein Ziel ging verloren |
| AC-P103-7 | 🟢 erfüllt | `swarm.spec.ts`, `features/swarm/status.test.ts` | Statuswort und Phase getrennt |
| AC-P103-8 | ⚪ bewusst geändert | `swarm.spec.ts` („Kompletter Ablauf über die Fläche“, „Learning-Loop bindet Modelle…“), ADR-0182 | Koordinator-Start sendet denselben Payload. Neu: Workflow und Learning-Loop senden einen Plan mit `phase` und `skill` (optionale Felder, Nutzerauftrag 29.12.) |
| AC-P103-9 | 🟢 erfüllt | `automations.spec.ts`, `automations-lifecycle.spec.ts` | „Temporäre Session“ entfernt (T103.14) |
| AC-P103-10 | 🟡 teilweise | `34-swarms.css` (`forced-colors`-Regel für `.sw-rail`), `css-tokens.test.ts` | Keine Spec unter erzwungenen Farben; Zustände tragen Wort und Rahmenform (gestrichelt = wartet). Prüfung mit T000.55 |
| AC-P103-11 | 🟢 erfüllt | `funktionsinventar.spec.ts` | Die Spec wird rot statt zu überspringen (so am 29.12. gesehen) |
| AC-P103-12 | 🟢 erfüllt | `sidebar.test.ts` („verwirft unbekannte und doppelte IDs“), `areas.test.ts` (`depth3d` entfernt) | |
| AC-P103-13 | 🟢 erfüllt | `features/swarm/status.test.ts:47` | `running` + `archived` ergibt „Arbeit“ |
| AC-P103-14 | 🟢 erfüllt | `swarm.spec.ts` („Mehrere Rückfragen öffnen nur das Detail“) | |
| AC-P103-15 | 🟢 erfüllt | `swarm.spec.ts` („Offline: letzter Stand mit Zeitstempel…“), `automations-lifecycle.spec.ts` („P41 Offline-Projektion“) | |
| AC-P103-16 | 🟢 erfüllt | `swarm.spec.ts:184` | Die neue Auswahl „Planung“ machte `getByLabel("Koordinator")` mehrdeutig; die Spec wurde rot und im selben Zweig geschärft, kein Skip |
| AC-P103-17 | 🟢 erfüllt | Kopf dieser Datei (P101-Abschluss mit #1259) | |

Summe: 14 🟢 / 1 🟡 / 0 🔴 / 1 ⚪ (AC-P103-8 bewusst erweitert).

### Premortem

- Eingetreten: PM103-6 in kleiner Form (ein mehrdeutiger Selektor nach neuer Auswahl, AC-P103-16).
- Nicht eingetreten: PM103-1 (die rote Inventar-Spec hat eine fremde Ursache), PM103-2, PM103-3,
  PM103-4, PM103-5, PM103-7 — je durch den Test der AC-Zeile oben abgedeckt.

### Erkenntnisse

1. Die CSS-Ratsche fing drei Verstöße vor der CI ab: Schriftgröße in `em`, ein Breakpoint außerhalb der
   Leiter und `z-index: -1` (sim/P0053 V2/V3). Ersatz ohne Ausnahme: `not all and (…)` und eine
   animierte Hintergrundschicht über `@property`.
2. Die Grenze „Payload unverändert“ aus §2 hielt bis zum Nutzerauftrag für feste Besetzung. Die
   Erweiterung ist optional und steht in ADR-0182; der Koordinator-Pfad blieb gleich.
3. Akten- und ADR-Nummern kollidierten an einem Tag dreimal zwischen parallelen Zweigen (P0043,
   P0044/P0045 + ADR-0179, P0050/P0051 + ADR-0181). Belege: Commits 1203cf1f8 und dieser Abschluss.
4. Die E2E-Attrappen hängen an der letzten Zeile der Nachricht. Eine Hub-Änderung am Nachrichtenende
   (ADR-0180) machte `funktionsinventar.spec.ts` auf main rot.

### Action Items

- AI-P103-1: Nummernvergabe in `sim/sim_index.py` gegen main und offene PRs prüfen — zurück als:
  [BUG-0515](../../bugs/bug-0515-akten-und-adr-nummern-kollidieren-zwischen-zweigen.md).
- AI-P103-2: `funktionsinventar.spec.ts` nach #2008 erneut fahren und AC-P103-6 auf 🟢 setzen — zurück
  als: PR #2008 (Attrappen lesen nur den Text des Menschen). Erledigt 29.12.2026: grün, AC-P103-6 🟢.
- AI-P103-3: Erzwungene Farben und die Swarm-Animationen am Gerät abnehmen — zurück als:
  [T000.55](../EPIC-000-testsuite-fuer-menschen.md).

