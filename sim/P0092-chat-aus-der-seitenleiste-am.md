---
id: P0092
title: Chat aus der Seitenleiste am Foldable lässt sich nicht verlassen
status: solved
area: pwa
opened: 2027-01-01
updated: 2027-01-01
models: []
adr: []
skills: []
superseded_by:
---

# P0092: Chat aus der Seitenleiste am Foldable lässt sich nicht verlassen

**Suspected cause:** Die Seitenleiste erscheint ab 700 px Breite (`use-wide-stabil.ts`), also auch am aufgeklappten Foldable. Ihr Chat-Knopf ruft
`window.open` auf. Ein Touch-Gerät legt dafür eine Seite vor die App, und `window.close()` in `PopoutShell.giveBack` bleibt dort ohne Wirkung.

## Attempts

- V1 2027-01-01
  - **Context:** Chromium 1255 (beide Headless-Arten) und Firefox über BiDi, leere Testseite
  - **Change:** keine; Fenster mit `noopener` öffnen, zweimal den Hash wechseln, `window.close()`
  - **Why:** `noopener` oder ein gewachsener Verlauf könnte das Schließen am PC verhindern.
  - **Hypothesis:** Nach einem Gespräch (Verlauf > 1) verweigert der Browser das Schließen.
  - **Expected (before the test):** Verlauf 1 schließt, Verlauf 3 bleibt offen.
  - **Result:** Beide schließen in allen Browsern. Gegenprobe: Eine von Hand geöffnete Seite bleibt offen, die Umgebung ist also so streng wie echt.
  - **Decision:** Vermutung verworfen. Am PC arbeitet der Knopf, auch bei 1440, 1280, 900 und 768 px Fensterbreite.
  - **Evidence:** Messung in der Sitzung vom 01.01.2027, Hub-Protokoll

- V2 2027-01-01
  - **Context:** Protokoll des laufenden Hubs (c497dfda4), Galaxy Z Fold7, App vom Startbildschirm
  - **Change:** keine; Aufrufe von `/?window=1&view=chat` und was danach kam
  - **Why:** Wo wurde der Knopf benutzt?
  - **Hypothesis:** Am Foldable ersetzt oder verdeckt die Fensterseite die App, und heraus kommt man nur durch Neuöffnen.
  - **Expected (before the test):** Nach jedem Aufruf folgt ein vollständiges Laden von `/`.
  - **Result:** Viermal geöffnet, viermal danach `/` neu geladen, zweimal nach 4 s. Die Abfragen der App-Seite hören mit dem Öffnen auf.
  - **Decision:** Am Touch-Gerät kein eigenes Fenster.
  - **Evidence:** journalctl, 01.01.2027 13:11 bis 13:58. Ob Android ersetzt oder verdeckt, ist nicht unterscheidbar; der Fix kommt ohne diese Antwort aus.

- V3 2027-01-01
  - **Context:** Playwright `tablet` (800 px, Touch) und `desktop`
  - **Change:** Touch: Chat in der App, Rückweg sichtbar im Kopf ab 700 px. PC: Lässt sich das Fenster nicht schließen, wird es selbst zur App.
  - **Why:** V2; dazu wiederhergestellte Fenster nach einem Browserneustart, die nicht mehr als vom Skript geöffnet gelten.
  - **Hypothesis:** Ohne zweites Fenster gibt es nichts zu schließen, und der Knopf wirkt immer.
  - **Expected (before the test):** Zwei neue Fälle vorher rot, danach grün, die übrigen Chat- und Fenster-Specs unverändert.
  - **Result:** 2 rot, dann 5 von 5 grün. Alle Chat-, Fenster- und Kopf-Specs: 119 grün, 1 rot (AC-P43-7 mobil, ohne die Änderung ebenso 4 von 4 rot).
  - **Decision:** adopted
  - **Evidence:** e2e/specs/chat-fenster.spec.ts. Abnahme am echten Foldable offen.
