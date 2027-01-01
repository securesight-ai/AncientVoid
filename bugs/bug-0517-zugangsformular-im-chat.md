---
id: BUG-0517
slug: zugangsformular-im-chat
status: done
severity: S3
area: pwa
instance: dev
commit: "b36ade614"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2113"
epic: "EPIC-P124"
created: 2026-12-31
reporter: "Codex"
---

# BUG-0517 — Im Chat fehlt das Zugangsformular der aktuellen App-Adresse

## Gesehen

Der Dialog bietet nur den Wechsel in ein weiteres Fenster an. Bei unbekannter
App-Adresse fällt die Auswahl auf das erste Netz zurück.

## Erwartet

Das passende Formular im Dialog zeigen. Bei fehlender Zuordnung die passenden
App-Adressen nennen und kein anderes Netz aufrufen.

## Repro

1. Lokalen Test-Hub mit Dummy und zwei simulierten Formularadressen starten.
2. Zugang für eine Sitzung vorschlagen und die Karte im mobilen Chat öffnen.
3. „Zugang anlegen“ wählen und den Rahmen im Dialog suchen.

**Ergebnis nach Schritt 3:** Kein Rahmen. Der bisherige Test erwartete ein Popup.

**Häufigkeit:** im Test reproduzierbar.

## Umgebung

PWA, Playwright Chromium, Pixel 7, lokaler Hub, Node 26.15.1.

## Logs

Playwright am 31.12.2026 gegen 20:57 MEZ, access-proposal-dialog,
iframe, „Timeout: 5000ms“, „element(s) not found“.

## Behebung

Das Formular öffnet im Dialog der passenden App-Adresse; bei unbekannter Adresse gibt es keinen Wechsel ins
andere Netz. Gemergt mit [#2114](https://github.com/securesight-ai/AncientVoid/pull/2114) (`3acb1185a`), das
Issue #2113 ist geschlossen. Die Geräteprüfung mit Zertifikat ist in P000 T000.72 eingetragen.

## Testlücke

zugaenge-eingabe.spec.ts prüfte nur den Fensterweg. proposal-domain.test.ts
deckte die fremde App-Adresse nicht ab. Siehe P0087 für die Gegenprobe.
