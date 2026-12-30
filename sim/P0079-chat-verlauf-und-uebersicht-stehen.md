---
id: P0079
title: Chat-Verlauf und Übersicht stehen nicht nach letzter Änderung, das X rutscht am Handy in eine eigene Zeile
status: solved
area: pwa
opened: 2026-12-30
updated: 2026-12-30
models: []
adr: [0198]
skills: []
superseded_by:
---

# P0079: Chat-Verlauf und Übersicht stehen nicht nach letzter Änderung, das X rutscht am Handy in eine eigene Zeile

**Gemeldet (Kai, 30.12.2026):** Sortiermöglichkeit in AncientVoid-Bereich und Chat, Standard „letzte Änderung oben“;
„der Verlauf im Chatbereich sieht auf dem Handy komisch aus, weil das X hat eine extra Zeile“; im Chat soll das zuletzt
Geänderte immer nach oben.

**Suspected cause:** (1) X: zwei Listen teilen den Klassennamen `chat-history-item` — die Eingabeliste aus #2083
(`68-chat.css:2642`, `display:block`) überschreibt die Verlaufszeile (`:1555`, `flex`), weil sie später in der Datei steht.
(2) Reihenfolge im Chat: sortiert ist nach `updatedAt`, aber die Liste lädt nach einer Frage in ein bestehendes Gespräch
nicht neu (`conversation.ts`: `history.load()` nur bei Start, neuem Gespräch, Löschen; `ChatSurface`: beim Aufklappen).
(3) Übersicht: Gruppen nach Stand gehen vor der Aktivität (`useOverview.ts` Abschnitte, `ProjectsView.tsx` `projectRank`);
eine Wahl gibt es nicht.

## Attempts

- V1 2026-12-30 – Ist-Zustand des X mit dem echten CSS (origin/main `3f5deed01`)
  - **Context:** Vite 5204 am Zweig, Wegwerfseite mit dem Markup von `ChatHistoryRail` und `styles/index.css`,
    agent-browser 390x844. Der Mess-Zugang am Live-Hub wurde nicht freigegeben, die Demo kennt kein Chat-Profil.
  - **Change:** nichts, gemessen.
  - **Why:** Kais Bild „X in einer extra Zeile“ belegen, bevor etwas geändert wird.
  - **Hypothesis:** Ursache (1).
  - **Expected (before the test):** `li` mit `display:block`, X unter der Zeile (Oberkante X > Oberkante Zeile + 30 px).
  - **Result:** bestätigt: `li` `block`, Eintrag 90 px hoch, Zeile oben 54 px, X oben 90 px links bei 24 px; die
    Zeilenbreite 393–408 px ragt über 390 px hinaus. Bild im Chat der Sitzung.
  - **Decision:** adopted — Ursache (1) belegt.
  - **Evidence:** `/tmp/_scratch-sortier-rail-vorher.png`, `git blame` → `1d08be2f1`.
- V2 2026-12-30 – Eigene Klassen für die Eingabeliste, X in der Karte der Zeile
  - **Context:** wie V1.
  - **Change:** `ChatInput.tsx` nutzt `chat-prompt-*`; die Karte (Rand, Fläche) wandert von der Zeile an den Eintrag, das X sitzt darin.
  - **Why:** Ursache (1) beheben und Kais „das X würde ich mit reinnehmen“.
  - **Hypothesis:** ohne die fremde Regel steht das X wieder neben dem Titel.
  - **Expected (before the test):** `li` `flex`, Oberkante X und Zeile ≤ 12 px auseinander, Eintrag ≤ 52 px hoch, keine Zeile breiter als die Leiste.
  - **Result:** bestätigt: `li` `flex`, Zeile oben 44 px / X oben 45 px (1 px), Eintrag 36 px statt 90 px, rechte Kante
    378 px bei 390 px Leiste, horizontaler Überlauf 0; die Nachfrage „Wirklich löschen?“ bricht in der Karte darunter um.
  - **Decision:** adopted.
  - **Evidence:** `/tmp/_scratch-sortier-rail-nachher.png`, `/tmp/_scratch-sortier-rail-final.png` (Bilder im Chat der Sitzung).
- V3 2026-12-30 – Verlauf lädt nach eigener Frage und nach fertiger Antwort neu
  - **Context:** vitest, `conversation.test.ts` mit nachgestelltem Hub, der `updatedAt` weiterschreibt.
  - **Change:** `conversation.ts`: nach angenommenem `steer` und beim Übergang beschäftigt → ruhig `history.load()`.
  - **Why:** Ursache (2).
  - **Hypothesis:** ohne Neuladen bleibt die alte Reihenfolge, auch wenn der Hub die neue Zeit kennt.
  - **Expected (before the test):** neuer Fall rot am alten Code, grün mit der Änderung; ohne das Laden nach der Antwort
    ebenfalls rot (Zeit bleibt alt).
  - **Result:** wie erwartet: alter Code 1 rot / 22 grün; nur das Laden nach der Antwort entfernt 1 rot; mit beiden 23 grün.
  - **Decision:** adopted.
  - **Evidence:** `apps/pwa/test/features/chat/conversation.test.ts` „zieht ein Gespräch … nach oben (P0079)“.
- V4 2026-12-30 – Sortierwahl in Übersicht und Chat
  - **Context:** Demo-Modus (Vite 5204) 390x844, de und en; Domänentests.
  - **Change:** Übersicht „Zuletzt geändert“ (Standard, eine Liste) · „Nach Stand“ (Gruppen); Projektkarten ebenso; Chat
    „Zuletzt geändert“ · „Zuletzt angelegt“. Am Gerät gemerkt.
  - **Why:** Ursache (3) und Kais Wunsch nach einer Wahl.
  - **Hypothesis:** unbekannt, erste Messung.
  - **Expected (before the test):** Standard zeigt eine Gruppe „Zuletzt geändert“ mit den 4 Demo-Sitzungen in absteigender
    Aktivität; „Nach Stand“ zeigt wieder „Arbeitet 3 / Ruhig 1“ und bleibt nach dem Neuladen; kein Überlauf.
  - **Result:** wie erwartet (Draft .681 > Audit .673 > Refactor .655 > Sketch .089), „Nach Stand“ nach Reload gesetzt,
    Überlauf 0. Erst gemessen: Pfeil des Auswahlfelds überdeckte den Text (eigener Innenabstand nahm den Platz aus
    `01-base.css`); berichtigt, Feld 119 px bei 117 px Inhalt. Projektreihenfolge per Domänentest (Demo hat keine Projekte).
  - **Decision:** adopted, [ADR-0198](../docs/adr/0198-listen-stehen-nach-letzter-aenderung-die-gruppen.md).
  - **Evidence:** `/tmp/_scratch-sortier-uebersicht-flach2.png`, `test/features/overview/sortierung.test.ts`.
- V5 2026-12-30 – Abschluss-Review: die Standardansicht verliert Wartendes und Angeheftetes
  - **Context:** vitest mit Mini-DOM, `Dashboard` wie in der App; 15 neuere laufende Sitzungen, eine ältere wartende
    Freigabe, eine ältere angeheftete.
  - **Change:** `DashboardView.tsx`: unter „Zuletzt geändert“ stehen „Braucht dich“ und „Angeheftet“ als Gruppen oben,
    ungekürzt; der Rest folgt als Liste (15 + „Alle zeigen“); keine Gruppen-Pfeile.
  - **Why:** Review-Fund 1 (Kai: „Setz deine Empfehlungen um“).
  - **Hypothesis:** das Kürzen der flachen Liste schneidet ältere Sitzungen ab, die auf den Menschen warten.
  - **Expected (before the test):** vorher 15 Karten ohne die beiden, eine Gruppe; nachher 17 Karten, Gruppen
    `braucht`, `pins`, Liste; die alte ruhige Sitzung hinter „Alle zeigen“.
  - **Result:** wie erwartet: neuer Test `flache-liste.test.ts` am alten Stand rot (eine Gruppe), danach grün; 65
    Übersichts-Fälle grün. Demo-Modus 390x844 ohne Wartende: unverändert eine Liste, 0 Pfeile, Überlauf 0.
  - **Decision:** adopted, Nachtrag in ADR-0198.
  - **Evidence:** `apps/pwa/test/features/overview/flache-liste.test.ts`.

