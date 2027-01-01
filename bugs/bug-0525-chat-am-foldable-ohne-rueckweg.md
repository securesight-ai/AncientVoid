---
id: BUG-0525
slug: chat-am-foldable-ohne-rueckweg
status: done
severity: S2
area: pwa
instance: live
commit: "c497dfda4"
forge: "https://github.com/securesight-ai/AncientVoid/pull/2129"
epic: ""
created: 2027-01-01
reporter: "Nutzer"
---

# BUG-0525 — Chat aus der Seitenleiste: „In die App zurück“ tut am Foldable nichts

## Gesehen

Am aufgeklappten Foldable öffnet der Chat-Knopf unten in der Seitenleiste den Chat. Oben rechts steht „In die App zurück“, der Druck darauf
bleibt ohne Wirkung. Heraus kommt man nur, indem man die App neu öffnet.

## Erwartet

Der Knopf führt in die App zurück, dorthin, wo man war.

## Repro

1. Touch-Gerät ab 700 px Breite (Galaxy Z Fold7 aufgeklappt, Playwright-Projekt `tablet`), Hub mit Chat-Profil.
2. Seitenleiste, Chat-Knopf unten.
3. „In die App zurück“ oben rechts.

**Ergebnis nach Schritt 3:** nichts. Im Protokoll des Hubs folgt auf jeden der vier Aufrufe vom 01.01.2027 ein vollständiges Neuladen der App.

**Häufigkeit:** 4 von 4.

## Ursache

`windows/chat-window.ts` rief auf jedem Gerät `window.open` auf; die Seitenleiste erscheint nach Breite (`WIDE`), nicht nach Gerät. Ein
Touch-Gerät legt dafür eine Seite vor die App. `PopoutShell.giveBack` verließ sich auf `window.close()`, das dort nichts bewirkt.

## Behebung

- Am Touch-Gerät öffnet der Knopf den Chat in der App. Der Rückweg steht ab 700 px sichtbar im Kopf.
- `leaveWindow()`: Bleibt ein Fenster trotz `close()` offen (wiederhergestellt nach einem Browserneustart), lädt es die App.
- Gemergt mit [#2129](https://github.com/securesight-ai/AncientVoid/pull/2129) (`efe04a2dc`).

## Testlücke

`chat-fenster.spec.ts` lief nur im Projekt `desktop`. Neu: Fall für `tablet` und einer mit wirkungslosem `close()`. Verlauf: P0092.
