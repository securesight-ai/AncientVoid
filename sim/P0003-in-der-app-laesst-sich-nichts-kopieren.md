---
id: P0003
title: In der App lässt sich am Handy nichts kopieren
status: open
area: pwa
opened: 2026-12-26
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0003: In der App lässt sich am Handy nichts kopieren

**Suspected cause:** Zwei Schwachstellen an ein und demselben Weg. Jedes Kopieren der App
endet in `navigator.clipboard.writeText` (`app/clipboard-copy.ts`); fehlt die API oder lehnt
sie ab, bleibt nur „nicht erlaubt“ (Taste) oder nichts (Markieren). Und „Kopieren“ ist am
Handy ein 51×17 px großes Wort. Was am Gerät wirklich versagt, ist von hier nicht gesehen
[INFERENCE]: Das Handy ist nicht erreichbar, die Emulation zeigt das Clipboard-Verhalten
des Desktops. Beide Schwachstellen sind behoben (BUG-0478); offen ist die Sichtprüfung am
Gerät.

## Attempts

Nachgetragen am 26.12.2026 aus dem Lauf — die Erwartungen standen vor den Messungen nur
im Kopf, nicht hier.

- V1 2026-12-26
  - **Context:** Produkt-Hub `b8767b958`, ausgeliefertes Bündel, Playwright-Chromium mit
    Handy-Täuschung (360×800, Touch) und ohne (1280×800); lesendes Agenten-Token.
  - **Change:** Wegwerf-Sonde gegen den laufenden Hub: „Kopieren“ antippen, Text auswählen
    und `pointerup` schicken, Auswahl 8 s lang halten (idle und arbeitende Session).
  - **Why:** Der Nutzer meldet „nichts kopieren“ — zuerst prüfen, ob der Code selbst blockiert.
  - **Hypothesis:** Ein Pfad im Code schlägt in jeder Umgebung fehl (Port nicht verdrahtet,
    Auswahl zerstört, `user-select: none` über dem Chat).
  - **Expected (before the test):** Taste zeigt „nicht erlaubt“, Zwischenablage ohne den
    Text; oder die Auswahl verschwindet innerhalb von 2 s.
  - **Result:** Widerlegt. Taste zeigt „Kopiert“, Zwischenablage trägt den Text; Auswahl
    plus `pointerup` löst den Flash aus; Auswahl bleibt über 16 Messpunkte (8 s) stehen;
    kein Vorfahre des Chattexts mit `user-select`/`pointer-events`/`touch-action`.
  - **Decision:** verworfen.
  - **Evidence:** `bugs/bug-0478-kopieren-am-handy.md`, Abschnitt „Repro“.

- V2 2026-12-26
  - **Context:** E2E-Hub, Handy-Projekt (Pixel 7).
  - **Change:** Nur Messung: Kasten der Taste und `elementFromPoint` an sechs Punkten.
  - **Why:** V1 — der Weg geht; übrig bleibt die Trefferfläche und die API selbst.
  - **Hypothesis:** Ein Finger neben dem Wort trifft die Taste nicht.
  - **Expected (before the test):** Kein Treffer 9 px unter dem Wort und 8 px links davon.
  - **Result:** Bestätigt. Wort 51×17 px; Treffer nur in der Mitte; 9 px darunter, 12 px
    darunter, 8 px links: alles daneben.
  - **Decision:** übernommen — Fläche in den Freiraum darunter und seitlich legen.
  - **Evidence:** Messung im PR zu BUG-0478 (Wegwerf-Spec, gelöscht).

- V3 2026-12-26
  - **Context:** E2E-Hub, Handy-Projekt; Initialskript lässt `writeText` mit
    `NotAllowedError` ab lehnen.
  - **Change:** `::after`-Fläche an der Taste (`-6px -10px -13px -10px`); Rückfall über
    eine unsichtbare Area mit `execCommand("copy")`, wenn die API fehlt oder zweimal
    ablehnt; Ablage-Zurückholen über denselben Weg.
  - **Why:** V2 und die Vorgeschichte (BUG-0107: am selben Gerät schon einmal abgelehnt).
  - **Hypothesis:** Mit größerer Fläche trifft der Tipp; ohne Clipboard-API kopiert der
    Rückfall im selben Tipp.
  - **Expected (before the test):** Tipp 9 px unter dem Wort zeigt „Kopiert“; bei
    abgelehnter API „Kopiert“ und der Text in der Zwischenablage. Ohne die Änderung bleibt
    es bei „Kopieren“.
  - **Result:** Bestätigt. Treffer: Mitte, 9 px und 12 px darunter, 8 px links, 5 px
    darüber; 15 px darunter daneben (Fläche endet bei 13 px). Beide E2E-Tests dreimal
    grün (`--repeat-each=3`, 12/12 mit den zwei bestehenden); ohne den Rückfall rot.
  - **Decision:** übernommen.
  - **Evidence:** `e2e/specs/selection-copy.spec.ts` (zwei Tests),
    `apps/pwa/test/app/clipboard-copy.test.ts`, PR zu BUG-0478.

- V4 2026-12-26
  - **Context:** Nutzerbericht.
  - **Change:** Keine; offene Frage.
  - **Why:** V1 konnte das Gerät nicht sehen.
  - **Hypothesis:** Am Gerät lehnt Chrome die Clipboard-API ab (Seite ohne Fokus) oder der
    Tipp verfehlt das 17-px-Wort.
  - **Expected (before the test):** Nach dem Rollout: „Kopieren“ zeigt „Kopiert“, auch
    neben dem Wort angetippt; falls nicht, steht der Grund an der Taste.
  - **Result:** offen — Sichtprüfung am Gerät (P000).
  - **Decision:** offen.
  - **Evidence:** —

- V5 2026-12-28
  - **Context:** E2E-Hub, Handy-Projekt, Terminal-Seite (EPIC-P128 T128.4).
  - **Change:** `copy` meldet sein Ergebnis; „Kopiert“ erst danach, sonst Fehler. „Als Text“ öffnet den Verlauf als markierbaren Text.
  - **Why:** Der Terminal-Port verwarf das Ergebnis von `copyIntoShelf`, die Seite konnte einen Fehlschlag nicht zeigen.
  - **Hypothesis:** Ein abgelehntes Kopieren blieb im Terminal unsichtbar.
  - **Expected (before the test):** Lehnen API und Rückfall ab, steht eine Fehlermeldung da und nirgends „Kopiert“; gelingt es, steht „Kopiert“ da und der Text liegt in der Zwischenablage. Umbrochene Zeilen erscheinen in „Als Text“ als eine Zeile.
  - **Result:** Bestätigt. Bei abgelehnter API und abgelehntem Rückfall steht die Fehlermeldung da und nirgends „Kopiert“; bei Erfolg liegt der Text in der Zwischenablage. 300 Zeichen lange Ausgabe erscheint als eine Zeile.
  - **Decision:** übernommen. Offen bleibt das echte Gerät (T000.85).
  - **Evidence:** `e2e/specs/terminal-eingabe.spec.ts`, `apps/pwa/test/features/terminal/use-terminal-clipboard.test.ts`
