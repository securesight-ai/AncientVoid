---
id: BUG-0493
slug: freigabe-bruecke-ueberlebt-claude
status: done
severity: S3
area: server
instance: dev
commit: "d1330b956"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1905"
epic: ""
created: 2026-12-28
reporter: "Nutzer, 28.12.2026 (viele übrig gebliebene Testprozesse)"
---

# BUG-0493 — Die Freigabe-Brücke läuft weiter, nachdem claude weg ist

## Gesehen

Prozesse `gateway-mcp/src/permission-main.ts` bleiben mit Elternprozess `systemd --user` stehen, nachdem der
Hub und claude beendet sind. Ihr Arbeitsordner ist schon gelöscht.

## Erwartet

Die Brücke endet, sobald claude ihre Eingabe schließt.

## Repro

1. Brücke mit der Adresse eines Hubs starten, der nicht antwortet.
2. Über stdio eine Freigabe anfragen.
3. Die Eingabe schließen, so wie beim Ende von claude.

**Ergebnis nach Schritt 3:** Der Prozess läuft weiter und fragt alle 2 s erneut, bis zu eine Stunde lang.

**Häufigkeit:** immer. Ein voller E2E-Lauf hinterließ 31 solche Prozesse.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Test-Hubs (E2E) |
| Commit | d1330b956 |
| Node-Version | 26 |
| Adapter | claude (E2E-Attrappe) |
| Repro-Weg | PWA (E2E-Suite) und Unit-Test |

## Logs

```text
Testrest beendet: node …/apps/gateway-mcp/src/permission-main.ts   (31-mal in einem E2E-Lauf)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/gateway-mcp/test/permission-ende.test.ts` | rot |

## Eingrenzung

`apps/gateway-mcp/src/permission-main.ts`: Das Ende der Eingabe wurde nicht beachtet; `askHub`
(`permission.ts`) wiederholt bei unerreichbarem Hub bis zur Frist von einer Stunde.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
