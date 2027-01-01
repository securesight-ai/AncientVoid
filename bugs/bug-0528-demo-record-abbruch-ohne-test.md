---
id: BUG-0528
slug: demo-record-abbruch-ohne-test
status: done
severity: S4
area: scripts
instance: dev
commit: "dff45e0f5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2133"
epic: "EPIC-P109"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode), Retro EPIC-P109"
---

# BUG-0528 — Der Abbruch von `demo-record` bei einem Fund hat keinen Test (AC-P109-2)

## Gesehen

AC-P109-2 verlangt: „`demo-record` bricht ohne Schreiben der Fixture ab — Beweis: Test mit
präpariertem Seed.“ Einen solchen Test gibt es nicht. Belegt ist die Erkennung
(`findLeaks`, Unit-Test „meldet verbliebene Lecks statt sie durchzulassen“). Der Abbruch vor dem
Schreiben steht im Code (`scripts/demo-record.ts:79–87`) und ist von keinem Lauf geprüft.

## Erwartet

Ein Test mit präparierter Aufnahme zeigt beides: Bei einem Fund wird nichts geschrieben und der
Skriptweg endet mit Exit 1; ohne Fund entsteht die Datei mit dem gelieferten Text.

## Repro

```text
npx vitest run apps/pwa/test/features/demo/demo.test.ts      # grün — hier lebt die Erkennung
git ls-files 'scripts/demo-record*'                           # nur scripts/demo-record.ts, kein Test
git grep -n "demo-record" -- '*.test.*'                       # nur zwei Fixture-Pfade in demo.test.ts
```

**Häufigkeit:** immer. Kein bekannter Produktfehler: Die Erkennung ist getestet, der Aufruf im
Skript sind neun Zeilen ohne Verzweigung. Offen ist nur der im AC genannte Beweis.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `dff45e0f5` |
| Node-Version | 26.15.1 |
| Adapter | — |
| Repro-Weg | Testsuche |

## Logs

n/a — kein Lauf protokolliert die Lücke; sie zeigt sich daran, dass kein Test den Skriptweg nennt.

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Unit | `apps/pwa/test/features/demo/demo.test.ts` „Aufnahme: Normalisierung und Leck-Prüfung (AC-P109-2)“ | grün; prüft `findLeaks` |
| Skript | `scripts/demo-record.ts` | kein Test |

## Eingrenzung

`scripts/demo-record.ts:79–87`. Vorschlag: Die Entscheidung (Funde → Abbruch, sonst Text) als
kleine Funktion mit eingespritztem Schreiben, vom Skript aufgerufen; der Test arbeitet mit einer
vorbereiteten Aufnahme, ohne Build und Browser.

## Behebung

Die Entscheidung steht jetzt als `fixtureDecision` in der reinen Domain (`recording.ts`): Funde → kein Text,
sonst der Fixture-Text. `scripts/demo-record.ts` ruft sie auf und schreibt nur im zweiten Fall. Der Test
arbeitet mit einer präparierten Aufnahme, ohne Build und Browser: mit Fund kein Text (rot vor der Änderung
mit `fixtureDecision is not a function`), ohne Fund der Text der Aufnahme.

Nebenbefund, nicht behoben: Der Detektor meldet jeden `/home/`-Pfad — auch `/demo/home/…`, das die
Normalisierung selbst erzeugt. Trägt eine echte Antwort einen Home-Pfad, bricht die Aufnahme ab.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Test und Entscheidung in der Domain)
