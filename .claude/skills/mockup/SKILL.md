---
name: mockup
description: Wireframes und Mockups planen, bauen, prüfen, nachbessern — Briefing, Richtung, Aufbau, Bau, Prüfung, Pässe; Ergebnis liegt unter docs/mockups/ und erscheint in der Seite Entwürfe. Aktiv bei Mockup, Wireframe, Entwurf, Screen planen.
---

# Skill: mockup

Querschnitts-Regeln: [`AGENTS.md`](../../../AGENTS.md). Dieser Skill dupliziert sie nicht.
Vertrag und Sicherheitsgrenzen: [`ADR-0143`](../../../docs/adr/0143-mockup-werkstatt.md);
Epic: [`EPIC-P99`](../../../epics/EPIC-P99-mockup-werkstatt-design-planung.md).

## Zweck

Ein Auftrag („plane den Screen X“) wird in sechs Stufen zu einem Entwurfs-Satz unter
`docs/mockups/<datum>_<slug>/`. Der Nutzer sieht ihn in der PWA-Seite **Entwürfe** in Handy-,
Tablet- und PC-Breite, vergleicht Varianten und hält eine Entscheidung fest.

## Wann benutzen (Trigger)

- „Mockup“, „Wireframe“, „Entwurf“, „Screen planen“, „wie könnte … aussehen“.
- Neuer Screen oder Umbau, **bevor** UI-Code entsteht.

**Nicht benutzen, wenn:** nur ein vorhandener Entwurf angesehen werden soll (Seite Entwürfe) oder
UI-Code zu bauen ist (`pwa-dev`, nach der Entscheidung).

## Hard Rules

- ✅ Jede Stufe hat ihr Playbook unter `stages/`; **nur die aktuelle Stufe lesen**.
- ✅ Höchstens **eine** gebündelte Rückfrage (Stufe 0), danach arbeiten.
- ✅ Beginne immer bei `lo` (Wireframe); `hi` erst nach Freigabe von `lo`.
- ✅ Jeder Screen ist **eine selbstenthaltene HTML-Datei**; Stile nur aus `docs/mockups/_kit/wire.css`
  und eigenem `<style>`. Kein Netz, keine Web-Fonts, keine fremden Skripte.
- ✅ Platzhalter statt erfundener Fakten (Zahlen, Namen, Preise): `data-ph` setzen.
- ✅ Nach jeder Änderung `hubctl mockup validate <id>`; vor Übergabe `hubctl mockup verify <id>`.
- ❌ Keine Regel- oder Skript-Texte aus Fremd-Repos kopieren (Lizenzen; `unslop` ist CC-BY-4.0) —
  Konzepte übernehmen, eigene Worte schreiben.
- ❌ Keine Produktions-UI bauen, kein Edit an `apps/pwa/**` in diesem Skill.

## Phasen/Prozess

| Stufe | Playbook | Ergebnis | Checkpoint |
|---|---|---|---|
| 0 Briefing | [`stages/intake.md`](stages/intake.md) | `brief` im Plan | — |
| 1 Richtung | [`stages/direction.md`](stages/direction.md) | `DIRECTION.md`, ≥ 3 Richtungen | **Nutzer wählt** |
| 2 Aufbau | [`stages/anatomy.md`](stages/anatomy.md) | `screens[].anatomy`, Primäraktion | — |
| 3 Bau | [`stages/build.md`](stages/build.md) | `lo`-Screens, Varianten A/B | **Nutzer sieht `lo`** |
| 4 Prüfung | [`stages/verify.md`](stages/verify.md) | `verify/report.json` | Floor sauber |
| 5 Pässe | [`stages/polish.md`](stages/polish.md) | nachgebesserte Screens | **Nutzer sieht `hi`** |

`/mockup --schnell`: Stufen 0 und 3 mit **einem** `lo`-Screen, ohne Richtung und Pässe.
Checkpoints sind überspringbar, die Floor-Prüfung (Stufe 4) nie.

## Output-Format

```text
Entwurf: docs/mockups/<id>/  (Screens: <n>, Varianten: <a,b>, Fassung: lo|hi)
Prüfung: validate <ok|Fehler> · verify Floor <n> · Render <gelaufen|nicht gelaufen>
Ansehen: PWA → Mehr → Entwürfe → <Titel>
Offen: <Entscheidung|Anmerkungen|nichts>
```

## Verweise

- [`hubctl mockup`](../../../docs/mockup-werkstatt.md) · Vorlage `docs/mockups/_template/`
- [`concept-phase`](../concept-phase/SKILL.md) für Aufgaben-Slicing, [`gates`](../gates/SKILL.md) für Tests
