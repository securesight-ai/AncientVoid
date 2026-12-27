---
id: BUG-0487
slug: hub-start-haengt-in-wiederherstellung
status: open
severity: S2
area: hub
instance: live
commit: "c7da8e8af"
created: 2026-12-27
reporter: "Rollout-Protokoll und Journal vom 27.12.2026"
---

# BUG-0487 — Hub-Start bleibt minutenlang in der Wiederherstellung hängen

## Gesehen

Zwei Starts in Folge (27.12., 14:05:16 und 14:06:49) meldeten `adapters loaded` und danach nichts
mehr. Weder `recovery finished` noch `Server listening` erschienen; der Hub war etwa vier Minuten
nicht erreichbar, ohne Fehlerzeile. Der dritte Start (14:09:21) lauschte nach vier Sekunden.
Das Rollout-Skript wartet 90 s und meldete deshalb auch den Rückfall als „nicht gesund“.

## Erwartet

Der Hub lauscht nach Sekunden. Hängt die Wiederherstellung einer Session, steht im Journal, welche,
und der Start der übrigen läuft weiter.

## Repro

Noch keiner. Bekannt aus dem Journal:

- Vor beiden hängenden Starts war der Hub mit `SIGKILL` beendet worden (`stop-sigterm` nach 2 s).
- Worker früherer Läufe (`opencode`, `opencode-pty`, `cliamp`) lagen noch in der Control-Group.
- Kurz vorher waren Fleet-Peers und Modell-Adressen auf NetBird umgestellt worden; der dritte,
  schnelle Start lief mit derselben Konfiguration.

## Vermutung (ungeprüft)

Ein Aufruf in der Wiederherstellung wartet ohne Zeitgrenze auf einen Worker oder eine Gegenstelle.

## Testlücke

Kein Test startet den Hub mit einer Session, deren Wiederherstellung nie antwortet.
