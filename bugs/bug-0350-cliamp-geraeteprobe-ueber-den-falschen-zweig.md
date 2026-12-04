---
id: BUG-0350
slug: cliamp-geraeteprobe-ueber-den-falschen-zweig
status: fixed
severity: S2
area: core
instance: dev
commit: "9af4af43"
forge: "https://github.com/securesight-ai/AncientVoid/issues/776"
epic: EPIC-P104
created: 2026-12-04
reporter: Nutzer (Live-Betrieb, omarchy) + Agent (Repro)
---

# BUG-0350 — Paste sagt „player antwortet nicht“: die Geräteprüfung traf den Setter, nicht die Liste

## Gesehen

Paste einer YouTube-URL im Medien-Hub: `open` lädt, aber der Start wird gegatet —
„kein Audioausgang erreichbar — Befehl nicht gesendet“, obwohl cliamp Geräte hat
und abspielt. Im Live-Betrieb am 04.12. reproduziert (Paste-Historie, `ok:false`).

## Erwartet

Die Geräteprüfung fragt die tatsächliche Geräteliste ab. Nur eine wirklich leere
Liste blendet die play-Familie ab (PM104-3); mit Gerät wird durchgereicht.

## Repro

Voraussetzung: Hub mit aktiver Player-Brücke, cliamp-Daemon läuft (Praxis 04.12.).

1. `cliamp remote call device --wait` → `job failed (internal_error): move-sink-input:
   Operation failed: Invalid argument` (exit 1) — der `device`-Remote-Call ist ein
   Setter; ohne Namen scheitert er auch bei erfolgreich laufender Wiedergabe.
2. `cliamp device list` → liste genuine Geräte (Text, `* ` = aktuell). Die Liste ist das
   richtige Signal — sie hängt nicht am Remote-Setter.
3. Paste über `POST /api/player/paste` → Detail „kein Audioausgang erreichbar“.

**Ergebnis nach Schritt 3:** play-Familie dauerhaft gegatet, obschon cliamp abspielt.
**Häufigkeit:** immer (sobald der Daemon den Setter ohne Namen nicht annimmt).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `be94871e` |
| Node-Version | v26.13.1 |
| Adapter | — (cliamp-Brücke, ADR-0147) |
| Repro-Weg | hubctl/API + PWA |

## Logs

```text
cliamp remote call device --wait → exit 1: move-sink-input: Invalid argument
cliamp device list → * alsa_output.usb-Focusrite_Scarlett_2i2_USB-00.analog-stereo (u.a.)
POST /api/player/paste → ok:false „gelanden, Start aber gegatet: kein Audioausgang erreichbar“
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/player.test.ts` (AC-P104-3) | rot ohne Fix (Prüfung lief über `remote call device`) |
| Integration | `apps/hub/test/player.integration.test.ts`, `player-daemon.integration.test.ts` | grün nach Fix |
| E2E | `e2e/specs/media-hub.spec.ts` (Paste-Durchgriff) | grün nach Fix |

## Eingrenzung

`packages/core/src/modules/player/bridge.ts` — `checkDevice()` (nutzte
`transport.json(["remote","call","device","--wait"])`; der Zweig ist ein Setter, die
Liste kommt nur über `device list`). Fix: `transport.text(["device","list"])`;
leere Liste bleibt sichtbar „kein Audioausgang“ (Fail-loud unverändert).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix im selben PR)
