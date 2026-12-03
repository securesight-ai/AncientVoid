# Datei-Links: was ein Agent bearbeitet oder erzeugt, kommt mit anklickbarem Link

**Art:** how-to

Stand: 2026-11-29 · Einführung: Nutzerwunsch 2026-11-23 · generalisiert: EPIC-P92 ·
Oberfläche: [`funktionsinventar.md`](funktionsinventar.md) S82, S86, S87

Wer als Agent mit Dateien arbeitet (erzeugte Berichte, Selbsttest-Screenshots,
Diagnosebilder, Kritik an einer Oberfläche), liefert sie **nicht** als Pfad ab. Kai
liest auf dem Handy und kann dort kein Dateiverzeichnis durchsuchen. Also: Datei in
die Session geben, Link oder Karte dazuschreiben — ein Tipp, und sie ist im Viewer.

## Der vorgesehene Weg: Ergebnis in den Arbeitsordner (EPIC-P92)

Ein Agent braucht **kein Token und kein Sonderwissen**: Er schreibt die Datei in den
Arbeitsordner seiner Session (neu im Zug, kein Programmtext), und unter der Antwort
erscheint automatisch eine **Karte** je Ergebnis — auch ohne Zutun. Ein Tipp öffnet
den Betrachter (dieselben Formate wie im Arbeitsordner: Markdown samt relativen
Bildern, Tabellen aus XLSX/ODS, PDF, Bild, Audio, Video, Archiv, Quelltext), ein
Knopf lädt unter dem Originalnamen herunter.

Was der Agent **ausdrücklich nennt** (Markdown-Link auf ein relatives Ziel oder Pfad
in Backticks in der Antwort), wird zusätzlich als Snapshot gesichert — es überlebt
Session-Ende und Worktree-Räumen ([ADR-0130](adr/0130-ergebnisse-im-chat.md)). Was
nur *geändert* wurde, ist Diff, kein Ergebnis; Programmtext bekommt keine Karte.

## Bild oder Datei hochladen — ein Request (Menschen-Pfad)

```bash
curl -sS -X POST "http://127.0.0.1:7373/api/attachments" \
  -H "authorization: Bearer $AV_TOKEN" \
  -H "content-type: image/png" \
  -H "x-filename: selbsttest-vollbild.png" \
  --data-binary "@data/tmp-debug/selbsttest-vollbild.png"
```

Antwort: `{"id":"<64 Hex>", "kind":"image", "bytes":…,"extraction":…}`. Die Datei liegt
danach im Hub-Datadir (`data/attachments/<sha256>`), der Hub liest sie (OCR) wie jeden
Anhang. Der Token ist ein Geräte-Token (siehe Skill `ancientvoid-live-hub`); für einen
einmaligen Wurf ein Zweck-Token ausstellen und danach widerrufen. Ein Agent-Konto kommt
hier nicht durch (Policy `attachments.upload` = deny, EPIC-P92-Befund) — deshalb oben
der Arbeitsordner-Weg.

## Der Link, der im Chat anklickbar ist

- **Session-intern** (bevorzugt, weil Zurück in die Session führt):
  `https://<hub>/#/sessions/<sessionId>/anhang/<id>`
- **Geräteunabhängig** (funktioniert auch ohne offene Session):
  `https://<hub>/#/anhang/<id>`
- **Relative Ziele der eigenen Session** (EPIC-P92 T92.5): `[Bericht](output/bericht.pdf)`
  oder `#/sessions/<id>/datei/<pfad>` im Chat sind klickbar; relative Bilder in einem
  Markdown-Anhang lösen über die Quelle auf (BUG-0301).
- **Genannte Pfade** (seit 2026-12-03): `output/bericht.pdf` nackt oder in Backticks in
  der Antwort ist ebenfalls klickbar und öffnet den Datei-Tab — relativ zum
  Arbeitsordner, mindestens ein Verzeichnis, mit Endung (`src/app.ts`, `src/app.ts:12`).
  Absolute, `~/`- und `../`-Pfade sowie nackte Dateinamen ohne Verzeichnis bleiben Text.

Als **nackte URL in einer eigenen Zeile** senden — nur dann verlinkt der Chat-Renderer
(keine Backticks, kein Auslassungspunkt, vollständiges `https://`). Am Hub läuft die
Tailnet-URL, nicht `127.0.0.1`; das Handy kommt an Loopback nicht vorbei.

Der Token steht **niemals** in der URL: das Gerät holt die Bytes mit seinem eigenen
Token (`GET /api/attachments/<id>/content`). Ein weitergeleiteter Link ist deshalb nur
für Geräte mit Zugang lesbar — das ist Absicht.

## Was die Oberfläche damit tut

- **Einfügen** (Strg+V am PC, Langtippen → Einsetzen am Handy) und **Ablegen** im
  Eingabefeld hängen das Bild an die Nachricht; der Hub liest es, der Chip zeigt den
  Lesezustand. Reiner Text im Clipboard bleibt Text.
- In der Chat-Zeile erscheint ein **Vorschaubild** mit ⤢-Ecke und Dateiname. Ein Tipp
  öffnet das **Vollbild**: Name, Größe, „herunterladen“, Schließen durch ✕, Tipp neben
  das Bild oder Esc. Der Link aus einer Agent-Nachricht öffnet dieselbe Ansicht.
- Dokumente sind Chips und öffnen den **gemeinsamen Betrachter** (EPIC-P92 T92.6) —
  er zeigt dieselben Formate wie die Arbeitsordner-Dateien und hat Download; der
  Anhang-Betrachter mit nur-Auslesetext ist entfallen.
- **Karten** unter der Antwort (EPIC-P92 T92.4): Name, Größe, Herkunft; Tipp öffnet
  den Betrachter, Knöpfe laden herunter oder sichern den Snapshot.

## Was ein Klick tut (EPIC-P85)

Eine zentrale Link-Klick-Policy (`apps/pwa/src/shared/link-policy.ts`, aktiv im
Standardpfad) entscheidet identisch für Chat-Zeilen, Bildvorschau-Links und
künftige Renderer:

- **Eigener Hub-Ursprung** (Hash-Route) → bleibt in-app, kein zweites Fenster.
- **Externer Link im Browser-Tab** → neuer Tab (`target="_blank"`, unverändert).
- **Externer Link in der installierten App** → `window.open`; scheitert der
  Nachweis, landet die URL sichtbar in der Ablage (Kopieren) — nie still.
  Geräteläufe und ggf. Plattformwege (intent-URI o. ä.) → [P000 T000.48](../epics/EPIC-000-testsuite-fuer-menschen.md).
- **`mailto:` und Unbekanntes** → unverändert.

Langergedrückte Links zeigen weiter den Tooltip und lösen nicht aus — die Policy
arbeitet in der Bubble-Phase nach der Tooltip-Fangphase.

## Bildvorschau je Adapter-Familie (EPIC-P85)

Registry in `apps/pwa/src/features/session/visualizers/` — neue Familie = Eintrag
plus Fixture, kein Renderer-Sonderfall. Resolver teilt `toolName()`/`inputOf()`
mit den Zügen (`turns.ts`).

| Familie | Signal | Vorschau |
|---|---|---|
| pi | `name:"read"`, `input.path` | ja (`read-family`) |
| claude / cursor | `name:"Read"`, `input.file_path` | ja (case-insensitiv) |
| codex | `name:"view_image"` | ja |
| opencode / copilot / cursor-clip | Schlüssel `tool` statt `name` | ja (gemeinsamer Resolver) |
| acp | `kind:"read"` | ja (`kindSignal`) |
| aider / hermes / jsonrpc | keine feingranularen tool_use-Ereignisse | Grenze — kein stiller Sonderfall |
