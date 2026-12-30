# 0196: Die eigenen Eingaben bleiben beim Composer-Feature, der App-Rahmen reicht sie in den Chat

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0076](../../sim/P0076-die-prompt-geschichte-ist-im-chat-nicht-nutzbar.md)
- **Ergänzt:** [ADR-0146](0146-feature-schichten-architektur.md) (Features isoliert, `shared/` nur nach Ausnahmeliste)

## Context

„Die Prompt History ist in /chat nicht nutzbar … ich möchte auch das sowas wie Strg+Z und Strg+Y
funktioniert und ein änderungsverlauf vorhanden ist.“ Der Prompt-Ring (Gerätezustand je Unterhaltung),
das Blättern darin und ein Rückgängig-Stapel für das Eingabefeld gehörten zum Workspace-Composer. Die
Chat-Fassade hat ein eigenes Eingabefeld und sprach nichts davon an. Drei Wege, es gemeinsam zu benutzen,
standen zur Auswahl:

1. Das Chat-Feature importiert aus `features/composer` — verboten (`features-isoliert`, ESLint), und der
   Chat hinge an Modellwahl, Fähigkeiten und Seitenleiste des Composers.
2. Ein neuer geteilter Bereich `shared/eingabe` — von der Grenzregel nur erlaubt, was in
   `.shared-allowlist.json` steht; der Eintrag braucht eine Begründung, und `check:shared-allowlist`
   weist Änderungen daran und neue Dateien unter `shared/` ab, wenn ein Agent sie einreicht. Die Ausnahmeliste
   ist eine Entscheidung, die der Mensch trägt.
3. Der App-Rahmen (Composition) reicht die Funktionen als Ports in die Chat-Fläche.

## Decision

1. **Ring, Blättern und Rückgängig-Stapel bleiben, wo sie sind:** `features/composer/domain/`
   (reine Regeln) und `features/composer/infrastructure/` (der Ring im lokalen Speicher). Eine zweite
   Implementierung im Chat gibt es nicht — sonst entstehen zwei Gedächtnisse desselben Dinges.
2. **Der App-Rahmen reicht sie durch:** `wire-chat.ts` gibt dem Chat-Feature eine kleine Portgruppe
   `eingabe` (lesen, einreihen, blättern, Kurzfassung, Rückgängig an ein Feld hängen). Typen werden nicht
   ausgetauscht, nur Zeichenfolgen, Zahlen und ein Feldzeiger — die Chat-Fläche erklärt ihre eigene
   Portform, die Composer-Funktionen passen strukturell.
3. **Der Rückgängig-Stapel ist flüchtig.** Er lebt nur in der offenen Seite: weder lokaler Speicher noch
   Hub. Dauerhafte Wiedervorholung bleibt der Ring; deshalb heißen die beiden Dinge auch verschieden.
4. **Beide Flächen nutzen dieselben Tasten:** Strg/Cmd+Z, Strg+Y, Strg+Shift+Z und Pfeil hoch/runter.

## Verworfen

- **Neuer geteilter Bereich:** hätte eine Eintragung in die Ausnahmeliste verlangt, die ein Agent nicht
  setzen darf (siehe oben). Die Liste bleibt, was sie ist: vier bewusste Ausnahmen.
- **Zweite Implementierung im Chat:** der Ring wäre nach dem Wechsel der Fläche auseinander, und zwei
  Stellen müssten gleich gehalten werden.
- **Der Chat importiert das Composer-Feature:** Grenzverstoß und eine unnötige Abhängigkeit der
  Chat-Fassade vom halben Workspace.

## Consequences

- Die Chat-Fläche ist ohne die Ports nicht lauffähig; die App muss sie immer mitgeben. Das ist bei allen
  anderen Häfen der Fläche ebenso.
- Eine Änderung am Ring oder am Rückgängig-Verhalten wirkt sofort in beiden Flächen — Tests in
  `apps/pwa/test/features/composer/` (Ring 25, Stapel 9 Fälle).
- Die Datenschutzhinweise beider Flächen sind identisch: Gerätezustand, nichts geht zum Hub.
