# P91 T91.8 — Eval-Serie Ralph-dark ohne/mit pstack (Vorbereitung)

**Art:** bericht · EPIC-P91 T91.8 / AC-P91-6 · **Status:** wartet auf
ausdrückliches Go und Budget (02.12.2026)

Kein Lauf. Harness, Modell und Zellen bleiben leer, bis der Auftrag die
Preise und den Prüfstand nennt.

## Arme

Gleiches Harness und Modell, `skillsAb: false` (Repo-Skills sind in beiden
Armen gleich). Unterschied nur die Loop-Config:

| Arm | Loop | `configurationFingerprint` |
|---|---|---|
| reference | `ralph-hub` `dark`, Profil `none` | `ralph-dark` |
| candidate | `ralph-hub` `dark`, Profil `pstack` (Pin 0.15.49) | `ralph-dark+pstack@0.15.49+4d5593ed7f5d978ab643800443aad3d8c131d289` |

`repoVariant` (P90) vergleicht zwei Git-Revisionen **einer Datei**. pstack
ist ein Loop-Profil, kein Repo-Skill — die Serie nutzt deshalb zwei
Fingerprints, nicht `repoVariant` (ADR-0129 §7).

## Plan (verbindlich vor Go)

- Wiederholungen: ≥ 5, gepaart (dieselbe Aufgabe in beiden Armen nacheinander).
- Korpus: die vier T91.7-Aufgaben `dark-worktree`, `finish-gate-evidence`,
  `loop-notify-status`, `loop-session-title` (Start rot / Referenz grün).
- **Primärmetrik (vorab):** Anteil bestandener Abnahmen je Arm.
- Sekundär: Tokens und Wandzeit; „kein messbarer Mehrwert bei weniger
  Tokens“ zählt nach AC-P91-6 als Grund, pstack wählbar aber aus zu lassen.
- `minimumEffect` erst mit Go setzen.

Profil `pstack` wird erst Standard, wenn dieser Bericht „verbessert“ oder
„kein Mehrwert, weniger Tokens“ ergibt.
