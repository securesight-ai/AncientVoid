# 0172: Mehrere Bildschirme, jeder die volle App mit eigenem Speicherplatz

- **Status:** proposed, gebaut mit EPIC-P128 T128.16 bis T128.19 (Nutzerauftrag 28.12.2026)
- **Ergänzt:** [ADR-0053](0053-eigene-fenster-protokoll.md), [ADR-0068](0068-herausloesen-ueberall.md)
- **Date:** 2026-12-28
- **Evidence:** [Messbericht](../messlauf/2026-12-28-p128-bildschirme-hintergrund.md), `apps/pwa/test/app/desks/desks.test.ts`, `e2e/specs/bildschirme.spec.ts`

## Context

ADR-0053 legt einzelne Sessions oder Werkzeuge in eigene Fenster, ohne Liste, Leiste und Kacheln. Wer mehrere Bildschirme
nutzt, will auf jedem die ganze Übersicht mit eigenem Layout. Zweimal geöffnet, schrieben beide Fenster bisher in denselben
Speicher, und das letzte gewann.

## Decision

1. **Adresse:** `/?desk=<n>` mit n von 2 bis 99 zeigt die volle App. Ohne Zusatz ist es Bildschirm 1. Weder Token noch
   Sessions stehen in der Adresse.
2. **Speicher:** Je Bildschirm eigen sind Arbeitsplatz, eingeklappte Liste und eingeklappte Leiste, als bisheriger Schlüssel
   mit angehängtem `.<n>`. Bildschirm 1 behält die alten Schlüssel, es gibt keinen Umzug. Alles andere gilt je Gerät.
3. **Nummer:** Die kleinste freie. Der Eintrag entsteht vor dem Öffnen und hält sie 30 Sekunden. Belegt sind offene
   Bildschirme und geschlossene mit Inhalt. Geschlossene mit Inhalt bietet der kleinste offene Bildschirm an.
4. **Kanal:** Weiter `ancientvoid.windows`. Neu sind das Ziel `{kind:"desk", desk}` und zwei streng geprüfte Nachrichten.
   `swap{to, want, give}`: Der Empfänger zeigt `want` nicht mehr und dafür `give`. `put{to, ref}`: Der Empfänger zeigt `ref`
   und holt es sich mit `swap` vom Absender.
5. **Reihenfolge:** Erst zeigt der eigene Bildschirm die Session, dann gibt der andere sie ab. Fällt der andere aus, ist sie
   kurz doppelt zu sehen und nie weg. Der Tausch hängt an der Änderung des Arbeitsplatzes, nicht am Klick.
6. **Lebenszeichen:** Bleibt ein Herzschlag aus, fragt das Register mit `ping` nach, bevor ein Fenster als geschlossen gilt.
   Browser bremsen Zeitgeber verdeckter Fenster. Das gilt auch für die Fenster aus ADR-0053.
7. **„In die App zurück“:** Genau ein Bildschirm nimmt die Session: der, der sie gelöst hat, sonst der kleinste offene.
8. **Ton:** Ein Bildschirm hält die Web-Lock-Sperre `ancientvoid.sound` und meldet. Der Browser gibt sie beim Schließen weiter.
9. **Tipp auf eine Systemmeldung** öffnet im benutzten Bildschirm, sonst in Bildschirm 1, nie in einem eigenen Fenster.

## Consequences

- Kein neuer Zustand am Hub. Ein anderer Browser oder ein anderes Gerät kennt die Bildschirme nicht.
- Wo ein Fenster erscheint, bestimmt der Fenstermanager. Die Bildschirmwahl von Chromium ist nicht gebaut.
- Jeder Bildschirm hält eigene Verbindungen, eine je sichtbarer Session.
- Dieselbe Nummer in zwei Tabs verhindert niemand, wenn man die Adresse von Hand kopiert. Dann gewinnt wie bisher der letzte
  Schreiber.
- Ohne Web Locks (kein HTTPS) tönt jeder Bildschirm.
- Zeigt ein größeres Layout eine verdeckte Session wieder, die inzwischen woanders liegt, steht sie doppelt, bis man sie wählt.

## Alternatives

- **Liste der Sessions im Kanal:** eine zweite Wahrheit neben dem gemeinsamen Speicher.
- **Zustand am Hub:** synchronisiert Fensterlayouts über Geräte, die verschiedene Bildschirme haben.
- **Tausch mit Bestätigung vorab:** eine Wartezeit bei jedem Klick, die der Ablauf aus Punkt 5 nicht braucht.
