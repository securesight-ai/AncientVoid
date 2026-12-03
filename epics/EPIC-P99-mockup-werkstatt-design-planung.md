# EPIC-P99 — Mockup-Werkstatt: Wireframes und Entwürfe planen, prüfen und auf jedem Gerät ansehen

**Status:** abgeschlossen am 02.12.2026 (Code und automatisierte Tests; Menschen-Abnahme nach P000/T000.53; T99.16/T99.17 bewusst nicht umgesetzt) · **Phase:** P99 · **Dauer:** 5–7 Agenten-Wochen (M1 allein 2–3) · **Tracker:** [#701](https://github.com/securesight-ai/AncientVoid/issues/701) ([`docs/issues.md`](../docs/issues.md))
**Abhängigkeit:** keine blockierende (Quer-Epic wie P80–P98); baut auf abgeschlossenem Grund: P34 (`ToolPane`, Werkzeugseiten), P46 + [ADR-0058](../docs/adr/0058-projekt-explorer-dateizugriff.md) (Datei-Betrachter, Sandbox-Iframe), P92 (ein Betrachter, Karten im Chat), P43/P43.5 (Darstellungs-Presets), P72 (Skill-Kur, `check:skills`). P30/P31 bleiben On hold und unberührt. Quelle: Recherche-Dokument „ancientvoid — Research & Epic-Vorlage: Feature Design Planning“ (02.12.2026, Anhang des Auftrags). **Startvermerk 02.12.2026:** offene PRs #674 (Dark-Lauf P96), #690 (P86/P000), #692/#694 (E2E-Fixes) — keiner berührt `mockups`, `ToolPane` oder `docs/mockups/`; keine Session im Scope bekannt (Hub-Abfrage nicht gefahren, bleibt vor Start offen).

## 1. Ziel

Nutzerauftrag 02.12.2026: Eine **Seite, auf der man Mockups/Wireframes baut** — über einen
**dedizierten Workflow mit Skills**, sodass man **zügig** Entwürfe bekommt und sie **am Handy,
Tablet und PC in der jeweils responsiven Fassung sauber ansehen** kann.

**Zielzustand in einem Satz:** „Plane mir den Screen X“ → ein Skill-Workflow führt durch
Briefing, Richtung und Aufbau, erzeugt je Screen ein Wireframe (und auf Wunsch eine
Hi-Fi-Fassung) als Datei im Repo, prüft es deterministisch — und die Seite **Entwürfe** zeigt es
in Handy-, Tablet- und PC-Breite, nebeneinander oder vollflächig, mit Varianten, Anmerkungen und
einer festgehaltenen Entscheidung.

Heute (Bestand, geprüft 02.12.2026): Mockups entstehen ad hoc als Einzel-HTML oder JPG unter
`docs/mockups/` (z. B. `2026-12-01_session-card-vcs-rail.html`, drei `wf*.jpg`), ohne Struktur,
ohne Prüfung, ohne Ansicht in der PWA; `check:context` kennt sie nur als Dateien. Es gibt weder
einen Workflow noch eine Skill-Kette dafür, und ein Entwurf wird am Handy nur als Bild sichtbar,
nie in echter Breite.

Messlatten: **K5** (Events ≤ 4 KB — Entwürfe sind Dateien, Ereignisse tragen nur Verweise),
**K7** (Zustand aus Dateien + JSONL rekonstruierbar; Git ist Quelle der Wahrheit),
**K10** (Offline-Ansicht mit Zeitstempel), **K2** (Seite ohne Frame-Lag bei Listen/Wechsel).
Fail-loud (AGENTS.md Regel 6); PRD §8.5 — Agenten-Ausgabe (hier: HTML) ist Daten, nie Befehl.

### 1.1 Einordnung der Recherche

Das Recherche-Dokument beschreibt ein **Design-Planning-Feature** (8 Stufen: Intake → Direction →
Grounding → Anatomy → Plan-Artefakt → Build → Verify → Remediate). Dieses Epic setzt **den
Teil um, der die Seite und den Workflow trägt**, und stellt zwei Dinge klar:

- **Vorrang hat die Sicht** (Seite + Geräteansicht + Workflow), weil sie der Nutzerauftrag ist
  und sofort Nutzen bringt. Verify/Remediate (M2) machen aus der Sicht einen geschlossenen Kreis.
- **Grounding gegen Komponentenkataloge kommt als M3 (beschlossen 02.12.2026)**, nicht in M1:
  Die PWA ist **Preact**; shadcn und astryx sind React-Kataloge und für unser eigenes UI nicht
  einsetzbar. Für Wireframes reichen Layout-Bausteine (`wire.css`); Kataloge zählen für
  Fremdprojekte mit React — als austauschbare Quellen hinter einem Vertrag (§3.10, T99.15).

Die Befunde des Dokuments (Sternzahlen, Lizenzen, Versionen der fünf Repos) sind **nicht von
uns nachgeprüft**; vor jeder Übernahme von Regeln oder Skripten wird die Lizenz im Repo selbst
gelesen (T99.9, Premortem 5).

## 2. Scope (In / Out)

### In
- **Artefakt-Format** `docs/mockups/<datum>_<slug>/` mit `design-plan.json` (versioniert,
  Schema), `DESIGN.md` (menschenlesbar), `DIRECTION.md`, je Screen eine HTML-Datei je
  Fassung (`lo`/`hi`) und Variante; ein geteiltes Baukasten-Stylesheet `docs/mockups/_kit/wire.css`.
- **Hub-Modul `mockups`** (lesend): Liste, Plan, Screen-Bytes mit strenger CSP; Pfad nur
  innerhalb der `projectRoots`; Ereignisse nur als Verweise.
- **PWA-Seite „Entwürfe“** (`#/entwuerfe`, Sidebar-Eintrag): Liste, Betrachter mit Geräterahmen,
  echte Breiten, Nebeneinander-Vergleich, Vollbild („Echt“-Modus ohne Rahmen am Gerät selbst),
  Varianten, Anmerkungen, Entscheidung, Offline-Zeitstempel.
- **Workflow aus Skills** (`.claude/skills/`): Briefing, Richtung, Aufbau, Wireframe-Bau,
  Prüfung, Nachbesserung — knapp, nach Progressive Disclosure, mit `check:skills` grün.
- **`hubctl mockup`** (`new`, `validate`, `verify`, `manifest --json`, `doctor`) mit
  `--json`/`--dense`.
- **Prüfung (M2):** Gate-Engine statisch (Floor/Reflex/Finish, ≥ 40 eigenformulierte Regeln),
  Render-Prüfung an ≥ 5 Breiten mit dem vorhandenen Playwright, Fresh-Context-Review über das
  bestehende `reviews`-Modul, geordnete Nachbesserungs-Pässe mit Re-Prüfung.
- ADR (nächstfreie Nummer, Stand beim Schreiben 0143; durch Dark Fabric belegt, daher 0144), i18n (Englisch-Pfad), Guide-Eintrag, E2E-Specs,
  P000-Eintrag.

### Out
- **Komponentenkataloge nicht in M1/M2**: sie kommen in M3 (T99.15) hinter dem Vertrag
  `ComponentSource` (§3.10); 21st nie als harte Abhängigkeit (Bezahlschranke, API-Schlüssel).
- **Kein visueller Editor** (Drag-and-drop, Figma-Ersatz, OpenDesign-Workspace): Entwürfe
  entstehen durch den Agenten und werden per Anmerkung gesteuert. Handbearbeitung bleibt
  Texteditor/Betrachter-Anmerkung.
- **Kein Bild-/Video-Generator** (fal/Replicate, Story-Video aus unslop) und kein
  Foto-Katalog.
- **Kein Umbau von P43.5/Darstellungs-Presets**, kein neues Token-System der PWA — die Seite
  liest vorhandene Tokens; ein Entwurf darf sie überschreiben, nie ändern.
- **Keine Prod-Auslieferung der Entwürfe** an Dritte (kein öffentlicher Link, kein Hosting);
  Teilen geht nur über den eigenen Hub mit Token.
- Kein Telemetrie-Feedback-Loop zu Regelüberstimmungen (Recherche §8.6): Regel-Overrides werden
  nur lokal im Plan protokolliert.

## 3. Design-Details

### 3.1 Artefakt-Layout (Git ist SSOT)

```
docs/mockups/
  _kit/wire.css            # Layout-Primitive + Tokens (dark-first), kein Framework
  _kit/wire.js (optional)  # winzige Interaktion (Tabs, Umschalter), kein Netz
  2026-12-05_session-karte/
    design-plan.json       # Schema v1, siehe 3.2
    DESIGN.md              # Entscheidungen, Begründung, offene Fragen
    DIRECTION.md           # Charakter, Material, Signature-Detail, Token-Diff
    screens/
      dashboard.lo.html    # Wireframe (Graustufen, Platzhalter)
      dashboard.hi.html    # ausgearbeitet (optional)
      dashboard.b.lo.html  # Variante B
    verify/                # Prüfberichte (JSON), nur Ergebnisse, nie Eingaben
```

- Bestand `docs/mockups/*.html|jpg` bleibt unverändert und erscheint in der Liste als
  „Einzeldatei (ohne Plan)“ — keine Migration, kein Bruch (T99.2).
- Screens sind **einzelne, selbstenthaltene HTML-Dateien** (Stylesheet-Verweis nur auf `_kit/`):
  kein Build, keine Node-Abhängigkeit, im Git diff-bar. Das entspricht der bisherigen Praxis und
  AGENTS.md („kein Build-Schritt“).
- Wireframe-Treue ist eine Stufe, kein Modus-Zoo: `lo` (Boxen, Platzhaltertext, Graustufen,
  eine Akzentfarbe) und `hi` (echte Tokens, echter Text). Jeder Screen beginnt bei `lo`.

### 3.2 `design-plan.json` (Schema v1)

Pflicht: `schema` (Zahl), `id`, `title`, `created`, `brief` (Ziel, Zielgruppe, Job, Constraints),
`breakpoints[]` (Name, Breite, Höhe, Schriftgröße-Faktor; Vorgabe: `phone 390×844`,
`phone-small 360×740`, `tablet 820×1180`, `tablet-land 1180×820`, `desktop 1440×900`),
`screens[]` (`id`, `title`, `job`, `anatomy[]` Sektionen in Reihenfolge, `primaryAction`,
`files{lo,hi,variants[]}`), `direction` (Verweis + Token-Diff), `flow[]` (Prototyp: Screen → Ziel, Auslöser), `gates` (Konfiguration,
`overrides[]` mit Begründung), `decision` (gewählte Variante je Screen, Datum, Begründung).
Optional: `components[]` (Quelle/Version — leer in v1, vorbereitet für T99.15).
Das Schema lebt in `packages/contracts` (**ADR zuerst**, AGENTS.md Regel 1); unbekannte Felder
werden als `unknownFields` sichtbar, nie still verworfen (Regel 6).

### 3.3 Hub-Modul `mockups` (lesend)

| Route (Policy `read`) | Zweck |
|---|---|
| `GET /api/mockups?project=` | Liste: Sets mit Plan-Kopf, Zahl der Screens, Stand, Prüfstatus; plus Einzeldateien |
| `GET /api/mockups/:id?project=` | Plan + Screen-Liste + Prüfbericht |
| `GET /api/mockups/:id/render?path=` (umgesetzt) | eine selbstenthaltende HTML-Datei, **CSP**: `default-src 'none'; style-src 'unsafe-inline' <kit>; img-src data: blob:; font-src data:; script-src` nur bei `interactive: true` im Plan; `X-Content-Type-Options: nosniff` |
| `GET /api/mockups/:id/kit/*` | nur `_kit/`, Pfad-Flucht → 404 |

- Pfade nur innerhalb der `projectRoots`; Symlinks nach draußen → 404 (Muster P92/ADR-0058).
- Kein Schreib-Endpunkt in v1 außer der **Entscheidung/Anmerkung** (`POST …/decision`,
  Policy `approve`), die in `design-plan.json` committet wird — nie ein direktes Schreiben von
  Screen-Dateien über die PWA.
- Ereignis `mockup.updated { id, path, hash }` (≤ 4 KB) bei Änderung; Zustand ist aus den
  Dateien rekonstruierbar (K7). Fleet: Pfad wie `workspace.routes` (fremder Host liefert Bytes
  über die Fleet-Strecke), Test T99.2.

### 3.4 Die Seite „Entwürfe“

- **Listen-Ansicht:** Karte je Set — Titel, Datum, Fassungen (`lo`/`hi`), Zahl der Varianten,
  Prüfstatus (Floor grün/rot), Entscheidung gesetzt ja/nein. Suche und Filter nach offen/
  entschieden, wie die Ziel-Liste aus ADR-0142.
- **Betrachter:** Screen-Wahl links (Desktop) bzw. oben (Handy); Geräte-Leiste mit den Breiten
  aus `breakpoints[]`, eigener Breite (Regler 280–1920) und Drehen (Hoch/Quer).
- **Echte Breite statt Skalierungs-Trick:** Das Iframe bekommt **exakt** die CSS-Breite des
  Geräts; nur die Anzeige wird per `transform: scale()` eingepasst. Dadurch werten die
  Medienabfragen des Entwurfs die Gerätebreite aus, nicht die der PWA.
  Ein Test beweist das (AC-P99-2).
- **Modi:** *Rahmen* (ein Gerät), *Nebeneinander* (Handy + Tablet + PC im selben Blick, je auf
  Anzeigebreite skaliert), *Echt* (Iframe füllt den Bildschirm, kein Rahmen — so sieht man den
  Entwurf **auf dem Handy oder Tablet selbst** in seiner Originalgröße, mit dem echten Viewport
  des Geräts), *Vergleich* (Variante A | B, gleiche Breite).
- **Darstellung:** Hell/Dunkel (`prefers-color-scheme` im Iframe über `color-scheme` gesetzt),
  Schrift-Faktor, „Raster/Maße einblenden“ (Overlay der Medienabfragen-Grenzen), Reduced-Motion.
- **Anmerkungen:** Markieren im Iframe geht nicht (Sandbox) — stattdessen Anmerkung je Screen
  und Breite, gesammelt im vorhandenen Feedback-Korb (`files/feedback-basket.ts`); „An Agent
  senden“ legt die Anmerkungen als Nachricht in die verknüpfte Session (kein neuer Kanal).
- **Entscheidung:** „Diese Variante nehmen“ schreibt `decision` in den Plan (Policy `approve`);
  der Bau-Handoff liest sie.
- **Offline (K10):** letzte geladene Sets im Cache mit Zeitstempel; „Stand von …“ sichtbar.
- **Erreichbar:** Sidebar-Eintrag `entwuerfe` (Icon aus `TabIcon`-Katalog), `ListPage`,
  `PAGE_SLUG`, `TITLES`; Karte im Chat (P92) für neue Sets/Screens verlinkt auf `#/entwuerfe/<id>`.

### 3.5 Sicherheitsgrenze für Agenten-HTML

Der Entwurf ist **vom Agenten erzeugter, nicht vertrauenswürdiger Code**. Regeln:
`sandbox="allow-scripts"` **nur** bei `interactive: true`, nie `allow-same-origin`; ohne Netz
(CSP); `referrerPolicy="no-referrer"`; Links im Entwurf navigieren nie die PWA (`target`
ignoriert, `base`-Tag erzwungen); Skript-Fehler im Iframe werden als sichtbarer Hinweis
gezählt, nicht verschluckt. Beweis als Test (AC-P99-5).

### 3.6 Workflow und Skills

Eine **Skill-Kette**, jede Stufe mit maschinenlesbarem Ausgang; die Skills wenden Regeln an,
sie kopieren keine Fremdtexte (AGENTS.md, Skill-Index). Namen vorläufig, endgültig in T99.7:

| Skill | Stufe | Ergebnis | Vorbild (nur Konzept) |
|---|---|---|---|
| `mockup-intake` | 0 Briefing | `brief` im Plan; **höchstens eine** gebündelte Rückfrage; liest Projekt (Framework, Tokens, vorhandene Mockups) | hallmark Pre-flight |
| `mockup-direction` | 1 Richtung | `DIRECTION.md`, ≥ 3 Richtungen zur Wahl, Token-Diff, Nutzer-Checkpoint | unslop Direction, hallmark Materialien |
| `mockup-anatomy` | 2 Aufbau | Sektionen je Screen aus dem **Job** (Landing, Dashboard, Formular-Ablauf, Detail …), Platz der Primäraktion | hallmark `draw` |
| `mockup-build` | 3 Bau | `lo`-Screens aus `wire.css`; `hi` erst nach Freigabe von `lo`; Varianten A/B | Auftragsbau |
| `mockup-verify` | 4 Prüfung | `hubctl mockup verify` + Review; Bericht in `verify/` | hallmark/impeccable Gates |
| `mockup-polish` | 5 Nachbesserung | Pässe Spacing → Farbe → Icons → Text → Schrift → Layout → Details → Bewegung, je Pass Re-Prüfung | unslop Pässe (neu formuliert) |

- Ein Einstiegsbefehl `/mockup <Auftrag>` (Skill `mockup`, Orchestrator) startet die Kette und
  hält an den Checkpoints an (nach Richtung, nach `lo`, nach `hi`).
- Orchestrierung läuft über **bestehende Sessions und Loops** (ADR-0140/0142: „Standard statt
  Freitext“) — kein eigener Agentenlaufzeit-Neubau. Die Sicht kennt die verknüpfte Session
  über `design-plan.json#session`.
- `check:skills` und `check:context` bleiben grün; jede Skill-Datei knapp (Level-2-Regel des
  Skill-Index).

### 3.7 Prüfung (M2)

- **Gate-Engine statisch** (`packages/core/src/modules/mockups/gates/`): reine Funktion
  `runGates(html, config) → Finding[]` mit Tiers:
  *Floor* blockiert (Kontrast, sichtbarer Fokus, Reduced Motion, Mindest-Tippfläche 44 px,
  horizontales Scrollen bei 360 px, erfundene Fakten/Zahlen ohne Platzhalterkennzeichnung,
  fehlende `lang`/`title`/Viewport-Meta), *Reflex* (Modell-Standards — überstimmbar mit
  begründetem Eintrag in `gates.overrides[]`), *Finish* (informativ).
  Regeltexte **eigen formuliert**; Katalog versioniert (`rules/v1/*.json`), jede Regel mit
  Kennung, Tier, Beispiel gut/schlecht und eigenem Test (Fixture).
- **Render-Prüfung** (`mockup verify --render`): Playwright (bereits Abhängigkeit des E2E) an
  ≥ 5 Breiten (360, 390, 820, 1180, 1440): Überlauf, Überdeckung (`elementFromPoint`, Muster
  [`layout-beweis`](../.claude/skills/layout-beweis/SKILL.md)), Tippflächen, Konsolenfehler;
  ohne Browser sauberer Rückfall auf statisch **mit sichtbarem Hinweis** „Render nicht gelaufen“
  — nie ein stilles Grün.
- **Fresh-Context-Review:** Reviewer-Session ohne Baukontext (über `reviews`-Modul) liest nur
  Plan + Screens + Katalog und liefert Findings im selben Format; letzte Stimme bei Floor.
- **Nachbesserung:** `mockup-polish` arbeitet Findings in fester Pass-Reihenfolge ab, prüft
  nach jedem Pass erneut, bricht ab, sobald Floor sauber ist. Redesign-Schutz: Vorher-Inventar
  (Überschriften, Links, Felder, Handler) → Nachher-Vergleich schlägt bei Verlust fehl.
- **Edit-Hook (T99.16, optional):** Floor-Prüfung läuft beim Speichern unter `docs/mockups/**`
  als Hook; Findings fließen in die Session zurück.

### 3.8 `hubctl mockup`

`new <slug>` (Gerüst aus Vorlage), `validate` (Schema), `verify [--render] [--json|--dense]`,
`manifest --json` (beschreibt alle Befehle), `doctor` (prüft, ob `AGENTS.md`/Skill-Verweise
noch stimmen). Jede Ausgabe versioniert und typisiert (`schema`-Feld), `--dense` spart Token.
Kein `init`, das fremde Dateien umschreibt: `AGENTS.md` ist verwaltet und bleibt unberührt;
der Verweis wird per ADR/PR von Hand gesetzt.

### 3.9 Entscheidungen (Nutzer, 02.12.2026)

1. **unslop = `heydamir/unslop`** — bestätigt. Übernommen wird nur die Pass-Reihenfolge als
   Konzept, alle Texte neu formuliert (CC-BY-4.0).
2. **Klickbare Prototypen sind in v1.** Neben `lo`/`hi` gibt es eine Prototyp-Fassung: mehrere
   Screens, über `flow[]` im Plan verlinkt, mit `interactive: true` (T99.9a). Die Sandbox-Regeln
   aus 3.5 gelten unverändert.
3. **shadcn-Registry-Adapter: ja** (T99.15, M3) — für React-Fremdprojekte.
4. **MCP-Client: nach dem, was uns am besten skaliert** — Entscheidung und Begründung in 3.10.
5. **Eigene Seite „Entwürfe“** zum Planen von Designs (Sidebar, Route `#/entwuerfe`) — kein
   Reiter im Explorer.

### 3.10 Komponentenquellen — modular und erweiterbar (zu Entscheidung 4)

Nicht der **Transport** (MCP) ist die Architektur, sondern ein **schmaler Vertrag**; Transporte
und Kataloge sind Plug-ins dahinter:

- **Vertrag in `packages/contracts` (ADR zuerst):** `ComponentSource { id, kind, capabilities(),
  search(query, context), describe(ref), install(ref, target) }` und ein einheitlicher
  `ComponentDescriptor` (Name, Quelle, Version, Framework, Abhängigkeiten, Lizenz, Vorschau-
  Verweis). `capabilities()` sagt ehrlich, was die Quelle kann (Ehrlichkeitsklausel wie bei
  Adaptern); unbekannte Felder werden sichtbar, nie verworfen.
- **Quellen als Adapter nach dem Adapter-Muster** (nur `@ancientvoid/contracts`, kein Zugriff auf
  Hub-Interna, Contract-Suite wie `adapter-testkit`): (1) `local` (Projekt-Designsystem,
  `wire.css`), (2) `shadcn-registry` — spricht das **offene Registry-Format direkt per
  HTTP/JSON** (Namespaces wie in `components.json`), (3) später `mcp` als **Transport-Adapter**
  hinter demselben Vertrag, (4) optional `astryx-cli`, `21st` (nur mit Schlüssel).
- **Empfehlung:** v1 der Katalog-Anbindung braucht **keinen MCP-Client im Hub**. Das
  shadcn-Registry-Format ist schlichtes JSON über HTTP; das ist schlanker, offline testbar und
  ohne Sitzungszustand. Ein generischer MCP-Client wird erst gebaut, wenn eine zweite Quelle
  ihn wirklich braucht (YAGNI) — dann als eigener Transport, ohne den Vertrag zu ändern.
- **Ranking gegen den Plan-Kontext** (Stack, Tokens, bisherige Entscheidungen) liegt **über**
  den Quellen, nicht in ihnen — jede Quelle profitiert, keine ist ausgenommen.
- **Skalierung:** Quellen werden in `design-plan.json#components[]` mit Quelle + Version
  festgehalten; Suche ist gedrosselt und zwischengespeichert (Zeitstempel), Fremdausfall
  degradiert zur lokalen Quelle mit sichtbarem Hinweis — kein Test hängt von einem Fremddienst.

## 4. Aufgaben

### M1 — Sicht und Workflow (Nutzen sofort)
- [x] **T99.1 — ADR + Vertrag.** ADR 0144 (0143 wurde währenddessen von Dark Fabric belegt), Typen `MockupSet`, `MockupScreen`,
  `DesignPlan` (Schema v1) in `packages/contracts`; Schema-Test mit gültigem/ungültigem Fixture;
  `unknownFields` sichtbar. *Messlatte: K5, K7.*
- [x] **T99.2 — Hub-Modul `mockups`.** Umgesetzt in `packages/core/src/modules/mockups/` (Lesen,
  Prüfen, Entscheidung, selbstenthaltende Ansicht) und `apps/hub/src/modules/mockups/`
  (`GET /api/mockups`, `GET /api/mockups/:id`, `GET /api/mockups/:id/render?path=`,
  `POST /api/mockups/:id/decision`). Einzeldatei-Bestand, CSP ohne Netz, Pfad-Flucht/Symlink → 404,
  Tests rot-dann-grün. **Abweichungen von §3.3:** (1) statt Roh-Bytes und Kit-Route liefert `render` **eine**
  HTML-Datei mit eingebettetem Kit und Bildern (ein Iframe per `srcdoc` kann ohne Token keine
  Unterdateien laden); (2) die Entscheidung läuft über `settings.manage` (Mensch ja, Agent nein) statt
  einer neuen Operation `approve`; (3) das Ereignis `mockup.updated` entfällt in v1 — die Seite lädt beim
  Öffnen und per Intervall neu, K5 bleibt trivial erfüllt; (4) Fleet-Test folgt mit T99.9
  (Offline/Teilen).
- [x] **T99.3 — Seite „Entwürfe“: Liste.** `ListPage`/`PAGE_SLUG`/`TITLES`/Sidebar-Eintrag,
  `EntwuerfePage.tsx` in `ToolPane`, Karten, Suche, Filter, Leer-Zustand mit Einstieg
  „Entwurf anlegen“ (öffnet Session mit Skill `mockup`). **Abweichungen:** Der Leer-Zustand erklärt den Einstieg als
  Text („Session mit dem Skill `mockup` starten“) statt als Knopf — die Neu-Seite kennt keinen Vorbelegungs-Weg, und
  ein eigener wäre ein eigener Auftrag; die **Chat-Karte** ist die vorhandene P92-Karte für erzeugte HTML-Dateien
  (öffnet im Datei-Betrachter), ein eigener Deep-Link `#/entwuerfe/<id>` und eine Hub-Erkennung neuer Sätze bleiben
  offen (Folge-Aufgabe, siehe Retro).
- [x] **T99.4 — Betrachter mit echten Breiten.** Geräte-Leiste aus `breakpoints[]`, Regler,
  Drehen, Einpassen per `transform`, Modi *Rahmen* und *Echt*; Geometrie-Test gegen die
  Skalierungs-Falle (AC-P99-2).
- [x] **T99.5 — Nebeneinander und Vergleich.** Handy + Tablet + PC im Blick (ein gemeinsamer Maßstab,
  echte Breiten), Variantenvergleich A | B (bis 3), Hell/Dunkel (schreibt die `prefers-color-scheme`-Abfragen des
  Entwurfs um), Schrift-Faktor 100/125/150 %, Breitengrenzen des Entwurfs mit der hier geltenden Regel als
  Textzeile. **Abweichung:** statt eines gezeichneten Raster-Overlays zeigt die Seite die erkannten
  `min-/max-width`-Schwellen als Zeile (kein Zeichnen in die Sandbox nötig); Reduced-Motion-Schalter folgt mit
  der Render-Prüfung (T99.11). *K2: Wechsel ohne Neuladen der Nachbarn; Messlauf bleibt bei T99.18.*
- [x] **T99.6 — Anmerkungen und Entscheidung.** Anmerkungen je Screen/Variante/Breite mit Vorschau des
  Sendetextes, „An Agent senden“ per `steer` an `plan.session` (ohne Session: Text kopieren);
  `POST …/decision` aus T99.2/T99.4. **Abweichung:** der vorhandene Feedback-Korb ist an Datei-Zeilen
  gebunden (`path`, `startLine`) — statt ihn zu verbiegen, nutzt die Seite ein eigenes flüchtiges Panel
  mit demselben Muster (Vorschau vor Senden, nichts wird still gesendet).
- [x] **T99.7 — Skills und Workflow.** **Ein** Einstiegs-Skill `mockup` mit sechs Stufen-Playbooks unter
  `.claude/skills/mockup/stages/` (Briefing, Richtung, Aufbau, Bau, Prüfung, Pässe), dazu `docs/mockups/_kit/wire.css`,
  Vorlage `docs/mockups/_template/` und `docs/mockup-werkstatt.md`. **Abweichung (bewusst):** statt sieben Skills
  nur einer — die Beschreibung jedes Skills liegt dauerhaft im Kontext und `check:skills` hält die Summe als
  Ratchet (nur +233 Zeichen für `mockup`, in `skill-checks.json` und `skills.test.ts` nachgezogen). Die Tiefe
  liegt in den Playbooks (Progressive Disclosure Level 3), die der Agent erst bei Bedarf liest. Der Funktionsumfang
  der geplanten Skill-Kette ist erhalten, die Checkpoints stehen in der Stufen-Tabelle.
- [x] **T99.8 — `hubctl mockup`.** `new`, `validate`, `manifest --json`, `doctor`, `--json`/`--dense`, lokal ohne Hub
  (`apps/hubctl/src/mockups.ts`); `verify` war bis T99.10/T99.11 ein ehrlicher Fehler (Exit 2, „Kein Grün ohne
  Prüfung“) und ist seitdem echt. Tests je Befehl; `--dense` ist messbar kürzer.
- [x] **T99.9a — Klickbarer Prototyp.** `flow[]` im Schema (T99.1), `docs/mockups/_kit/wire.js` meldet
  `data-flow`-Auslöser per `postMessage`, die Seite prüft die Quelle (nur eigene Iframes), folgt nur Kanten aus dem
  Plan und zeigt Pfad und Zurück. Der Render sperrt Links nach außen und Refresh-Weiterleitungen (Hinweis „Link
  gesperrt“) und setzt `<base href="about:srcdoc">` — sonst lösen `#`-Links gegen die PWA-URL auf und laden sie ins
  Iframe (im E2E gefunden). Tests: Modell (Übergänge), Core (Navigation gesperrt), E2E A → B → C mit bösartigem Link.
- [x] **T99.9 — Offline und Teilen.** `/api/mockups…` im Service-Worker-Cache, die Seite zeigt „Stand von …“ (K10);
  „Teilen“ = Adresse des eigenen Hubs mit Hinweis auf Modus „Echt“ (kein öffentlicher Link). **Abweichung:** der Fleet-Test
  entfällt in v1 — `/api/mockups` ist bewusst nicht fleet-routbar (ADR-0144 Nr. 10); die Seite arbeitet mit den
  Projekten dieses Hubs. Der Offline-Pfad ist per Muster-Test belegt (E2E blockiert Service Worker); Geräteprobe → P000.

### M2 — Prüfen und Nachbessern
- [x] **T99.10 — Gate-Engine v1.** `packages/core/src/modules/mockups/gates/`: reine Funktion `runGates(html, config)`,
  **46 Regeln** (14 Floor, 21 Reflex, 11 Finish), eigenformuliert, stabile Kennungen `tier.name`, je Regel Beispiel
  gut/schlecht als Fixture (104 Tests laufen aus dem Katalog, ein Test pro Regel und Richtung). Statt eines
  `rules/v1/*.json`-Verzeichnisses liegen Text und Prüfung **zusammen** in TypeScript (`rules-*.ts`) — eine Quelle, kein
  Auseinanderlaufen; der Katalog ist über `GATE_CATALOG_VERSION` versioniert. Floor lässt sich nie überstimmen, Reflex nur
  mit begründetem `gates.overrides[]`-Eintrag (`overridden.reason` bleibt im Bericht sichtbar). Kontrast rechnet nach
  WCAG; die kleine HTML/CSS-Leseschicht (`scan.ts`) ist bewusst kein Parser. **Lizenzlese der Vorbilder:** es wurde kein
  Regeltext, Skript oder Code aus hallmark/unslop/impeccable übernommen; die Regeln sind aus den Anforderungen (WCAG,
  Handy-Tippflächen, Modell-Standards) neu formuliert — Attribution entfällt, weil nichts übernommen wurde.
- [x] **T99.11 — Render-Prüfung.** `render-check.ts`: Playwright (dynamisch geladen, kein Laufzeit-Muss) an 360, 390, 820,
  1180, 1440 px — Überlauf, zu breite und zu kleine (< 44 px nur bis 820 px) Bedienelemente, Überdeckung per
  `elementFromPoint`, Konsolenfehler; Befunde werden je Mangel mit allen betroffenen Breiten zusammengefasst. Ohne Browser:
  `render.ran=false` mit Grund, `hubctl mockup verify --render` endet mit **Exit 2** und „Render nicht gelaufen“ — nie ein
  stilles Grün. `hubctl mockup verify` ist damit echt (schreibt `verify/report.json`, `--json`/`--dense`). Die Messung am
  Vorlagen-Screen fand zwei echte Mängel (Kit-Nav 34 px breit, CSP-Meldung zu `frame-ancestors`), beide behoben.
  *Messlauf-Beleg:* Vorlagen-Satz, 1 Screen × 5 Breiten ≈ 0,4 s (lokal, Chromium); eine Zeitreihe für größere Sätze folgt
  mit T99.18.
- [x] **T99.12 — Fresh-Context-Review.** `review.ts`: `buildReviewBrief` baut den Auftragstext **nur** aus Plan-Sicht
  (Titel, Briefing, Richtung, Screens), Screen-HTML und Regelkatalog — ohne `session`, `decision`, Notizen oder frühere
  Berichte (Test prüft das); `parseReviewFindings` liest das Antwort-Array in dasselbe Befundformat, zählt Unpassendes
  als `rejected` und meldet Unlesbares (`unreadable`), nie still verworfen. `mergeReview` trägt die Befunde ein, Floor der
  Durchsicht zählt in `floorFindings` mit („letzte Stimme bei Floor“). hubctl: `review-brief`, `review-merge`.
  **Abweichung:** das `reviews`-Modul ist die Notiz-Rückmeldung von Menschen an Sessions, kein Reviewer-Starter — die
  frische Session startet der Skill (`stages/verify.md`) über die vorhandene Session-Erzeugung.
- [x] **T99.13 — Nachbesserungs-Pässe.** `polish.ts`: feste Reihenfolge `spacing → color → icons → text → type →
  layout → details → motion`, `passOf`/`nextPass` ordnen Befunde zu und enden, sobald kein Floor offen ist; Inventar-Schutz
  `inventoryOf`/`inventoryLoss` (Überschriften, Links, Felder, Handler, `data-flow`) mit Mehrfachzählung; hubctl
  `compare <vorher> <nachher>` (Exit 1 bei Verlust). Stufen-Playbook `polish.md` nennt die Befehle.
- [x] **T99.14 — Prüfstatus in der Seite.** Bereich „Prüfung“ im Betrachter: Floor/Reflex/Finish, Alter des Berichts,
  „Render nicht gelaufen“ als Warnung, frische Durchsicht, Befunde des Screens mit Sprung zur Fundstelle
  (Screen/Variante/Auflösung); roter Floor sperrt „Diese Variante nehmen“ nicht, markiert sie aber. Unlesbarer Bericht
  = „ungeprüft“, nie grün (Modelltest). E2E belegt Zahlen, Warnung, Sprung und Entscheidung.
### M3 — Komponentenquellen (beschlossen) und Optionales
- [x] **T99.15 — Komponentenquellen.** [ADR-0145](../docs/adr/0145-komponentenquellen.md); Vertrag `ComponentSource`
  (+ `ComponentDescriptor`, `SourceCapabilities`, `RankContext`, `ComponentSearchResult`) in
  `packages/contracts/src/mockups/components.ts`; Adapter `local` (Kit-Bausteine, `components.json`) und
  `shadcn-registry` (HTTP/JSON, Namensräume, `install` liefert Dateien ohne zu schreiben) in
  `packages/core/src/modules/mockups/components/`; Ranking über den Quellen (`rankComponents`); `searchComponents` mit
  Zeitlimit je Quelle, Zwischenspeicher (10 min, mit `cachedAt`) und sichtbarem Ausfallgrund; Netz-Schutz für
  Registry-Adressen. Route `GET /api/mockups/components` (`read`), hubctl `mockup components`, Bereich „Komponenten“ in
  der Seite, `components[]` des Plans wird angezeigt. Contract-Suite für beide Adapter; Fixtures statt Fremdnetz.
  **Abweichungen:** Adapter in getrennten Dateien des Core-Moduls statt eigener Pakete (YAGNI, ADR Nr. 7); DNS-basierte
  Umleitung auf private Adressen fängt v1 nicht ab (ADR Nr. 6, die Registry-Liste pflegt ein Mensch).
- [x] **T99.16 — Edit-Hook (optional).** **Verzicht:** ein Hook läge in der Nutzer-/Projekt-`settings.json` des jeweiligen Agenten und läuft bei jedem Speichern; `hubctl mockup verify` (Exit-Code, `--dense`) deckt denselben Zweck ohne Eingriff in fremde Einstellungen. Bei Bedarf eigener Auftrag.
- [x] **T99.17 — Delight-Schicht (optional).** **Verzicht:** braucht einen Registry-Eintrag mit geprüfter Lizenz und eine echte Quelle; ohne Auftrag kein Fremdcode (Stufe `polish.md` nennt die Regel). Die Registry-Anbindung aus T99.15 trägt es später ohne Vertragsänderung.

### Abschluss
- [x] **T99.18 — E2E.** `e2e/specs/mockups-seite.spec.ts` (Namen weichen von der Planung ab — eine Datei statt zwei):
  Liste (gültig/kaputt/Einzeldatei), echte Geräte-Breite, Echt-Modus mit Pixel-7- und **390×844**-Viewport (kein Rahmen,
  kein seitliches Scrollen), Entscheidung, Nebeneinander/Vergleich, Hell/Dunkel, Anmerkungen, Prototyp A → B → C mit
  bösartigem Link, Prüfstatus, Komponenten (AC-P99-11b). Frame-Stichprobe beim Moduswechsel (längster Frame < 500 ms,
  CI-großzügig) als **indikative** K2-Messung; ein Dauer-Messlauf nach `docs/messlauf/` bleibt bewusst aus (Seite hat
  keinen Ereignisstrom, K2 ist dort nicht die Messlatte). Stand-in-Set per `seed()` im Spec.
- [x] **T99.19 — Doku und Regel.** `docs/mockup-werkstatt.md` (Format, Workflow, Prüfen, Komponenten, Befehle),
  Guide-Abschnitt (`docs/guide/README.md`), Funktionsinventar (`page:mockups`, `feature:mockups`), Zeile in
  `AGENTS.md` (Arbeitsweise) und `docs/uebersicht.md`.
- [x] **T99.20 — Menschen-Abnahme nach P000 verschoben.** Eintrag [T000.53](EPIC-000-testsuite-fuer-menschen.md): Set am
  echten Handy und Tablet im Modus *Echt* öffnen, Breitenwechsel, Hell/Dunkel, Prototyp, Offline-Stand.
## 5. Acceptance Criteria

- **AC-P99-1:** Ein Set unter `docs/mockups/<id>/` mit gültigem `design-plan.json` erscheint
  in der Seite „Entwürfe“; ein ungültiger Plan erscheint **mit** sichtbarem Schemafehler (nie
  verschwunden). Bestehende Einzeldateien bleiben sichtbar. *(Test: `mockups.routes.test.ts`,
  `entwuerfe-seite.spec.ts`)*
- **AC-P99-2:** Wenn ein Entwurf `@media (max-width: 600px)` nutzt, dann zeigt der Betrachter
  bei Gerät *phone 390* die Mobilregel **auch auf einem 1440-px-Bildschirm**; bei *tablet 820*
  nicht. *(Test: Geometrie-Spec mit Fixture-Screen, misst Layout im Iframe)*
- **AC-P99-3:** Der Modus *Echt* füllt das Iframe auf einem 390×844-Gerät ohne Rahmen und ohne
  horizontales Scrollen der Seite; Hell/Dunkel wirkt im Entwurf. *(Test: Playwright
  Handy-Viewport)*
- **AC-P99-4:** Nebeneinander zeigt mindestens Handy, Tablet und PC gleichzeitig; der
  Wechsel eines Screens belegt K2 (kein Frame über Budget im Messlauf).
- **AC-P99-5:** Wenn ein Entwurf ein `fetch()` ins Netz, ein `<script>` ohne `interactive`
  oder `window.top.location` versucht, dann muss die Sandbox es verhindern und die Seite den
  Versuch als Hinweis zählen; kein Zugriff auf Token oder PWA-Zustand. Pfad-Flucht und Symlink
  → 404. *(Test: Fixture „bösartiger Entwurf“)*
- **AC-P99-6:** Eine Entscheidung wird in `design-plan.json` geschrieben, überlebt Neustart
  und ist aus Dateien rekonstruierbar (K7-Restore-Test); das Ereignis bleibt ≤ 4 KB (K5).
- **AC-P99-7:** Der Workflow `/mockup <Auftrag>` erzeugt in einer echten Session Briefing,
  ≥ 3 Richtungen, `lo`-Screens und hält an den drei Checkpoints; `check:skills` und
  `check:context` grün. *(Beleg: aufgezeichnete Session als Fixture + Messlauf)*
- **AC-P99-8:** `hubctl mockup validate|verify|manifest --json` liefern versioniertes JSON;
  `manifest` listet jeden Befehl; `--dense` ist messbar kürzer (Tokenzahl im Test).
- **AC-P99-9:** Floor blockiert; Reflex wird nur mit begründetem Override überstimmt und im
  Plan protokolliert; Finish blockiert nie. Wenn der Browser fehlt, dann meldet `verify`
  „Render nicht gelaufen“ und gibt **nicht** grün zurück. *(Test: Browser-Pfad per Umgebung
  weggeschaltet)*
- **AC-P99-10:** Wenn eine Nachbesserung Links, Felder oder Überschriften des Vorher-Inventars
  entfernt, dann schlägt der Pass fehl. *(Test: Redesign-Fixture)*
- **AC-P99-11:** Die Seite ist ohne Schalter erreichbar (Sidebar, Route; Chat: generische P92-Karte, s. T99.3) und zeigt
  offline den letzten Stand mit Zeitstempel (K10).
- **AC-P99-11a:** Ein Prototyp mit `flow[]` lässt sich im Betrachter von Screen A über B nach C durchklicken; ein Link nach außen oder auf `window.top` bleibt wirkungslos. *(Test: Flow-Fixture)*
- **AC-P99-11b:** Wenn `ComponentSource`-Adapter `shadcn-registry` ausfällt, dann zeigt die Suche die lokale Quelle mit Hinweis; die Contract-Suite ist grün für beide Adapter.
- **AC-P99-12:** Menschen-Abnahme am echten Handy und Tablet — nach P000 verschoben (T99.20).

## 6. Premortem

1. **„Die Vorschau lügt.“** Ein skaliertes Iframe oder eine Breite der PWA statt des Geräts
   lässt Medienabfragen falsch greifen — der Entwurf wirkt am Handy anders als im Betrachter.
   ⇒ Iframe-Breite = Gerätebreite, nur Anzeige skaliert (3.4); Geometrie-Test AC-P99-2; Modus
   *Echt* als Gegenprobe am Gerät; ehrlicher Hinweis, dass Pixeldichte und Safe-Area nicht
   simuliert werden.
2. **„Agenten-HTML läuft in meiner PWA.“** Ein Entwurf liest Token, ruft den Hub, navigiert die
   Seite. ⇒ Sandbox ohne `allow-same-origin`, CSP ohne Netz, Skripte nur bei `interactive`,
   eigener Test mit bösartigem Fixture; Policy `read` für Bytes, `approve` für Entscheidung.
3. **„Der Workflow ist ein Bürokratie-Monster.“** Sechs Skills, drei Checkpoints — und der
   Nutzer wollte „zügig“. ⇒ Zeitbudget als Messlatte: erstes `lo`-Screen in unter 10 Minuten
   Messlauf; Abkürzung `/mockup --schnell` (Briefing + ein `lo`, kein Richtungsschritt);
   Checkpoints überspringbar, nie die Prüfung der Floor-Regeln.
4. **„Gates sind Rauschen oder Wunschdenken.“** 40 Regeln schlagen bei Wireframes an
   (Platzhaltertext = „erfundene Fakten“, Graustufen = „Kontrast“). ⇒ Regeln kennen die
   Fassung (`lo` hat eigene Floor-Teilmenge), Kalibrierung an echten Entwürfen (Bestands-
   Mockups unter `docs/mockups/` als Fixtures) **vor** dem Einfrieren; Override mit Begründung.
5. **„Lizenz und Fremdtexte schleichen sich ein.“** Regeln/Skripte aus hallmark, impeccable,
   unslop werden kopiert; unslop ist CC-BY-4.0, die Angaben des Recherche-Dokuments sind
   ungeprüft. ⇒ Regeltexte eigenformuliert; vor jeder Übernahme Lizenz im Repo selbst lesen und
   notieren (T99.10); keine Skripte ohne Lizenzprüfung; Attribution nur bei bewusster Übernahme.
6. **„Seite wird zum zweiten Dateibetrachter.“** Eigene Datei-Ansicht neben P46/P92 — zwei
   Betrachter driften auseinander (Lehre aus P92). ⇒ Nutzt die Sandbox-Bausteine aus
   `files/RenderedViews.tsx`; nur Geräteleiste/Modi sind neu; Inventar-Zeile, ein Spec.
7. **„Offline/Handy scheitert still.“** Iframe-Cache in der installierten PWA (iOS) oder
   `srcDoc`-Limit lässt den Entwurf leer. ⇒ Sichtbarer Fehlzustand statt leerer Fläche, Geräte-
   termin nach P000, Ausweichweg „Im Browser öffnen“, Größenbudget je Screen mit `omitted`.
8. **„Kein Ort für den Schwung.“** Skills liegen im Repo, Nutzer startet sie nie. ⇒ Leer-Zustand
   der Seite startet direkt die Session mit `/mockup`; Chat-Karte für neue Sets (P92-Muster).

## 7. Definition of Done

`npm run lint && npm run typecheck` und die betroffenen Testdateien rot-dann-grün
(`mockups.routes.test.ts`, Schema-Test in `packages/contracts`, Gate-Regel-Fixtures,
`hubctl`-Befehlstests, Fleet-Test, PWA-Modelltests); neue Specs in `e2e/specs/`
(`entwuerfe-seite.spec.ts`, `entwuerfe-echt-handy.spec.ts`); `npm run gate` lokal grün (inkl.
`check:arch`, `check:commits`, `check:context`, `check:epics`, `check:skills`, `check:i18n`);
GitHub-Actions (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün — Rot allein wegen der
Umgebung wird benannt, nie als Pass gezählt
([`docs/testing-e2e.md`](../docs/testing-e2e.md), [`docs/ci-runbook.md`](../docs/ci-runbook.md)).
ADR angenommen; Tracker-Issue angelegt und in der Statuszeile geführt; jeder Defekt-Task-PR trägt
`Fixes #<nr>`. Doku T99.19 geschrieben; Menschen-Abnahme nach P000 eingetragen (T99.20).
Erreichbarkeit: Seite in Sidebar, Route und Chat-Karte aktiv, Skills im Index, `hubctl mockup`
im `manifest` — hinter keinem Schalter. M3 ist beschlossen (T99.15 gehört zum Abschluss); nur T99.16 und T99.17 sind optional und blockieren den Abschluss
nicht, sofern ihr Verzicht im Status vermerkt ist.

## 8. Retro (02.12.2026)

**Belege:** PRs #702, #703, #706, #707 (alle gemergt), ADR-0144/0145, 46 Gate-Regeln, 11 E2E-Specs `mockups-seite`.
- **AC-P99-1…10, 11a, 11b:** durch Tests belegt (Core, Hub-Integration, hubctl, PWA-Modell, E2E). AC-P99-4 (K2) nur als
  Stichprobe; AC-P99-7 (aufgezeichnete Session als Fixture) **nicht** belegt — der Workflow ist als Skill geschrieben, aber
  nicht in einer echten Session aufgezeichnet. AC-P99-11 ohne eigene Chat-Karte (generische P92-Karte). AC-P99-12 → T000.53.
- **Gelernt:** (1) ADR-Nummern vor dem Schreiben gegen `main` prüfen (0143 kollidierte mit Dark Fabric). (2) Gestapelte PRs
  vervielfachen CI-Läufe; kleiner schneiden oder früher mergen. (3) Neue Dock-Einträge brechen Dock-Specs auf Mobile und
  Desktop unterschiedlich. (4) Auto-Merge kann PRs mit rotem, nicht erforderlichem E2E-Check mergen — Spec-Nachzug lief als
  eigener PR.
- **Folge-Aufgaben:** Deep-Link `#/entwuerfe/<id>` und Hub-Erkennung neuer Sätze; Knopf „Entwurf anlegen“; echter
  Probelauf `/mockup` mit Aufzeichnung (AC-P99-7); optional Edit-Hook und hairline-Registry (T99.16/T99.17).
