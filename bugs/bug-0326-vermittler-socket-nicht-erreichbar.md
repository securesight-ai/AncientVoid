---
id: BUG-0326
slug: vermittler-socket-nicht-erreichbar
status: done
severity: S2
area: server
instance: dev
commit: "451fd8f1"
forge: "https://github.com/securesight-ai/AncientVoid/issues/713"
epic: EPIC-P97
created: 2026-12-01
reporter: agent
---

# BUG-0326 — Zugangs-Vermittler läuft, aber das zugelassene Konto erreicht ihn nicht

## Gesehen

Nach der Einrichtung unter echtem systemd ist der Dienst aktiv, doch
`av-zugang list` endet für das zugelassene Konto mit `EACCES` am Steuer-Socket.
`verify.sh` meldet dafür `FAIL`.

## Erwartet

Das beim Installieren genannte Konto erreicht den Vermittler; alle anderen nicht.

## Repro

1. `install.sh --user <konto>` auf einem Rechner mit systemd.
2. Als dieses Konto: `av-zugang list`.

**Ergebnis:** `connect EACCES /run/ancientvoid-broker/control.sock`;
`getfacl /run/ancientvoid-broker` zeigt `user:<konto>:--x #effective:---`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Rechner mit systemd |
| Commit | `451fd8f1` |
| Repro-Weg | Kommandozeile; ohne root mit `systemd-run --user` nachstellbar |

## Ursache

`ancientvoid-broker.service` setzte `RuntimeDirectoryMode=0700`. systemd legt
diesen Modus vor jedem Befehl der Unit erneut an, also auch zwischen
`ExecStartPre` (`setfacl`) und `ExecStart`. Auf einem Verzeichnis mit
Zugriffsliste sind die Gruppenbits deren Maske: `0700` setzte sie auf `---`.

## Fix

`RuntimeDirectoryMode=0710`: Die Maske bleibt `--x`. Andere Konten haben weiter
keinen Eintrag.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/broker/test/unit-file.test.ts` | rot |
| Container | `npm run test:broker-container` (stellt das erneute Anlegen des Modus nach) | rot |
| Echtes systemd, ohne root | Wegwerf-Unit mit `systemd-run --user`, `getfacl` im `ExecStart` | `0700`: wirkungslos, `0710`: `--x` |

Der Container-Test lief ohne systemd und setzte den Modus nur einmal; deshalb
blieb der Fehler unentdeckt (EPIC-000 T000.46).

## Abschluss

Live belegt am 28.12.2026: `ancientvoid-broker.service` läuft unter systemd mit `RuntimeDirectoryMode=0710`, `av-zugang list` des zugelassenen Kontos antwortet. Fix: #635. Die übrige Geräte-Abnahme des Vermittlers bleibt bei EPIC-000 T000.46.
