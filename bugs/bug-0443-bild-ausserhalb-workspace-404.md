---
id: BUG-0443
slug: bild-ausserhalb-workspace-404
status: done
severity: S2
area: pwa, server
instance: dev
commit: f671cb9b2
forge: "https://github.com/securesight-ai/AncientVoid/issues/1706"
epic: ""
created: 2026-12-23
reporter: Kai (Nutzer)
---

# BUG-0443 — Ein Bild im Chat bleibt Text, weil der Markdown-Renderer kein Bild kennt

## Gesehen

Verlinkt ein Agent ein Bild (`![Stand](renders/stand.png)`), zeigt die PWA im Chat keinen Bild
sondern den Text `!` plus einen Dateilink; liegt die Datei außerhalb des Arbeitsordners der
Session, endet der Klick auf „file not found, not a regular file, or outside the workspace".

## Erwartet

Ein Bild der eigenen Session wird im Chat als Bild gezeigt (nachgeladen, wenn es sichtbar wird);
ein Bild, das die Session nicht hergibt, bleibt erkennbarer Text/Link — nie ein roher 404-Text.

## Repro

Voraussetzung: Hub läuft, eine Session mit Arbeitsordner, Adapter liefert Markdown.

1. Antwort eines Agenten mit `![Stand](renders/stand.png)` (Datei liegt im Arbeitsordner).
2. PWA öffnen, Antwort ansehen.

**Ergebnis nach Schritt 2:** kein `<img>`; gerendert wird `!` + klickbarer Dateilink.

3. Dieselbe Antwort mit `![Stand](/home/kaib/anderes-repo/render.png)` (außerhalb des
   Arbeitsordners), Dateilink öffnen.

**Ergebnis nach Schritt 3:** `404 {"error":"file not found, not a regular file, or outside the workspace"}`.

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `f671cb9b2` |
| Node-Version | 22.x |
| Adapter | pi / beliebig (Markdown ist adapterunabhängig) |
| Repro-Weg | PWA |

## Logs / Befund (gemessen, nicht vermutet)

- `apps/pwa/src/shared/ui/markdown.ts`: der Inline-Typ kannte bis dahin `text|code|strong|em|del|link|file`
  — **kein Bild-Knoten**. `![Stand](x.png)` traf die Link-Alternative ab `[`, das `!` blieb Text.
  Damit ist die bisherige Notbehelfs-Rezeptur („Bild in den Workspace kopieren, relatives
  Markdown") gar nie als Bild gelandet, sondern als Link.
- `apps/pwa/src/features/session/presentation/…` baute den `FileLinkContext` ohne Bild-Lieferanten;
  Bytes für Bilder holt die PWA sonst nur über die Ergebnis-Karte (`use-artifact-card.ts`).
- Der 404-Text stammt aus `apps/hub/src/features/code/presentation/code.routes.ts:122`
  (`resolveFile` ablehnt alles außerhalb des Wurzelordners) — die Grenze selbst ist korrekt
  (ADR-0130, K2) und bleibt.
- `apps/gateway-mcp/src/server.ts:13-18`: genau **drei** Tools sind erlaubt (K4/T4.7,Token-Budget,
  ein viertes Tool brucht den Build ohne ADR) — ein eigenes MCP-Tool „Bild zeigen" ist damit
  gegen die Architektur-regel.

## Entscheidung: Bild als Session-Artefakt, kein MCP-Tool

| | Session-Artefakt / Anhang-Speicher | eigenes MCP-Tool in `apps/gateway-mcp` |
|---|---|---|
| Architektur | bestehender Pfad (ADR-0130, EPIC-P92) | bricht die 3-Tool-Regel (K4/T4.7), braucht ADR + Token-Budget |
| Reichweite | jede Session, jeder Adapter | nur Agenten mit MCP-Gateway |
| Sicherheit | `resolveFile` + Secret-Filter + Größenlimit + Auth, eine Wahrheit | zweite Ingestion mit eigener Sicherheitslogik |
| Recovery (K7) | Ereignisstrom trägt ihn | eigener Pfad, eigener Zustand |

Gewählt: **Session-Artefakt**. Der Hub bleibt die einzige Stelle, die Datei-Bytes freigibt.

## Änderungen

1. `apps/pwa/src/shared/ui/markdown.ts` — Inline-Knoten `image` (`![Alt](pfad)`), plus
   `sessionAttachmentTarget()` für `#/sessions/<id>/anhang/<attachmentId>`.
2. `apps/pwa/src/shared/ui/Markdown.tsx` — Bild wird nachgeladen, wenn es sichtbar wird (K2),
   Objekt-URL, `revokeObjectURL` beim Ablösen; nicht Auflösbares bleibt Text; ein fehlgeschlagener
   Abruf wird zum Dateilink statt zum 404-Text.
3. `ChatTurns.tsx` / `SessionChatList.tsx` — `imageSrc` (Datei der Session) und `anhangSrc` (Anhang)
   an den Markdown-Kontext; dieselbe Grenze wie bisher, kein neuer Zugang.
4. `apps/hub/…/session-artifacts.ts` + Config `artifactImportRoots` — ein Ergebnis darf zusätzlich
   zum Arbeitsordner aus **freigegebenen** Ordnern gesichert werden (`POST /api/sessions/:id/artifacts`
   mit absolutem Pfad). Default leer = nur Arbeitsordner. Freigabe ist Handarbeit in `hub.config.json`.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (Parser + Renderer) | `npx vitest run apps/pwa/test/shared/markdown.test.ts` | 4 von 4 neuen Fällen **rot** (belegt per `git stash`) |
| Integration (Hub-Route) | `npx vitest run apps/hub/test/features/attachments/artifacts-save.integration.test.ts` | 1 von 1 neuen Fall **rot** (belegt per `git stash`) |
| Typecheck / Lint / CSS | `npm run typecheck`, `npx eslint`, `css-tokens.test.ts` | grün |

## Eingrenzung

`apps/pwa/src/shared/ui/markdown.ts`, `apps/pwa/src/shared/ui/Markdown.tsx`,
`apps/hub/src/features/sessions/application/session-artifacts.ts`,
`apps/hub/src/composition/config-base.ts` (`artifactImportRoots`).

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix in diesem Zweig

## Abschluss

Fix gemergt mit #1705, Issue #1706 geschlossen.
