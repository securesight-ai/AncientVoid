# Aufnahmen von cliamp 3.1.0 (Protokoll 3)

**Art:** referenz — unverändert, nur lesende Aufrufe gegen den headlessen Daemon
(`cliamp --daemon`, v3.1.0-1) am 21.12.2026. BUG-0437 (Issue #1594): die Spieler-Brücke
übersetzt diese Gestalt in die Namen von 2.4.1; die Tests prüfen gegen das echte Protokoll,
nicht gegen ein Bild davon. Herkunft der Karten: `docs/upgrading-ipc-v3.md` in
`bjarneo/cliamp` (Tag v3.1.0).

| Datei | Aufruf |
|---|---|
| `capabilities.json` | `cliamp remote capabilities` — 68 Methoden mit Parametern, fünf Themen |
| `state-stopped.json` | `cliamp remote state` — gestoppt, 15 Sender in der Warteschlange, kein Titel |
| `queue-list.json` | `cliamp remote call queue.list` — eine Seite (`items`, `total`, `index`, `revision`) |
| `events.ndjson` | `cliamp remote events state player queue settings job` — die vier zurückgehaltenen Ereignisse beim Abo; `data` ist jeweils der ganze Zustand |
| `error-invalid-params.json` | stderr von `cliamp remote call player.volume` ohne Parameter, Exit 1 |
| `error-unknown-method.json` | stderr von `cliamp remote call toggle` (ein Name aus Version 2), Exit 1 |

Nichts Persönliches darin: Sender-URLs von `radio.cliamp.stream`, der Standard-Themename.
Ein spielender Zustand ist nicht aufzeichnet — er hätte Wiedergabe auf dem Rechner des
Nutzers gebraucht; die Tests bilden ihn aus `state-stopped.json`, nach den Feldern aus
`ipc/types.go` (`PlayerState`, `Track`).
