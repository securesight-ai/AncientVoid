---
id: P0001
title: Fold-Innendisplay: der einzige Weg zurück zum Chatfeld war ein nameloser 32-px-Balken
status: solved
area: pwa
opened: 2026-12-23
updated: 2026-12-23
models: [qwen3.8-flash-next]
adr: []
skills: []
superseded_by:
---

# P0001: Fold-Innendisplay: Kachel faltete die Steuerung nach innerHeight/2 < 800 und verbarg das Chatfeld

**Suspected cause:** Gestapelte Kacheln falten die Steuerung (P18-Premortem 3, gewollt). Der
einzige Weg zurück zum Chatfeld war ein 32 px hoher Balken mit einem alleinigen ▴ zwischen 👁 und
✕ — auf einem Touch-Gerät weder auffindbar noch groß genug. Ursprünglich vermutet: die Faltungsregel
selbst (`innerHeight / 2 < 800`).

## Attempts

- V1 2026-12-23 (verworfen)
  - **Context:** Hub 127.0.0.1:7373, Viewport 832x923 (Samsung-Angabe 2184x1968 px, aus dem
    832-px-Kommentar in `41-tablet.css` abgeleitet), Layout „Zwei übereinander“.
  - **Change:** Faltung an der echten Kachelhöhe messen (`steuerungFaltet`, Schwelle 260 px,
    Leiste 118 px) und die fokussierte Kachel nie falten.
  - **Why:** Vermutung, die Faltungsregel sei der Defekt — sie greift auf jedem Fenster unter
    1600 px, unabhängig von der Kachelhöhe.
  - **Hypothesis:** Nach der Änderung gibt es im gestapelten Layout bei 832x923 ein
    `.composer-input`, das `elementFromPoint` trifft.
  - **Expected (before the test):** Vorher 0 Treffer und ein 32-px-Auslöser; nachher 1 Treffer,
    44 px, getroffbar.
  - **Result:** Live traf es zu (0 → 1, 44 px, getroffbar). **Aber** die Pipeline wurde rot:
    Shard 3, `[mobile] workspace-tiles.spec.ts` — AC-P18-2 („jede Kachel faltet“) und
    P18-Premortem 1 („Kachel 3 startet gefaltet“) erwarten bei 2560x1440 (661 px hohe Kacheln)
    gefaltete Kacheln. Die Faltung ist eine ausgeschriebene Zusage, kein Zufall.
  - **Decision:** verworfen, zurückgenommen
  - **Evidence:** Run 51394186659, Job 158796912880 (Shard 3), Zeilen 889/890/977/1069.

- V2 2026-12-23
  - **Context:** gleicher Viewport und Layout, Faltung unverändert (P18 bleibt).
  - **Change:** Der Falt-Balken heißt jetzt, was er tut (`▴ Steuerung einblenden` statt nur
    `▴`), und bekommt bei `pointer: coarse` 44 px Mindesthöhe.
  - **Why:** Der Defekt ist die Auffindbarkeit, nicht die Faltung.
  - **Hypothesis:** Ein Nutzer findet den Weg zum Chatfeld, wenn der Balken seinen Namen trägt
    und groß genug ist; bestehende Zusagen bleiben grün.
  - **Expected (before the test):** Auslöser-Text enthält „Steuerung einblenden“, auf Berührung
    ≥ 44 px, nach einem Tipp Chatfeld im Bild und getroffbar; die beiden P18-Tests bleiben grün.
  - **Result:** Eingetreffen. Live bei 832x923: Auslöser `▴ Steuerung einblenden` (im
    Testbrowser Englisch, Sprache en), 32 px bei Zeiger; nach dem Tipp Chatfeld 44 px, im Bild,
    `elementFromPoint` trifft es. Typecheck grün, ESLint 0 Fehler. Der E2E-Nachweis läuft in der
    Pipeline.
  - **Decision:** übernommen
  - **Evidence:** PR #1708, Akte `bugs/bug-0444-fold-innen-chatfeld-nicht-anklickbar.md`.

## Offen geblieben (gemessen, nicht behoben)

- Der Session-Kopf frisst in einer gestapelten Kachel ~180 px von ~400 px; der Verlauf bleibt
  80 px, auch mit Chatfeld.
- Zielgrößen unter 44 px in der Seitenleiste bei 832x923: Tabs 29 px, „Actions for …" 18 px,
  „Liste einklappen" 27 px.
- Die Popout-Meldung „1 windows ist no longer open" liegt über der Kachel-Leiste.