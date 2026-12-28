---
id: BUG-0504
slug: alte-seitenleiste-gilt-als-angepasst
status: done
severity: S3
area: pwa
instance: live
commit: "d84514903"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1941"
epic: "P128"
created: 2026-12-28
reporter: "Nutzerrückmeldung"
---

# BUG-0504 — Die nie angepasste Seitenleiste behielt nach dem Update die alte Vorgabe

## Gesehen

Im laufenden AncientVoid stand nach T128.2 weiter die alte Seitenleiste.

## Erwartet

Wer die Leiste nie angepasst hat, bekommt die neue Vorgabe (AC-P128-1).

## Repro

1. In `localStorage` unter `ancientvoid.sidebar.v1` einen Stand von vor dem 16.12.2026 ablegen: die Katalogfolge ohne `status` und `pc`, `hidden: []`.
2. AncientVoid laden. Vorher: alte Leiste mit allen Einträgen. Nachher: die Vorgabe mit zehn Einträgen.

## Ursache

Fassung 1 speicherte schon beim Ein- und Ausklappen die ganze Reihenfolge mit und hängte spätere Einträge hinten an.
Die Übernahme verglich nur mit der letzten Katalogfolge und hielt jeden älteren Stand für angepasst. Speicherte die
Person danach etwas, stand die alte Leiste auch in Fassung 2.

## Behoben

`parseSidebar` erkennt alle Folgen, die ohne eigenes Zutun entstanden sein können, auch wenn Fassung 2 sie schon übernommen
hat. Eine verschobene oder ausgeblendete Zeile zählt weiter als eigene Wahl. Der Stand im Browser der meldenden Person
war nicht einsehbar; bleibt dort die alte Leiste, war sie angepasst, und „Sidebar zurücksetzen“ holt die Vorgabe.

Test: `apps/pwa/test/app/shell/sidebar.test.ts`.
