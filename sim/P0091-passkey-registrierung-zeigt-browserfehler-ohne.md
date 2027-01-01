---
id: P0091
title: Passkey-Registrierung zeigt Browserfehler ohne Bezug zur Hub-Adresse
status: open
area: pwa
opened: 2027-01-01
updated: 2027-01-01
models: []
adr: []
skills: []
superseded_by:
---

# P0091: Passkey-Registrierung zeigt Browserfehler ohne Bezug zur Hub-Adresse

**Suspected cause:** Karte und Einstellungen reichen NotAllowedError ungefiltert durch. Der Hub kennt nur das Geräteprofil je rpId (ADR-0150).

## Attempts

- V1 2027-01-01
  - **Context:** Android-Screenshot, Playwright mobil, echter Test-Hub, 7cb68eb55
  - **Change:** Browser verweigert die erste Registrierung an der Karte und in den Einstellungen.
  - **Why:** Fehler vor der Verifikation von einer Ablehnung im Hub unterscheiden.
  - **Hypothesis:** Die App zeigt den Originaltext statt eines Hinweises mit dem Host an.
  - **Expected (before the test):** Zwei rote Fälle. Der Hub meldet weiterhin registered=false.
  - **Result:** 2 rot. Karte erreicht die Prüfung. In der Session fehlt das Dock für den Weg zu den Einstellungen. Statusprüfung nach dem Text noch nicht erreicht.
  - **Decision:** Einstellungen über Startseite ansteuern, Status zuerst prüfen.
  - **Evidence:** passkey.spec.ts, mobile

- V2 2027-01-01
  - **Context:** Gleiche Probe, Einstellungen über Startseite
  - **Change:** Vor Textprüfung auf den wieder aktiven Knopf warten und Hub-Status prüfen.
  - **Why:** Beide Wege müssen den Fehler wirklich erreichen.
  - **Hypothesis:** Beide geben den W3C-Text direkt aus.
  - **Expected (before the test):** 2 Fehler nur beim Hinweis, zweimal registered=false.
  - **Result:** Beide Statusprüfungen grün, beide Textprüfungen rot.
  - **Decision:** NotAllowedError beim Anlegen erklären. Andere Fehler und serverseitige Regeln unverändert lassen.
  - **Evidence:** passkey.spec.ts, mobile, 2 × toContainText

- V3 2027-01-01
  - **Context:** Deutsche und englische PWA, virtueller Authentifikator
  - **Change:** Meldung mit Host und erneutem Versuch in beiden Features, präziser Status auf der Karte.
  - **Why:** Android verrät die genaue Ursache nicht.
  - **Hypothesis:** Die Person kann die Registrierung am richtigen Host wiederholen, ohne die Karte zu entscheiden.
  - **Expected (before the test):** 5/5 mobile Passkey-Fälle grün, i18n und Kontext ohne Fehler.
  - **Result:** 4/5. Beide Hinweise korrekt, Einstellungen erfolgreich. Karte benennt den Knopf während der Registrierung um, die Abfrage direkt nach Verschwinden des alten Namens kam zu früh. i18n und Kontext grün.
  - **Decision:** Auf die bestätigte Registrierung warten.
  - **Evidence:** passkey.spec.ts:55, registered=false

- V4 2027-01-01
  - **Context:** Gleiche mobile Spec + Vitest
  - **Change:** Nach erneutem Klick das positive Ergebnis beim Hub abwarten.
  - **Why:** Ein Beschäftigt-Zustand belegt keinen Abschluss.
  - **Hypothesis:** Die Karte bleibt bis zur Entscheidung offen.
  - **Expected (before the test):** 5/5 Browserfälle und ohne-passkey.test.ts grün.
  - **Result:** 5/5 Browserfälle und 2/2 Unit-Tests grün. Live auf NetBird Status und Optionen 200, danach keine Verifikation im beobachteten Zeitraum. Keine Aussage über Android-Abbruchgrund.
  - **Decision:** Gezielte Meldung übernehmen. Keine Schwächung der Nachweise.
  - **Evidence:** e2e/specs/passkey.spec.ts, apps/pwa/test/features/approvals/ohne-passkey.test.ts

- V5 2027-01-01
  - **Context:** Mobilansicht, generierte Texte und lokale Gates
  - **Change:** Testkarte beim Fehler aufnehmen, Prüfungen vor Push ausführen.
  - **Why:** Lesbarkeit und Wiederholbarkeit belegen.
  - **Hypothesis:** Hinweis bleibt auf kleiner Breite vollständig lesbar.
  - **Expected (before the test):** Keine abgeschnittene Zeile, Tests, lint, typecheck und Kontext grün.
  - **Result:** 1/1 Wiederholung, Text lesbar. Kontext grün. Lint stoppt wegen ungenutztem options-Parameter im Test.
  - **Decision:** Überflüssigen Parameter entfernen und Gates wiederholen.
  - **Evidence:** e2e/specs/passkey.spec.ts:43

- V6 2027-01-01
  - **Context:** Gleiche Probe ohne ungenutzten Testparameter
  - **Change:** Parameter entfernen, Lint, Typecheck, beide Fehlerwege und PR prüfen.
  - **Why:** Der Test bricht genau einmal vor dem nativen Aufruf ab.
  - **Hypothesis:** Die Signatur ohne Parameter genügt.
  - **Expected (before the test):** 2/2 Wiederholungen und lokale Gates grün.
  - **Result:** Lint, Typecheck und 2/2 Wiederholungen grün.
  - **Decision:** Hinweis übernehmen. Geräteursache weiter offen, am Handy auf derselben Adresse unter Einstellungen erneut versuchen.
  - **Evidence:** passkey.spec.ts, BUG-0524, Issue #2127
