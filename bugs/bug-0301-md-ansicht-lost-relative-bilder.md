---
id: BUG-0301
slug: md-ansicht-lost-relative-bilder
status: done
severity: S2
area: server
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/523"
epic: EPIC-P92
created: 2026-11-30
reporter: agent
---

# BUG-0301 — Relatives Bild in der Markdown-Ansicht eines Anhangs wird 404

## Gesehen

Ein Markdown-Bericht, der aus dem Anhang-Speicher heraus gerendert wird,
zeigt ein darin eingebettetes relatives Bild (`![Chart](chart.png)`) nicht:
die Leseanfrage `GET /api/code/raw?attachment=<sha256>&path=chart.png`
antwortet **404** und die Ansicht fällt auf den Textersatz `[Chart]` zurück.

## Erwartet

T92.9 (Design §3.7): relative Bilder im Markdown werden aus dem **gleichen
Fundort** gezeigt. Für einen Markdown-Anhang heißt das: das relative
Geschwisterkind wird über die Quelle aufgelöst — beide Dateien gehören zur
Herkunft derselben Session (`source.sessionId` + `source.path`, seit T92.7
in der DB). Der Bildaufruf muss die Bytes des Nachbarn liefern (200, Content-Typ `image/png`).

## Repro

Voraussetzung: Hub mit Stand-in-Adapter (opencode-Stand-in, Zweig `ERGEBNIS`),
der `output/chart.png` und `output/bericht.md` (mit `![Chart](chart.png)`)
schreibt und beide in der Antwort nennt (dadurch automatisch gesichert).

1. Session mit Prompt `ERGEBNIS Erstell mir ein Chart` starten; beide
   Ergebnisse erscheinen als Karten, beide „dauerhaft gesichert“.
2. Karte `output/bericht.md` → Öffnen → gerenderte Markdown-Ansicht.
3. Das Bild lädt nicht — im Netzwerk-Tab: `GET /api/code/raw?attachment=<sha256>&path=chart.png&rev=` → 404.

**Ergebnis nach Schritt 3:** 404 statt Bild; die Ansicht zeigt `[Chart]`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Playwright gegen echten Hub) |
| Commit | `5fe4cd41` (main) |
| Node-Version | Node 26 |
| Adapter | opencode-Stand-in (`e2e/support/bin/opencode`) |
| Repro-Weg | PWA (Playwright, Spec `e2e/specs/ergebnisse-im-chat.spec.ts`) |

## Logs

```text
GET /api/code/raw?attachment=<sha256-id>&path=chart.png&rev= → 404 (anhangPfad-Guard)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/attachments/attachments-byte-paritaet.test.ts` → Fall „BUG-0301: …“ | rot ohne Fix (404 statt 200), grün mit Fix |
| E2E | `e2e/specs/ergebnisse-im-chat.spec.ts` → Test 1 | rot ohne Fix (Repro, 2026-11-29), grün mit Fix |

## Eingrenzung

`apps/hub/src/modules/code/code.routes.ts` — `anhangPfad()` lässt am
Anhang-Ziel nur die Id selbst als Pfad durch; die Auflösung eines relativen
Pfadanteils über die Quelle (`source.sessionId` + `source.path`) fehlt. Der
Store (`packages/core/src/modules/attachments/store.ts`) hat die Spalten
(`session_id`, `source_path`) seit T92.7, aber keinen Lookup danach.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` oder offen lassen
