---
id: BUG-0531
slug: bildvermerk-gilt-als-nachricht-des-menschen
status: done
severity: S2
area: adapters
instance: live
commit: ""
forge: ""
epic: ""
created: 2027-01-02
reporter: "Nutzer"
---

# BUG-0531 — Claude: Ein Vermerk zur Bildgröße gilt als Nachricht des Menschen

## Gesehen

Der Hub erinnert mitten in der Arbeit an einen fehlenden Plan, obwohl der Plan im Gespräch steht. Im Verlauf erscheinen Einträge wie
„[Image: original 2358x1704, displayed at 2000x1445 …]“ als Nachricht des Menschen, ebenso Aufträge, die Claude an einen Subagenten gibt.

## Erwartet

Nur was ein Mensch schreibt, steht als seine Nachricht im Verlauf. Nur sie beginnt einen neuen Auftrag.

## Repro

1. Chat mit Claude, Plan mit `Ziel:` und `Nachweis:` schreiben lassen.
2. Claude ein Bild lesen lassen, das größer als 2000 Punkte ist, danach eine Code-Datei schreiben lassen.

**Ergebnis:** Erinnerung „in deiner Antwort steht noch kein Plan“. Im gespeicherten Verlauf 70 solche Vermerke; bei mindestens 6 von 16
Erinnerungen ohne Plan stand der Plan schon da.

## Ursache

Die CLI gibt eigene Vermerke als Zeile `type: "user"` mit Textblock aus und kennzeichnet sie mit `isSynthetic` (im Transkript `isMeta`), Aufträge
an Subagenten mit `parent_tool_use_id`. `normalizeClaudeLine` beachtete beides nicht. `PlanGuard.observe` setzt bei jedem Nutzer-Ereignis alles
zurück, auch „Plan steht da“.

Daneben irrte `code-edit.ts` (ADR-0201) in beide Richtungen: Es ordnete ein relatives Ziel nicht dem letzten `cd` davor zu, und ein `cd` am
Zeilenanfang sah es nicht.

## Behebung

- Textblöcke gekennzeichneter Zeilen werden nicht mehr zum Nutzer-Ereignis; Werkzeug-Ergebnisse darin bleiben.
- Jedes Schreibziel gehört zum letzten `cd` davor; Zeilenumbrüche trennen Befehle.

Nachweis am gespeicherten Verlauf (41.894 Werkzeugaufrufe): 3 Treffer weniger, alle Wegwerf-Proben, 10 mehr, alle echte Eingriffe.

## Testlücke

`normalize.test.ts` prüfte Nutzer-Text nur ohne Kennzeichen. Neu: Vermerk, Subagent und gemischte Zeile; dazu fünf Fälle in `code-edit.test.ts`.
