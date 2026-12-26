---
id: BUG-0478
slug: kopieren-am-handy
status: done
severity: S2
area: pwa
instance: dev
commit: "e26fd2b46a"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1788"
epic: ""
created: 2026-12-26
reporter: "Nutzerrückmeldung vom 26.12.2026 („Ich kann nichts in der App kopieren“); Messung am ausgelieferten Bündel und am E2E-Hub"
---

# BUG-0478 — Am Handy trifft ein Tipp neben „Kopieren“ ins Leere, und ohne Clipboard-API kopiert nichts

## Gesehen

Am Handy lässt sich nichts kopieren. Zwei messbare Ursachen am selben Weg:

1. „Kopieren“ unter einer Nachricht ist ein 51×17 px großes Wort. Ein Tipp 9 px darunter
   oder 8 px daneben trifft nichts.
2. Jedes Kopieren der App endet in `navigator.clipboard.writeText`. Fehlt die API oder
   lehnt sie ab, zeigt die Taste „nicht erlaubt“, das Markieren zeigt nichts, die Ablage
   sagt „Zwischenablage nicht erlaubt“. Einen zweiten Weg gibt es nicht.

## Erwartet

Ein Tipp neben dem Wort trifft die Taste. Lehnt die Clipboard-API ab oder fehlt sie,
kopiert die App auf dem alten Weg — im selben Tipp.

## Repro

Am Gerät nicht gesehen (das Handy ist von der Entwicklung nicht erreichbar). Was am
ausgelieferten Stand `b8767b958` gemessen ist — Playwright-Chromium mit Handy-Täuschung
(360×800, Touch) gegen den laufenden Hub, lesendes Token:

1. Session öffnen, „Kopieren“ unter einer Antwort antippen.
2. Text auswählen und loslassen.

**Ergebnis:** Unter Chromium geht beides: „Kopiert“, Text in der Zwischenablage, Flash
beim Markieren; die Auswahl bleibt über 8 s stehen. Der Code blockiert also nicht in
jeder Umgebung — die Emulation zeigt aber das Clipboard-Verhalten des Desktops, nicht das
eines Handys.

Messung der Fläche am E2E-Hub (Handy-Projekt), `elementFromPoint`:

| Punkt | Vorher | Nachher |
|---|---|---|
| Mitte des Wortes | trifft | trifft |
| 9 px darunter | daneben | trifft |
| 12 px darunter | daneben | trifft |
| 15 px darunter | daneben | daneben (Fläche endet bei 13 px) |
| 8 px links | daneben | trifft |
| 5 px darüber | daneben | trifft |

Der fehlende Rückfall ist am E2E-Hub reproduziert: Lässt ein Initialskript `writeText`
mit `NotAllowedError` ab lehnen, bleibt die Taste bei „Kopieren“.

**Häufigkeit:** Fläche: immer. Rückfall: immer, sobald die API ablehnt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner |
| Commit | `b8767b958` |
| Node-Version | 26 |
| Adapter | egal (Chat jeder Session) |
| Repro-Weg | PWA (E2E-Hub, Handy-Projekt) |

## Logs

Keine Hub-Seite beteiligt — der Fehler bleibt im Browser. Aus der PWA, E2E-Hub, vor dem
Fix:

```text
Taste: „Kopieren“ → Tipp → 150 ms → „nicht erlaubt“    (writeText lehnt zweimal ab)
Ablage: „Zwischenablage nicht erlaubt — Text hier ablesen“
Markieren: kein Flash, keine Meldung
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/app/clipboard-copy.test.ts` | nicht vorhanden; `copyTextIntoSystem` gab es nicht |
| E2E | `e2e/specs/selection-copy.spec.ts` | die zwei neuen Tests rot (Tipp daneben; abgelehnte API) |

## Eingrenzung

`apps/pwa/src/app/clipboard-copy.ts` (`copyIntoShelf`: ein Aufruf von `writeText`, sonst
`false`), `apps/pwa/src/features/clipboard/application/use-clipboard-shelf.ts` (`copyBack`:
eigener Aufruf von `writeText`), `apps/pwa/src/app/styles/08-session-events.css`
(`.event .copy-btn`: Schriftgröße, keine Fläche).

## Behebung

- Die Fläche der Taste reicht über ein Pseudoelement in den Freiraum darunter und
  seitlich (`inset: -6px -10px -13px -24px`); das Bild bleibt.
- „Vorlesen“ steht in Antworten direkt darunter. Im ersten Stand lag die neue Fläche über
  ihm und fing den Tipp ab (`e2e/specs/tts.spec.ts` war am Handy rot, Review auf #1789).
  Jetzt ist es positioniert und behält seine eigene Fläche; `selection-copy.spec.ts` misst
  das (ohne Korrektur rot).
- `copyTextIntoSystem` ist der eine Weg: Clipboard-API mit einem Retry, dann der alte Weg
  über eine unsichtbare, schreibgeschützte Area (`execCommand("copy")`), im selben Tipp.
  Die Ablage holt über denselben Weg zurück.
- Die Spracheingabe schrieb weiterhin direkt in die Clipboard-API — ohne Retry, ohne
  Rückfall; im unsicheren Kontext landete ein Diktat nie im System-Clipboard (Review auf
  #1789). Sie bekommt den Weg jetzt als Port übergeben (`features/stt` darf `app/` nicht
  importieren).
- Auch „Text kopieren“ bei den Entwürfs-Notizen schrieb direkt in die Clipboard-API; es bekommt
  den einen Weg jetzt als Port übergeben und meldet „nicht erlaubt“, wenn beide versagen.
- Rückfall-Area: nie unter 16 px Schrift (Safari zoomt beim Fokus kleinerer Felder sonst
  heraus, auch bei kleiner Schrifteinstellung) und Fokus ohne Sprung der Seite. [INFERENCE]
  Am iPhone nicht von hier messbar.
- Die Ablage sagt je Weg das Richtige: „Zwischenablage nicht erreichbar — Text hier
  ablesen“, und nur ohne fokussiertes Feld „weder Feld noch Zwischenablage — Text hier
  ablesen“.
- Beide Wege versagen: ehrlich „nicht erlaubt“.

Offen: die Sichtprüfung am Gerät (P000). Sieht das Handy „nicht erlaubt“ weiterhin, ist
die API dort auf anderem Weg blockiert (zum Beispiel ein Browser mit eigener Regel) —
dann ist das ein neuer Befund mit dem Gerät im Titel.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
- [x] Sichtprüfung am Handy nach P000 delegiert ([T000.75](../epics/EPIC-000-testsuite-fuer-menschen.md))
