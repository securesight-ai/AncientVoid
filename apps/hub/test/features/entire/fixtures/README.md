# Fixtures zur Entire-CLI

**Art:** referenz

| Datei | Herkunft |
|---|---|
| `list-empty.json` | echte Ausgabe `trail list --json` (CLI 0.13.5, 29.11.2026); das Repo hatte keinen Trail |
| `explain.json` | echte Ausgabe `checkpoint explain --json`, IDs, Branch und Zahlen ersetzt |
| `err-*.txt` | echte Fehlermeldungen, Konto und IDs ersetzt |
| `show.json`, `timeline.json` | **nicht echt**: aus dem Quelltext `entireio/cli` v0.13.5 abgeleitet (`api/project_trails.go`, `trail_json.go`, `trail_read_cmd.go`) |

Sobald es einen Trail gibt: `show` und `timeline` durch echte Ausgaben
ersetzen.
