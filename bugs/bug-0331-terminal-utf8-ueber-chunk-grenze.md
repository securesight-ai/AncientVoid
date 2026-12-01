---
id: BUG-0331
slug: terminal-utf8-ueber-chunk-grenze
status: done
severity: S3
area: hub
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/652"
epic: ""
created: 2026-12-01
reporter: Nutzer (mündlich, 01.12.2026)
---

# BUG-0331 — Terminal-Stream: Mehrbyteige Zeichen über eine Chunk-Grenze werden zu 

## Gesehen

Im Terminal-Tab erscheinen vereinzelt Umlaute, Pfeile und Emoji als
Ersetzungszeichen (�), mitten in sonst korrekter Ausgabe — „teilweise
Nachrichten falsch dargestellt".

## Erwartet

Ein UTF-8-Zeichen, dessen Bytes in zwei PTY-Lesungen fallen, kommt als
ein Zeichen an — im Stream-Frame wie im Backlog nach dem Wiederanhängen.

## Repro

Voraussetzung: Hub mit Terminal-Allowlist. Route-Integration gegen ein
lokales Ziel, dessen Shell ein Zeichen absichtlich in zwei Schreibungen
ausgibt:

1. Ziel `{ id: "split", local: true, shell: "<skript>" }` mit
   `printf '\xc3'; sleep 0.3; printf '\xa4\n'` („ä" geteilt).
2. Ticket holen, `GET /api/terminals/split/stream?…` öffnen, `o`-Frames
   sammeln.

**Ergebnis:** Ohne Fix zwei Frames mit je `"\uFFFD"` (zwei �) statt
`"\u00e4"` („ä"). `Buffer.toString("utf8")` je `data`-Chunk ersetzt das
angefangene Zeichen. xterm.js ist unschuldig: per `Uint8Array` geteilte
Bytes setzt es korrekt zusammen (Sonde vom 01.12.2026), nur der Hub
schickt bereits zerstörte Strings.

**Häufigkeit:** manchmal — sobald ein PTY-Read (bis 4096 Byte) mitten in
einem mehrbyteigen Zeichen endet; bei deutscher Ausgabe (Umlaute, 2 Byte)
regelmäßig, bei Emoji/Pfeilen (3–4 Byte) häufiger.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `69baf37c` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab, ADR-0087) |
| Repro-Weg | Hub-Route (`apps/hub/test/modules/terminal/terminal.test.ts`) |

## Logs

Keine — die Frames selbst sind der Befund (`{"t":"o","d":"\uFFFD"}`).

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/terminal/terminal.test.ts` „UTF-8 über Chunk-Grenzen bleibt heil" | nicht vorhanden |

## Eingrenzung

`apps/hub/src/modules/terminal/terminal.routes.ts:195-199` — `onOutput`
dekodiert jeden `Buffer` einzeln (`buf.toString("utf8")`) statt mit einem
`StringDecoder` je Stream, der einen angefangenen Codepunkt bis zum nächsten
Chunk zurückhält. Gleiche Familie: der Backlog wird beim Wiederanhängen in
16 000-Zeichen-Stücken gesendet (`REPLAY_CHUNK`, `:228-230`) und am Ende
gekürzt (`:197`, `.slice(-TERMINAL_BACKLOG_CHARS)`) — beides kann ein
Surrogatpaar (4-Byte-Zeichen) teilen.

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix: StringDecoder je Stream)
