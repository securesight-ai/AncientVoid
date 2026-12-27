# ADR-0165 — Sitzungsstand: ein Etikett aus drei Fakten, abgeleitet im Hub

Status: angenommen 26.12.2026 (auf ausdrücklichen Nutzerauftrag zum Abschluss von EPIC-P123; vorgeschlagen EPIC-P123 T123.5, 24.12.2026) ·
Bezug: [EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md) §3 („Drei Fakten, ein
Etikett“, verbindliche Regel 1), ADR-0160 (Arbeitsstand aus Git), ADR-0162 („erledigt“ von Hand),
ADR-0163 (PR-Zustand), ADR-0161 (Hintergrundläufe), ADR-0157 (Nebenstatus).

## Kontext

Die Liste soll auf einen Blick sagen, wo die Arbeit einer Session steht: blockiert, arbeitet,
unfertig, erledigt. Dafür liegen drei Fakten vor — Ausführung (der Hub), Arbeit (Git und Forge aus
ADR-0160 und ADR-0163) und Hintergrundläufe (das Register). Wer aus ihnen das Etikett bildet, ist
eine Frage der Wahrheit: Leitet jede Oberfläche selbst, können Liste, Projektansicht und Handy-Karte
dasselbe unterschiedlich lesen. PM123-9 nennt den Fall: Die Ableitung wandert in die PWA.

## Entscheidung

1. **Eine Wahrheit im Hub.** `deriveSessionStand` in `@ancientvoid/contracts`
   (`packages/contracts/src/sessions/stand.ts`) ist eine reine Funktion ohne Nebenwirkungen, Vorbild
   `deriveSideStatus`. Sie liest Status, `workState`, `pullRequest`, `sideStatus` und `doneAt` und
   liefert `{ group, label, source, measuredAt }`. Der Hub ruft sie bei jedem Abruf auf und hängt das
   Ergebnis als Feld `stand` an jede Zeile von `GET /api/sessions` und an `GET /api/sessions/:id`.
   Nichts davon wird gespeichert (K7): gemessen wird neu, abgeleitet wird neu.
2. **Der erste Treffer gewinnt.** Die Reihenfolge ist die Tabelle im Epic: Freigabe nötig,
   Arbeitsordner fehlt, Fehler, arbeitet, erledigt, CI rot, ohne PR, PR offen, nicht committet,
   gemergt. Dahinter zwei Ergänzungen, die die Tabelle nicht nennt: „unbekannt“, wenn Git nichts
   hergibt oder der Forge nicht lesbar ist, und erst danach „bereit“.
3. **Unbekannt bleibt unbekannt.** „Bereit“ setzt voraus, dass Git gemessen hat und die Session
   weder eigene Commits noch Änderungen hat. Liefert Git nichts (kein Git, noch nicht gemessen),
   heißt es „unbekannt“ aus Git — und nie „gemergt“ (AC-P123-2), auch wenn der Forge einen
   gemergten PR meldet. Ein offener PR mit roter CI bleibt „CI rot“, auch bei unbekanntem Git: Er
   ist eine Tatsache des Forge, kein Raten.
4. **Ohne eigene Commits kein PR.** Der Forge misst nur Sessions mit eigenem Zweig oder eigenen
   Commits (ADR-0163). Für alle anderen bleibt `pullRequest.outcome` „unbekannt“ ohne Fehlerklasse.
   Das Etikett liest das als „bereit“, solange Git sauber ist — und als „unbekannt“ aus dem Forge,
   sobald eigene Commits da sind oder eine Fehlerklasse steht. So zeigt eine neue Session auf dem
   Hauptzweig nicht für eine Minute „unbekannt“.
5. **Das Register ist der genauere Fakt.** Ein gemeldeter Hintergrundlauf stellt eine ruhige
   Session auf „working“. Darum prüft Rang 4 zuerst das Register ( Quelle „Hintergrund“), dann den
   Zug (Quelle „Ausführung“). Beides heißt „arbeitet“.
6. **Quelle und Alter reisen mit.** `source` nennt den Fakt, `measuredAt` dessen Zeitpunkt: Git
   und Forge nennen ihre Messung, „erledigt“ den Zeitpunkt des Menschen, Ausführung und Register
   tragen kein Alter. Die Faktenzeile der PWA zeigt beides.
7. **Vertrag additiv.** `STAND_GROUPS`, `STAND_LABELS`, `STAND_SOURCES` und `SessionStand` sind
   strenge Zod-Objekte. Kein bestehendes Feld ändert Bedeutung; ein älterer Hub liefert das Feld
   nicht, und die PWA zeigt dann keine Standzeile.
8. **Die PWA zeigt nur.** Sie formt Texte (Etikett, Faktenzeile, Zähler, Sortierung) in
   `features/overview/domain/stand.ts` und prüft nichts nach. `check:architektur` meldet rot, wenn
   unter `apps/pwa/src` jemand das Etikett ableitet (`deriveSessionStand` oder ein
   `derive…Stand…` in Code, nicht in einem Kommentar).

## Folgen

- Die PWA liest `stand` wie `sideStatus` aus der Liste; die Projektansicht zählt je Gruppe und
  sortiert Blockiert zuerst (Entscheidung 2 des Nutzers). Die Handy-Karte zeigt dasselbe Wort.
- Ein neuer Fakt (etwa ein zweiter Forge) ändert nur die Funktion und ihre Tabelle von Testfällen,
  eine je Zeile: `packages/contracts/test/sessions/stand.test.ts`.
- Grenze: Der Etikettentext in der Fensterübersicht am Handy steht im Namensraum `windows.*` der
  App, weil `app/` keine Feature-Texte importiert. Die zwölf Worte sind dort ein zweites Mal
  gepflegt.
- Grenze: Der Wächter erkennt die Ableitung am Namen. Eine Kopie der Regel unter einem anderen
  Namen fällt ihm nicht auf; die Code-Schichtenprüfung (`check:arch`) bleibt die zweite Hürde.
- Tests: `packages/contracts/test/sessions/stand.test.ts`,
  `apps/hub/test/features/sessions/stand.routes.test.ts`,
  `apps/pwa/test/features/overview/stand.test.ts`, `apps/pwa/test/features/overview/stand-cards.test.ts`,
  `scripts/check-architektur.test.mjs`, `e2e/specs/session-stand.spec.ts`.
