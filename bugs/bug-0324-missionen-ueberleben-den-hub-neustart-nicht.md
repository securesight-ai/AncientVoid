---
id: BUG-0324
slug: missionen-ueberleben-den-hub-neustart-nicht
status: done
severity: S2
area: core
instance: dev
commit: "14bbc889"
forge: "https://github.com/securesight-ai/AncientVoid/issues/636"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0324 — ein ARTEX-Auftrag überlebt den Hub-Neustart, der Hub schreibt ihn trotzdem ab

## Gesehen

Ein `mission`-Lauf, der zur Zeit eines Hub-Neustarts läuft, endet im Journal
mit `failed` — „Hub neu gestartet — der Lauf endete nicht (K7-Aufarbeitung)".
Bei ARTEX stimmt das nicht: der Auftrag steht in ARTEXs Datenbank und wird
dort zu Ende geführt. Der Hub konnte ihn beim besten Willen nicht mehr
finden, weil das Journal die Backend-Kennung nie kannte — `sourceRef` blieb
bei ARTEX-Läufen leer.

Gemessen: Job `3ae8c970` (scanme.nmap.org, mission) lief von 11:32:41Z bis zu
einem Hub-Neustart um 11:38:45Z (nicht durch den Hub selbst veranlasst) und
wurde abgeschrieben, obwohl ARTEX den Auftrag noch hatte.

Zweiter Datenpunkt, dieselbe Wurzel andersherum: Job `3a8a28df` (11:56:26Z →
12:25:56Z) — die Hub-Leine (30 min) lief ab, während ARTEXs Settle-Runde noch
arbeitete; der Hub brach ab (K9), ARTEX hätte geliefert. Für diesen Fall *darf*
die Leine zuschlagen (sie ist die Leine) — aber der Auftrag wäre über die
Kennung noch holbar gewesen.

## Erwartet

Regel 4 (K7): jede neue State-Quelle braucht einen Recovery-Pfad. Wenn das
Backend den Auftrag kennt und ihn zu Ende liefert, soll der Hub ihn nach einem
Neustart wieder ansetzen und das Ergebnis ins Journal schreiben — solange die
Leine noch läuft. Backends ohne diese Möglichkeit (das Deck) bleiben wie bisher
redlich abgeschrieben; das Abschreiben soll bleiben, wo es der einzige Weg ist.

## Repro

Voraussetzung: laufende ARTEX-Instanz, Backend in der Hub-Config wie in
`docs/pentest-seite.md`.

1. `hubctl scan <ziel> --profile mission` starten (Auftrag läuft bei ARTEX).
2. Hub neu starten: `systemctl --user restart ancientvoid-hub.service`.
3. `GET /api/pentest/jobs/<id>` → `state: failed`, `error: „… endete nicht
   (K7-Aufarbeitung)"`, `sourceRef: null` — der ARTEX-Auftrag läuft derweil
   weiter und liefert.

**Häufigkeit:** jeder Neustart (auch der Watchdog) mitten in einer Mission.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Hub 7373, ARTEX 8087 Docker Compose) |
| Commit | `ec004c9b` (AncientVoid), ARTEX `5bd3dd2` (0.7.1) |
| Node-Version | 22.x |
| Adapter | artex |
| Repro-Weg | hubctl gegen den laufenden Hub |

## Logs

```text
2026-12-01 11:38:45Z job 3ae8c970 → failed "Hub neu gestartet — der Lauf
endete nicht (K7-Aufarbeitung)", sourceRef null — ARTEX führte den Auftrag weiter
2026-12-01 12:25:56Z job 3a8a28df → failed "Auftrag 8 endete nicht innerhalb
der Zeitgrenze des Hubs (K9)." — ARTEXs Settle-Runde lief noch
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/scan/multi-backend.test.ts` (Wiederansetzen, ohne Quelle, Leine abgelaufen) | rot (neue Fälle) |
| Unit | `packages/core/test/modules/scan/artex-backend.test.ts` (`onSourceRef`, `resume`) | rot (neue Fälle) |

**Live-Re-Verify (01.12.2026, gemergt in `d5cdb44b`):** echte Mission über die
laufende Instanz (Job `c2c84a60`, ARTEX-Auftrag 9, Quellenangabe im Journal).
Hub mitten im Lauf neu gestartet — der Job wurde wieder angesetzt und las zu
Ende: done, finishedAt 14:11:03Z, Zusammenfassung da.

## Eingrenzung

`packages/core/src/modules/scan/service.ts` (`load`, `execute`): die
Backend-Kennung muss ins Journal, *sobald sie existiert* — der Adapter meldet
sie über `onSourceRef` direkt nach dem Anlegen. Beim Neuaufbau wird ein Lauf mit
Quelle und verbleibender Leine über `resume` wieder angesetzt statt
abgeschrieben. Der Contract-Zweig ist optional; das Deck (der synchrone Weg) bleibt
beim Abschreiben. ADR-0118, Nachtrag vom 2026-12-01.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
