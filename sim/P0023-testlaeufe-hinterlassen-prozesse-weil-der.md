---
id: P0023
title: Testlaeufe hinterlassen Prozesse, weil der Hub laufende Befehle beim Stopp nicht beendet
status: solved
area: test
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0023: Testlaeufe hinterlassen Prozesse, weil der Hub laufende Befehle beim Stopp nicht beendet

**Suspected cause:** Der `ActionRunner` (Befehle-Tab, `!`-Befehle) startet jeden Befehl als eigene Prozessgruppe
(`detached`), steht aber in keiner Stopp-Liste des Hubs. Beim Stopp des Hubs laufen die Befehle weiter; in den
E2E-Tests sind das Befehle mit Endlosschleife. Befund am 28.12. vor dem Messen: 9 verwaiste `npm run`-Köpfe mit
gelöschtem `ancientvoid-e2e-*`-Ordner, 4,5 bis 5 h alt.

## Attempts

- V1 2026-12-28
  - **Context:** main d1330b956, Spec `e2e/specs/browser-aus-befehlen.spec.ts` (desktop und tablet), 16 Kerne, Last ~5
  - **Change:** keine, Ausgangsmessung: Lauf mit geerbter Umgebungsmarke, danach Überlebende zählen
  - **Why:** die vermutete Ursache mit einer Zahl belegen
  - **Hypothesis:** je Projekt bleiben die 3 gestarteten Befehle samt `node`-Kind stehen
  - **Expected (before the test):** 12 überlebende Prozesse (2 Projekte × 3 Befehle × 2)
  - **Result:** 18 Überlebende (9 `npm run`, 9 `node`), Spec grün (9 passed). Die Erwartung von 12 war falsch: Die Spec läuft in drei Projekten (auch `mobile`), nicht in zwei
  - **Decision:** adopted: Ursache bestätigt, alle 9 gestarteten Befehle blieben samt Kind stehen
  - **Evidence:** Zählung über die geerbte Umgebungsmarke `AV_LEAKMARK` in `/proc/*/environ`
- V2 2026-12-28
  - **Context:** wie V1
  - **Change:** der Hub beendet beim Stopp alle laufenden Befehle samt Prozessgruppe, vor dem Stopp der Sessions
  - **Why:** Ursache an der Quelle beheben; dieselben Reste entstehen beim Neustart des echten Hubs
  - **Hypothesis:** wie oben
  - **Expected (before the test):** 0 Überlebende nach demselben Lauf; die Spec bleibt grün; der Befehl steht in der Zeitleiste als „gestoppt“
  - **Result:** 0 Überlebende, 9 passed; „gestoppt“ im Ereignisstrom im Test belegt
  - **Decision:** adopted
  - **Evidence:** `apps/hub/test/composition-shutdown.test.ts` und `shell-befehle.test.ts`, vorher rot
Nebenbefund derselben Ursache: Auch Archivieren und Löschen einer Session ließen ihre Befehle weiterlaufen
(Probe: nach `DELETE` 204 lebte der Befehl weiter). Beide beenden sie jetzt; das Anhalten der Session bewusst nicht.

- V3 2026-12-28
  - **Context:** gesamte E2E-Suite und `npm test`, mit dem Fix
  - **Change:** keine weitere, Suche nach weiteren Quellen
  - **Why:** „so viele Testprozesse“ kann mehr als eine Quelle haben
  - **Hypothesis:** nach dem Fix bleiben nur Reste aus Tests, die den Hub mit SIGKILL beenden
  - **Expected (before the test):** unknown, first measurement
  - **Result:** E2E 1384 passed, 3 failed, 72 skipped; 0 Überlebende. Das Netz im Harness beendete aber 31 Prozesse, alle
    `gateway-mcp/src/permission-main.ts`. `npm test`: 7545 passed, 7 failed, 0 Überlebende
  - **Decision:** adopted: zweite Quelle gefunden (die Hypothese „nur SIGKILL-Tests“ war falsch)
  - **Evidence:** Meldungen „Testrest beendet“ im Lauf; `skill-curate` (3 rot) ist auch auf main rot

Zweite Ursache: Die Freigabe-Brücke (`permission-main.ts`) merkte nicht, dass claude die Eingabe geschlossen hat. Eine
offene Anfrage fragte den Hub bis zu einer Stunde alle 2 s weiter. Das trifft auch den echten Betrieb.

- V4 2026-12-28
  - **Context:** die 14 Specs, in denen V3 Reste fand, vier Worker
  - **Change:** die Brücke endet, sobald ihre Eingabe geschlossen wird
  - **Why:** Ursache an der Quelle beheben
  - **Hypothesis:** alle 31 Reste stammen aus offenen Anfragen
  - **Expected (before the test):** 0 vom Netz beendete Prozesse, 0 Überlebende (eingetragen nach dem Start, vor dem Ergebnis)
  - **Result:** 202 passed, 11 skipped; 0 vom Netz beendet, 0 Überlebende (vorher in denselben Specs 31)
  - **Decision:** adopted (eigener PR, BUG-0493)
  - **Evidence:** `apps/gateway-mcp/test/permission-ende.test.ts`, vorher rot
