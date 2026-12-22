# EPIC-P116 — erste gemeinsame Beförderung und Rollback-Probe (22.12.2026)

Gemessen am echten Ablauf, nicht am Entwurf. Nichts davon hat produktive Kanäle oder die Live-Instanz verändert.

## Beförderung (21.12.2026)
- `preview` → `beta` (`v1.0.0-rc.1`, später `v1.0.0-rc.2` auf `a23502aa`) → `stable` (`v1.0.0`, Freigabe im Environment `release-stable`).
- Dasselbe Artefakt `release-a23502aa…` in allen Stufen; der Manifest-Digest bleibt gleich (`channels.json`, `history`).
- Verträglichkeit grün mit Lesezugriff auf alle Gegenstellen (Lauf `release-compat-check`, `unverified: []`).
- Tags: AncientVoid `v1.0.0`, Echoes `v1.0.0` (Timer `echoes-tag-sync`), VoidWarden `v1.0.0-rc.2` (sein `v1.0.0` vom 15.11. ist älter als das Schema).

## Wegwerf-Hub aus dem Release-Paket
- `gh release download v1.0.0`: SHA-256 des Hub-Pakets = Wert im `manifest.json` (`b29423dc…`).
- Entpackt, `npm ci`, eigene Konfiguration (Port 7399, Datenordner unter `/tmp`, keine Adapter, `darkFactory` aus), als transiente Unit gestartet:
  `GET /api/health` → `ok: true`, Datenbank, Event-Store und Speicher grün.
- Befunde: Das Quellpaket enthält keine PWA (kommt aus dem Artefakt, `pwa/`), `GET /` liefert ohne `pwaDir` 404. `deployment.*` ist leer, weil das Paket kein `.git` und kein `version.json` trägt — ein aus dem Paket gestarteter Hub kann seinen Stand nicht über `/api/health` belegen.
- Danach Unit gestoppt, Datenordner gelöscht, Port wieder frei.

## Rollback-Probe (gegen einen lokalen Klon von `release-channels`)
| Fall | Ergebnis |
|---|---|
| `beta` zurück, gleiches DB-Schema | Zeiger auf `v1.0.0-rc.1`, Eintrag mit `rollback: true` und `rolledBackFrom` |
| `stable` zurück, nur ein Stand | abgelehnt: „keinen früheren Stand“ |
| `beta` zurück, DB-Schema verschieden, ohne `--backup` | abgelehnt (PM116-4: die Datenbank migriert nur vorwärts) |
| dasselbe mit `--backup <Angabe>` | Zeiger zurück, `backup` im Eintrag festgehalten |

Die produktiven Kanäle blieben danach `preview main@f63330d81dcc`, `beta v1.0.0-rc.2`, `stable v1.0.0`.

## Offen
- Rückgabe des Hubs auf den vorigen Stand mit echtem Datenbank-Backup ist nicht an einem zweiten stabilen Release gemessen; es gibt erst ein `stable`.
- Der Hub meldet seinen Release-Stand nur aus einem Git-Checkout; für Paket-Installationen fehlt ein `version.json`-Pendant.
