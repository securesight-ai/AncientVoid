# EPIC-P92 — Ergebnisse im Chat: Von Agenten erzeugte Dateien anklicken, ansehen, herunterladen

**Status:** abgeschlossen 29.11.2026 (Code + automatisierte Tests grün, alle PRs gemergt) — Menschen-Abnahme nach P000 verschoben (T000.43) · **Phase:** P92 · **Dauer:** 3–4 Agenten-Wochen · **Tracker:** [#492](https://github.com/securesight-ai/AncientVoid/issues/492)
**Abhängigkeit:** Epic-Gating regulär (P82 grün als letztes abgeschlossene Phase; P83–P91 in Umsetzung bzw. Entwurf). Der ausdrückliche Planungsauftrag erlaubt den Entwurf vor grünen Vorgängern, keine Umsetzung. Baut auf fertigem Grund: P7/T7.10 + [ADR-0022](../docs/adr/0022-attachments.md) (Anhänge), P43 (Chat in Zügen), P46 + [ADR-0058](../docs/adr/0058-projekt-explorer-dateizugriff.md) (Datei-Betrachter), P14 (Worktree-Hygiene). Berührt [P85](EPIC-P85-links-und-bildvorschau-fuer-alle-adapter.md) (Link-Klick-Policy T85.2, Tool-Resolver T85.4/5) — Schnittstelle in §3.8, keine Dopplung. Geräteabnahme → [P000](EPIC-000-testsuite-fuer-menschen.md).

## 1. Ziel

Nutzerauftrag 29.11.2026: Es sei „glaube ich nicht möglich, mir Dateien erstellen zu
lassen und hier im Chat anklicken zu können, um sie entweder herunterladen oder
ansehen zu können“ — zu prüfen und sauber für viele Dateiformate umzusetzen.

**Zielzustand in einem Satz:** „Erstell mir …“ → unter der Antwort steht eine Karte je
Ergebnis; ein Tipp zeigt es, ein Knopf lädt es herunter — auf jedem Adapter, ohne
Token, ohne Sonderwissen des Agenten; wer es ausdrücklich benennt, macht es dauerhaft.

Messlatten: **K2** (Chat ohne Frame-Lag bei 30 ev/s), **K5** (Events ≤ 4 KB), **K7**
(Zustand aus JSONL rekonstruierbar), **K8** (20 parallele Sessions ohne Verlust),
**K10** (Offline mit Zeitstempel). fail-loud (AGENTS.md Regel 6); PRD §8.5 —
Agenten-Ausgabe ist Daten, nie Befehl.

## 2. Scope (In / Out)

**In:** Vertrag + ADR; Erkennung am Zugende aus drei Quellen; Ergebnis-Karte im Chat
außerhalb der Faltung; klickbare Datei-Links auf die eigene Session; **ein**
Betrachter für Arbeitsordner-Dateien und Anhänge inkl. Download; Snapshots für
benannte Ergebnisse; Fleet-Strecke; zwei Format-Lücken (Markdown mit relativen
Bildern, XLSX/ODS als Tabelle); Doku und Agenten-Regel; E2E je Gerät.

**Out:** Nativer Client (P32 bleibt vertagt); ein Artefakt-Modus mit **ausgeführtem**
HTML/JS (Claude-Artefakt-Parität); Dateien **außerhalb** des Arbeitsordners liefern
(`/tmp`, `~/Documents`); ein `hubctl`-Kommando zum Sichern (die Route aus §3.6
genügt zuerst, das Kommando kommt bei Bedarf); Retention/Aufräumen für
Snapshots; PDF-Miniatur und Archiv-Verzeichnis für `tar`/`7z` (optional, §3.7); ein
hub-injizierter Systemhinweis für fremde Repos (§3.8); externe Links (bleiben P85);
jede Änderung am Adapter-Vertrag.

## 3. Design-Details

### 3.1 Ist-Befund (Code-Sichtung und Messung 29.11.2026)

Gemessen gegen einen **isolierten** Hub (`createHubApp`, temp-Datadir, HEAD 7d7ac16a,
Node v26.13.1) — nicht gegen den laufenden Hub.

| # | Befund | Beleg |
|---|---|---|
| 1 | Ein Agent hat **keinen Weg**, eine Datei in den Hub zu geben. `POST /api/attachments` ist die einzige Tür (ADR-0022); Policy `attachments.upload` = Agent **deny**. Kein Adapter reicht ein Hub-Token an den Harness (Env einer laufenden Sitzung: `ANCIENTVOID_SESSION_ID`, `ANCIENTVOID_WORKER_ID`, `ANCIENTVOID_CONFIG` — kein `ANCIENTVOID_TOKEN`; Ausnahme sind Eval-Läufe, `evaluation-launcher.ts`). | Upload mit `agent:pi` → **403** „Nicht erlaubt für agent:pi: attachments.upload“; ohne Token → 401. `apps/hub/src/platform/policy.ts`, `packages/contracts/src/approvals/policy.ts` |
| 2 | Das Rezept in [`docs/datei-links-fuer-agenten.md`](../docs/datei-links-fuer-agenten.md) (`curl … Bearer $AV_TOKEN`) funktioniert nur mit dem **Geräte-Token eines Menschen** — der Agent handelt dann als Mensch. Das ist eine Umgehung, kein vorgesehener Weg. | ebd.; Policy-Tabelle |
| 3 | Der Chat macht nur `http(s)`/`mailto` klickbar. `[Bericht](output/bericht.pdf)`, `#/sessions/<id>/datei/output/bericht.pdf` (nackt oder als Markdown-Link) bleiben **Text**. Klickbar wäre nur eine absolute `https://<hub>/…`-URL — die kennt der Agent nicht (kein Hub-URL im Env), und sie landet laut BUG-0290 im falschen Fenster. | `parseInline` (drei Fälle gemessen); `SAFE_HREF` in `apps/pwa/src/shared/markdown.ts` |
| 4 | Was ein Agent **schreibt**, hat keine Karte. `tool-image.ts` kennt nur `read` (P85 §3.3); in der Zug-Ansicht hängen Vorschauen am Schritt, und die Arbeit **faltet am Zugende zu einer Zeile**. | `turns.ts` (`closeTurn`), `ChatTurns.tsx` (`WorkBlock`: offen nur, solange `running` oder vom Nutzer gewählt) |
| 5 | **Zwei Betrachter, ungleiche Fähigkeiten.** `AttachmentViewer` (Anhänge, alles außer Bild) zeigt nur Auslesetext, hat keinen Download-Knopf, rendert kein PDF. `FileViewer` (Arbeitsordner, ADR-0058) kann Quelltext, Markdown, Mermaid, JSON, YAML, CSV, Notebook, SVG, HTML (Sandbox), Archiv, Office, Bild, Audio, Video, PDF, Hex, Download. Hub-seitig genauso: `/api/code/raw` liefert Range/206, ETag, nosniff, CSP-Sandbox, `download=1`; `/api/attachments/:id/content` liefert **keins davon**. | Messreihe: Range auf Anhang → 200 statt 206, kein ETag, keine CSP; ein PDF ohne Textlayer zeigt im Anhang-Betrachter „Kein Text im Bild erkannt…“ |
| 6 | Arbeitsordner sind **vergänglich** (P14: `hubctl worktrees prune`), der Anhang-Speicher dauerhaft, nach Hash dedupliziert und Teil des Backups. | `session-manager-lifecycle.ts` (`ensureWorkdir`), `apps/hubctl/src/backup.ts` |
| 7 | Laufzeit eines Datei-Spaziergangs (readdir + stat, warm): Worktree 2.465 Dateien → **22 ms**; Haupt-Checkout mit Beschnitt (`.git`, `node_modules`, …) 17.865 Dateien → **229 ms**; **ohne** Beschnitt 120.550 Dateien → **2.170 ms**. `git status --porcelain` → 11 ms. | Wegwerf-Messung 29.11.2026 — Grundlage für Beschnitt und Zeitbudget in §3.3 |

**Fazit.** Es fehlen fünf Dinge, nicht eines: (a) ein Eingang für erzeugte Dateien
ohne Token, (b) eine sichtbare Karte außerhalb der Faltung, (c) ein Betrachter mit
Download für alles, (d) Halt über den Arbeitsordner hinaus, (e) eine Regel, die
Agenten den einen Tipp gibt. Der Hub ist dafür die richtige Stelle: Er **beendet
jeden Zug selbst** (`session.turn_end` in `session-manager-runtime.ts`), kennt den
Arbeitsordner (`workdirOf`) und darf `emitSystem`. Vom Harness wird nichts verlangt.

### 3.2 Begriffe und Vertrag (ADR-0130)

- **Ergebnis (Artefakt):** Datei im Arbeitsordner der Session, die in einem Zug
  **neu entstanden** ist und **kein Programmtext** ist — oder die der Agent
  **ausdrücklich benennt**.
- **Fundort:** `{ session, path }` (Arbeitsordner, live) oder `{ attachment }`
  (Snapshot, dauerhaft). Ein Snapshot hat Vorrang, sobald er existiert.

```ts
// packages/contracts/src/attachments/artifact.ts — öffentlicher Vertrag
export const ArtifactRef = z.object({
  name: z.string().min(1).max(255),            // Dateiname
  path: z.string().min(1).max(4096),           // relativ zum Arbeitsordner, nie absolut, kein ".."
  mimeType: z.string().max(255),
  bytes: z.number().int().nonnegative(),
  family: ViewerFamily.nullable(),             // aus mimeOf (core/code) — eine Quelle für die Familie
  origin: z.enum(["written", "found", "named"]),
  attachmentId: AttachmentId.optional(),       // gesetzt = Snapshot vorhanden
});
```

- Ereignis: `type: "system"`, `payload: { kind: "session.artifacts", artifacts,
  omitted, reason }`. Das zod-Event-Schema bleibt unverändert (`payload` ist offen);
  neu ist die **Bedeutung** — deshalb der Vertrag in `@ancientvoid/contracts` und
  ein ADR (AGENTS.md Regel 1).
- **K5:** höchstens `ARTIFACTS_MAX = 12` Verweise je Ereignis (≈ 2,5 KB), `omitted`
  zählt den Rest, `reason` nennt einen Abbruch („Zeitbudget überschritten“). Nichts
  fällt still weg.
- `AttachmentRecord` (ADR-0022) bekommt additive Felder `origin?: "agent"` und
  `source?: { sessionId, path }` — Herkunft für Anzeige und spätere Retention.

### 3.3 Erkennen am Zugende (Hub)

Zeitpunkt: **nach** `session.turn_end` (`settle` in `session-manager-runtime.ts`),
nie davor — Zugende und Folge-Eingabe warten nicht auf die Suche. Die Suche liest mit
`fs.promises` und gibt regelmäßig die Kontrolle ab: synchron würden 229 ms jeden
anderen Tail blockieren (K2/K8).

| Quelle | `origin` | Woher | Stärke / Grenze |
|---|---|---|---|
| Schreib-Werkzeug | `written` | `tool_use` des Zugs: Schreib-/Erzeug-Aliase (dieselben Regeln wie `turns.ts` `KIND_RULES`, Resolver aus P85 T85.4/5), Pfad-Schlüssel `path\|file_path\|file\|filePath` | exakt — aber nur, wo es Werkzeugereignisse gibt (aider/hermes/jsonrpc: keine, P85 §3.3) |
| Spaziergang | `found` | Dateien mit `mtime ∈ [Zugbeginn, Zugende]`; beschnitten um `.git`, `node_modules`, `.venv`/`venv`, `__pycache__`, `target`, `test-results`, `playwright-report`; `git status --porcelain` scheidet „geändert“ von „neu“ | **jede Adapter-Familie**; einzige Quelle in ignorierten Ausgabeordnern (`output/`, `dist/`, `build/`) |
| Benennung | `named` | Antworttext des Zugs: Markdown-Link mit relativem Ziel (`[Bericht](output/bericht.pdf)`) oder Pfad in Backticks; nur Ziele, die im Arbeitsordner existieren | die Absicht des Agenten — das Einzige, was automatisch gesichert wird (§3.6) |

Filter gegen Rauschen, in dieser Reihenfolge:

1. **Neu, nicht geändert.** Die Datei war nicht im Arbeitsstand vor dem Zug
   (untracked, added, ignoriert; ohne Git: mtime im Fenster). Getrackte, nur
   geänderte Dateien sind Diff, kein Ergebnis.
2. **Kein Programmtext.** Erweiterung nicht in der Code-Liste (neben
   `attachmentKind` in `contracts/attachments`, eine Stelle). `write` auf
   `src/a.ts` bleibt Schritt.
3. **Kein Zwischenprodukt.** Bau- und Test-Ordner der Beschnittliste; `*.log`,
   `*.tsbuildinfo`, Coverage.
4. **Schon gezeigt.** Gleicher Inhalts-Hash wie ein früheres Ergebnis dieser
   Session — gelesen aus dem Journal (K7, kein Zusatzzustand). Ein Binary, das
   jeder Bau neu schreibt, erscheint einmal.
5. **Benannt hebt 1–3 auf.** `named` setzt sich gegen alle Filter durch — ein
   generiertes Skript darf Ergebnis sein.

Startwerte, nach dem Messlauf (T92.3) geschärft — [`docs/messlauf/2026-11-29-p92-zugende.md`](../docs/messlauf/2026-11-29-p92-zugende.md):
Zeitbudget 1.500 ms (gehalten), höchstens 50.000 Dateien je Suche; der Hub schließt seinen
Datadir aus, liegt er im Arbeitsordner (ohne das: Budget gerissen, 147 ms Event-Loop-Block). Der git-lose „direkte“ Arbeitsort (ADR-0057) lebt mit Quelle
2 allein und der Unschärfe „mtime im Fenster“ — dokumentiert, nicht verborgen.

### 3.4 Karte im Chat (PWA)

- `turns.ts` kennt eine weitere Chat-Zeile: `session.artifacts` gehört zum eben
  geschlossenen Zug und steht **nach der Antwort** — außerhalb des `WorkBlock`,
  überlebt also die Faltung (der Fix zu Befund 4). Systemereignisse bleiben
  sonst unsichtbar (`showInChat`); das hier ist das eine, das der Chat bewusst zeigt.
- `features/session/Artifacts.tsx`: eine Zeile je Datei — Glyphe nach `family` und
  Erweiterung, Name, Größe. Bilder, SVG und Mermaid mit Miniatur (Blob, lazy erst im
  sichtbaren Bereich — K2). `omitted > 0` → „+N weitere im Datei-Tab“.
- Knöpfe je Karte: **Öffnen** (Bild → vorhandenes Vollbild `LightboxShell`; alles
  andere → Datei-Tab der Session über `fileHash(sessionId, path, hostId)`; mit
  Snapshot → `#/anhang/<id>`), **Herunterladen** (`codeRawUrl(…, download=1)` →
  Blob → `a[download]`), **Sichern** (§3.6, nur solange kein Snapshot existiert).
- Zustände ehrlich statt leer: „Arbeitsordner entfernt“, „zu groß für Vorschau“
  (`BLOB_MAX_BYTES` 64 MB) bzw. „zu groß für Download“ (256 MB — bestehende Grenzen
  des Betrachters), „offline“ (K10, mit Zeitstempel).
- Chat-Markdown: relative Linkziele und `#/…`-Routen der **eigenen** Session werden
  klickbar und in-app geöffnet (heute Text, Befund 3).

### 3.5 Ein Betrachter für beide Fundorte

- `FileViewer` nimmt neben `session=`/`project=`/`vault=` ein **Anhang-Ziel**
  (`attachment=<id>`). Der Hub bedient Meta/Range/Raw für Anhänge mit denselben
  Garantien wie `/api/code/raw`: Range/206, ETag, nosniff, CSP-Sandbox,
  `download=1`, Dateiname aus dem Datensatz. **Eine** Ausgabe-Hülle für Bytes in
  `code.routes.ts`/`attachments.routes.ts` — keine zweite Kopie der Header-Logik.
- `AttachmentViewer` **entfällt** (`ponytail-review`: `delete`). `#/anhang/<id>`
  rendert Bild → Vollbild, sonst → `FileViewer`. Nutzer-Uploads (PDF, Office, CSV)
  bekommen damit sofort Anzeige und Download — heute nur Auslesetext.
- Anhänge werden über `hostApi(hostId)` geholt. `Attachments.tsx` nutzt bislang das
  geräte-lokale `useApi()`; die Karte einer Session auf einem fremden Host zeigte
  sonst ins Leere.

### 3.6 Dauerhaftigkeit: Snapshots

- Gesichert wird, **was benannt wurde** (`named`), und was ein Mensch mit
  **Sichern** anstößt. Alles andere bleibt live im Arbeitsordner — bewusst: Builds
  und Caches sollen den Hub-Speicher nicht füllen; eine Retention für Anhänge gibt
  es heute nicht.
- Weg: Der Hub kopiert die Bytes in den Anhang-Speicher (`AttachmentStore.save`:
  sha256, dedupliziert) und schreibt `session.artifact_saved { path, attachmentId }`
  als Folgereignis; die Karte rüstet auf. **Kein** automatisches OCR — ein Ergebnis
  ist Ausgabe, keine Eingabe.
- Grenzen, sichtbar in der Karte: `MAX_ATTACHMENT_BYTES` (25 MB) → „zu groß zum
  Sichern“; Ignorier-Liste für Schlüsseldateien (`.env*`, `*.pem`, `*.key`,
  `id_rsa*`, `*.p12`, `*.kdbx`, `credentials*`, `secrets*`) → „nicht gesichert:
  Schlüsseldatei“.
- Rechte: neue Operation `artifacts.save` — Mensch/Flotte `allow`, Agent `approve`
  (Antrag statt geborgtem Menschen-Token), Bridge/Companion/Display `deny`.
  `attachments.upload` bleibt für Agenten `deny`; Messung 1 wird der Regressionstest.

### 3.7 Formate — was die Karte zeigt, was Öffnen kann

„Öffnen“ ist überall der Betrachter aus §3.5; „neu“ markiert die Lücken dieses Epics.

| Klasse | Formate | Karte | Öffnen | Herunterladen |
|---|---|---|---|---|
| Bild | png jpg jpeg gif webp avif bmp ico | Miniatur | inline | ja |
| Vektor | svg | Miniatur (passiv) | gerendert + Quelltext | ja |
| Dokument | pdf | Glyphe | PDF-Viewer (iframe ohne Rechte) | ja |
| Text-Dokument | md markdown txt log rst adoc | erste Zeilen | gerendert / Quelltext | ja; **neu:** relative Bilder im Markdown |
| Daten | csv tsv json yaml yml | Zeilen-/Knotenzahl | Tabelle / Baum | ja |
| Interaktiv | html htm | Glyphe + „in Sandbox“ | iframe ohne Rechte | ja — **nie** inline im Chat |
| Notebook | ipynb | Zellenzahl | Notebook-Ansicht | ja |
| Diagramm | mmd mermaid | Miniatur (passiv) | gerendert | ja |
| Office | docx xlsx pptx odt ods odp | Abschnitte | Abschnitte; **neu:** xlsx/ods als Tabelle | ja |
| Archiv | zip jar whl apk | Einträge | Inhaltsverzeichnis | ja; `tar*`/`7z` optional |
| Audio · Video | mp3 wav ogg m4a flac · mp4 webm mov | Glyphe | Player | ja |
| Programmtext | js ts py go rs java … | Glyphe | Quelltext | ja — nur wenn benannt |
| Unbekannt · Exec | bin exe sh AppImage desktop … | Glyphe + Hinweis | Hex | ja, als `attachment`/octet-stream |
| Zu groß | > 64 MB / > 256 MB | „zu groß“ | Hex, abschnittsweise | nein, sichtbar |

### 3.8 Konvention für Agenten; Schnittstelle zu P85

- Die ganze Konvention: **in der Antwort relative Markdown-Links auf Ergebnis-Dateien**
  (`[Bericht (PDF)](output/bericht.pdf)`). Kein curl, kein Token, kein Upload.
- Gelehrt über die bestehende Regel in `AGENTS.md` („Bild verarbeitet? …“ wird zu
  „Ergebnis erzeugt? verlinken“; das curl-Rezept entfällt) und
  `docs/datei-links-fuer-agenten.md` (Umbenennung von `bild-links-fuer-agenten.md`,
  Verweise ziehen nach). Agenten außerhalb dieses Repos brauchen die Regel nicht —
  die automatische Erkennung ist der Standardweg, die Benennung die Aufwertung.
- **Kein** hub-injizierter Systemhinweis in fremde Repos: Context-Regeln brauchen
  nach AGENTS.md (P90 §3.6) einen belegten Vergleich — nicht Teil dieses Epics.
- **P85:** Die zentrale Link-Klick-Policy (T85.2: „eigene Hash-Route → in-app“) ist
  Vorbedingung für klickbare `#/…`-Links; der Tool-Resolver (T85.4/5) liefert die
  Aliase für Quelle `written`. P92 liefert im Gegenzug den Klassifikator „Datei der
  eigenen Session“ als reine Funktion (`sessionFileTarget(href, sessionRef)`), den
  T85.2 einordnet. Startet P92 vor P85, kommt dieser Klassifikator aus P92 — eine
  Funktion, ein Ort, keine zweite Policy.

### 3.9 Sicherheit (PRD §8.5, ADR-0058 §8)

1. **Daten, keine Befehle.** Pfade und Namen aus Agententext sind Daten. Der Hub
   liest nur Dateien **innerhalb** des Arbeitsordners (`containedPath`, Symlinks
   aufgelöst; gemessen: `../../etc/passwd` → 404), führt nichts aus, öffnet nichts
   von selbst.
2. **Aktiver Inhalt bleibt passiv.** HTML nur im Sandbox-iframe (CSP `default-src
   'none'`), SVG und Bilder als `<img>`, nie `innerHTML`. Die Karte bettet kein
   HTML- und kein SVG-Dokument ein.
3. **Executables und Skripte** immer als `attachment` + `application/octet-stream`;
   die Karte sagt „nur herunterladen“.
4. **Auslieferung** auf allen Byte-Routen mit `nosniff` + CSP `sandbox` — die
   Anhang-Route zieht nach (heute ohne, Befund 5).
5. **Geheimnisse** bleiben draußen: Ignorier-Liste für Snapshots (§3.6).
6. **Rechte bleiben, wie sie sind.** Der Hub sichert nur Ergebnisse der eigenen
   Session und nur bei Benennung durch deren Agent oder Knopf eines Menschen.
   Agenten erhalten keinen Upload-Zugang.
7. **Fleet** nur über die Allowlist: `FLEET_ROUTABLE` enthält die Lese-Endpunkte
   `code/*` (tree, meta, range, raw, find, line, archive, office) und `attachments`;
   kein neuer Endpunkt jenseits davon, `/api/local-files` bleibt unroutbar.
8. **Größen.** K5 fürs Ereignis; Bytes lädt die Karte lazy (K2); Snapshots bis
   25 MB, darüber live mit Grund.

### 3.10 Fleet, Offline, Wiederherstellung

- **Fleet:** Ereignis kommt über den normalen Strom, Bytes über die routbaren
  Routen — für Sessions auf einem fremden Host ändert sich am Vertrag nichts.
- **Offline:** Karte zeigt Name, Größe und Zeit aus dem Journal (K10); Bytes erst
  wieder online.
- **Wiederherstellung (K7):** Kartenzustand = JSONL (`session.artifacts` +
  `session.artifact_saved`) + Anhang-Tabelle. Fehlt eine Snapshot-Datei, zeigt die
  Karte „Datei fehlt im Speicher“ statt eines Fehlers in der Konsole.

## 4. Aufgaben

**Schnitt A — sichtbar und klickbar (live).** Liefert den Nutzwert für jede
Adapter-Familie, ohne dass der Agent etwas tut.

- [x] **T92.1 — Vertrag und ADR.** `ArtifactRef`, `ARTIFACTS_MAX`, Code-Liste
  (`isCodePath`), Ereignisformen `session.artifacts`/`session.artifact_saved`,
  additive Felder auf `AttachmentRecord`, Policy-Operation `artifacts.save`;
  `docs/adr/0130-ergebnisse-im-chat.md`. K5-Test
  `packages/contracts/test/attachments/artifact.test.ts` (12 Verweise serialisiert
  ≤ 4 KB) rot→grün. **K5.**
- [x] **T92.2 — Erkennung als reine Funktion.** `collectArtifacts({ root, window,
  hints, journal })` in `packages/core/src/modules/attachments/artifacts.ts`:
  Filter 1–5, Beschnittliste, Hash-Dedup, Obergrenzen. Tests rot→grün in
  `packages/core/test/modules/attachments/artifacts.test.ts`: untracked in
  ignoriertem `output/`, getrackt-geändert ≠ neu, Code-Liste, Bau-Ordner, Benennung
  hebt Filter auf, Pfad-Flucht und Symlink nach draußen, Schlüsseldatei, ohne Git,
  Zeitbudget → `reason`. **K5/K7.**
- [x] **T92.3 — Haken am Zugende.** Nach `session.turn_end` auslösen, asynchron,
  Ereignis danach; `omitted`/`reason`. Integrationstest
  `apps/hub/test/modules/attachments/artifacts.integration.test.ts` (Muster
  `fleet-anhang-hochladen.test.ts`). Messlauf K8 `scripts/messlauf-p92-zugende.mjs`:
  20 Sessions, Suche im größten realen Repo im direkten Arbeitsort — p95 der Suche
  und längste Blockierung des Event-Loops; Zahl in den Commit, Ablage nach Skill
  `messlauf`. **K2/K8.**
- [x] **T92.4 — Karte.** `turns.ts` (neues `ChatItem`), `event-filter.ts`
  (`showInChat`), `ChatTurns.tsx`, `features/session/Artifacts.tsx`, i18n de/en;
  Öffnen/Herunterladen/Sichern, Zustände. `apps/pwa/test/features/turns.test.ts`
  (Karte nach der Antwort, außerhalb der Faltung) rot→grün. **K2/K10.**
- [x] **T92.5 — Datei-Links der eigenen Session.** `markdown.ts`: relative Ziele und
  `#/sessions/<id>/datei/…` als Link — nur der eigenen Session;
  `javascript:`, `data:`, fremde Herkunft bleiben Text. `sessionFileTarget` als
  Baustein für P85 T85.2. `apps/pwa/test/shared/markdown.test.ts` rot→grün.

**Schnitt B — ein Betrachter, Halt.** Hebt Anhänge und Arbeitsordner-Dateien auf
einen Stand und macht benannte Ergebnisse dauerhaft.

- [x] **T92.6 — Byte-Parität und ein Betrachter.** Anhang-Ziel in Meta/Range/Raw
  mit Range/ETag/nosniff/CSP/`download=1`; gemeinsame Hülle; `FileViewer` für
  Anhänge; `AttachmentViewer` löschen; `hostApi(hostId)` für Anhänge. Tests
  `apps/hub/test/modules/code/explorer.routes.test.ts` (Anhang-Ziel) und
  `apps/hub/test/modules/attachments/attachments.routes.test.ts` (206, Download-
  Header, CSP) rot→grün.
- [x] **T92.7 — Snapshots.** `POST /api/sessions/:id/artifacts { path }` (Policy
  `artifacts.save`), automatische Sicherung für `named`, `session.artifact_saved`,
  Ignorier-Liste, 25-MB-Grenze; kein OCR. K7-Replay-Test: Session mit drei
  Ergebnissen, eines gesichert, Snapshot-Datei gelöscht → Karte „fehlt im Speicher“;
  Restore < 3 s. **K7.**
- [x] **T92.8 — Fleet.** Zwei-Hub-Test (Muster `fleet-anhang-hochladen.test.ts`):
  Karte einer Session auf dem Peer, Bytes über `/api/hosts/<id>/code/raw` und
  `/api/attachments/<id>/content`.

**Schnitt C — Formate, Doku, Geräte.** Schließt die Format-Lücken, lehrt die Regel
und belegt je Gerät.

- [x] **T92.9 — Format-Lücken.** Markdown-Ansicht mit relativen Bildern (passiv,
  gleicher Fundort); XLSX/ODS als Tabelle (Zellen statt Abschnitte). Optional nach
  Nutzerverfolg: Verzeichnis für `tar*`/`7z`, PDF-Miniatur per `pdftoppm`.
- [x] **T92.10 — Doku und Regel.** `docs/datei-links-fuer-agenten.md` (umbenannt,
  allgemein gefasst; Verweise nachziehen: `AGENTS.md`, `docs/uebersicht.md`, P85,
  BUG-0290, `PROGRESS.md`; Abstimmung mit P85 T85.6 — eine Datei, neuer Name); `AGENTS.md`-Regel ersetzt das curl-Rezept (eine Regel,
  kein neuer Regelkörper); Funktionsinventar (nächste freie S-Nummern: Ergebnis-Karte,
  Anhang-Betrachter mit Download) mit Spec-Bezug; `check:context` grün.
- [x] **T92.11 — E2E.** `e2e/specs/ergebnisse-im-chat.spec.ts` (Stand-in-Provider
  schreibt `output/bericht.pdf`, ein Bild und eine Antwort mit Link → Karten,
  Öffnen, Download-Header, Sichern-Zustand) und `e2e/specs/anhang-betrachter.spec.ts`
  (hochgeladenes PDF öffnet den Betrachter mit Download); Handy, Tablet, PC —
  Vorbild `anhang-bilder.spec.ts`. Fehlt der Browser, skippt der Test sichtbar.
- [ ] **T92.12 — Menschen-Abnahme am Handy** (nach P000 verschoben → T000.43).
  (Herkunft: AC-P92-8) Download landet in Dateien/Downloads,
  Vollbild, Karte in einer echten laufenden Session. Beleg: Datum, Gerät, Urteil.

## 5. Acceptance Criteria

- **AC-P92-1:** In einer echten Session (belegt für pi, claude, codex, opencode)
  erscheint nach „Erstell …“ eine Karte je Ergebnis — ohne Zutun des Agenten und
  ohne Token. Ein `write` auf eine bestehende Quelldatei zeigt **keine** Karte.
- **AC-P92-2:** Bild-Tipp → Vollbild. PDF, Markdown, CSV, HTML, Office, Archiv,
  Audio und Video öffnen im Betrachter. Jede Karte hat einen Download, der die
  Originalbytes unter dem Originalnamen liefert (Hash gleich).
- **AC-P92-3:** Ein benanntes Ergebnis überlebt das Ende der Session und das
  Entfernen des Worktrees: `#/anhang/<id>` zeigt dasselbe. Ein nicht gesichertes
  zeigt sichtbar „Arbeitsordner entfernt“.
- **AC-P92-4:** Nichts wird still gekürzt: `omitted` und `reason` stehen in der
  Karte; das Ereignis bleibt unter K5; pro Zug erscheint keine Karte für
  getrackt-geänderten Quelltext.
- **AC-P92-5:** Die Grenzen halten als Tests: Agenten-Upload → 403; Pfad-Flucht und
  Symlink nach draußen → 404; HTML wird nie inline gerendert; Executables nur als
  `attachment`; Schlüsseldateien werden nicht gesichert.
- **AC-P92-6:** Eine Session auf einem fremden Host zeigt Karten und liefert Bytes
  über die Fleet-Strecke.
- **AC-P92-7:** Die Zugende-Suche hält das Budget im größten realen Repo bei 20
  parallelen Sessions (p95 aus T92.3); der Event-Loop blockiert nicht messbar;
  K7-Restore-Test grün.
- **AC-P92-8:** Menschen-Abnahme am Handy (Download landet in Dateien, Vollbild,
  Karte in echter Session) — nach P000 verschoben (T92.12).

## 6. Premortem

1. **„Rauschen überdeckt den Chat.“** Agenten erzeugen Dutzende Dateien je Zug
   (Builds, Caches, Berichte); Karten fluten, das Auge blendet die Zeile aus. ⇒
   Filter „neu ∧ kein Programmtext ∧ kein Zwischenprodukt“, harte Obergrenze mit
   `omitted`, eine Zeile statt Raster; Kalibrierung an aufgezeichneten echten
   Sessions (Fixtures) **vor** dem Einfrieren der Listen in T92.2.
2. **„Das Zugende wird langsam.“** Ein Spaziergang über einen baumgroßen
   Arbeitsordner im direkten Modus verzögert Folge-Eingaben oder blockiert andere
   Tails — gemessen 2.170 ms ohne Beschnitt. ⇒ asynchron nach `turn_end`, Budget
   mit `reason`, Beschnittliste, Messlauf T92.3; ohne Zahl kein Standard-an.
3. **„Die Rechtegrenze rutscht.“** Der bequeme Weg heißt `attachments.upload:
   agent allow` — danach füllt jeder Agent den Hub-Speicher und parkt Geheimnisse.
   ⇒ Policy bleibt `deny`, Messung 1 als Regressionstest; Snapshots nur hub-seitig
   für die eigene Session; Ignorier-Liste; `approve` statt `allow` für die Route.
4. **„Tote Karten.“** Worktree weg (P14), Session archiviert, direkter Arbeitsort
   umgezogen — die Karte führt ins Leere. ⇒ Zustand „nicht mehr vorhanden“ sichtbar,
   Sichern-Knopf, Benennung = dauerhaft; E2E mit entferntem Arbeitsordner.
5. **„Zwei Betrachter bleiben zwei.“** `FileViewer` lernt das Anhang-Ziel, aber
   `AttachmentViewer` bleibt aus Bequemlichkeit stehen — die Fähigkeiten driften
   weiter auseinander. ⇒ T92.6 löscht ihn; eine Inventar-Zeile, ein Spec.
6. **„Der Download am Handy scheitert still.“** `a[download]` mit Blob in der
   installierten PWA (iOS) öffnet statt zu speichern oder tut nichts — der
   Chromium-E2E ist grün. ⇒ Gerätetermin nach P000; sichtbarer Fehlschlag (Toast)
   statt nichts; „Im Browser öffnen“ als Ausweichweg.
7. **„Die Konvention kennt niemand.“** Agenten außerhalb dieses Repos verlinken
   nicht — dann gibt es nur live-Karten ohne Halt. ⇒ Die Erkennung ist der
   Standardweg, die Benennung die Aufwertung; keine Prompt-Injektion in fremde
   Repos; Regel und Doku in T92.10.

## 7. Definition of Done

`npm run lint && npm run typecheck` und die betroffenen Testdateien rot-dann-grün
(`artifact.test.ts`, `artifacts.test.ts`, `artifacts.integration.test.ts`,
`turns.test.ts`, `markdown.test.ts`, `explorer.routes.test.ts`,
`attachments.routes.test.ts`, Fleet-Test); neue Specs in `e2e/specs/`
(`ergebnisse-im-chat.spec.ts`, `anhang-betrachter.spec.ts`); `npm run gate` lokal
grün (inkl. `check:arch`, `check:commits`, `check:context`, `check:epics`,
`check:i18n`); GitHub-Actions (`verify` + nightly-Vollsuite) auf dem Abschluss-PR
grün — Rot allein wegen der Umgebung wird benannt, nie als Pass gezählt
([`docs/testing-e2e.md`](../docs/testing-e2e.md), [`docs/ci-runbook.md`](../docs/ci-runbook.md)).
ADR-0130 angenommen; Tracker-Issue angelegt und in der Statuszeile geführt
([`docs/issues.md`](../docs/issues.md)); Doku T92.10 geschrieben; Gerätetermin nach
P000 eingetragen; Erreichbarkeit: Karte, Download und Sichern sind im Standardpfad
aktiv — hinter keinem Schalter.
