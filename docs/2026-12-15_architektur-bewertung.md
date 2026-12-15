# Architektur-Bewertung AncientVoid nach EPIC-P112 — 2026-12-15

**Art:** referenz · Methode 3.10 aus [EPIC-P112](../epics/EPIC-P112-architektur-note-1.md); Maßstab und Fragen Q1–Q5 wie in der
[Neubewertung vom 04.12.](2026-12-04_architektur-neubewertung.md) und der [Bewertung vom 11.12.](2026-12-11_architektur-bewertung-p106.md).
Geprüft ist main `cb50fc5db` (nach #1258). Gemessen mit `check:architektur -- --status`, `find`/`wc` und dem
[Messlauf vom 15.12.](messlauf/2026-12-15-p112-t112-abschluss-k1-k2-k7-k8.md). Die Note vergibt dieses Dokument
nicht; es sagt, welche Kriterien des Epics erfüllt sind und welche Vorbehalte bleiben.

## Bewertung gegen die Anforderung

| | Anforderung | Stand | Erfüllt |
|---|---|---|---|
| Q1 | Frontend und Backend getrennt | `check:arch` ohne Verstoß (`pwa-no-hub-internals`); PWA spricht nur HTTP und WS | **ja** |
| Q2 | Backend in Features | N1–N5, N8, N9 = 0; `packages/core` und `route-context.ts` gelöscht; 54 Hub-Features, 67.115 von 69.202 Feature-Zeilen in Schichtordnern, der Rest sind die Türen (`index.ts`, 2.087 Z.) | **ja** |
| Q3 | Frontend in Features | N13 = 0, N17 = 0, PWA-Anteil von N15 = 0; 41 PWA-Features, `shared/` hält 2.577 Z. mit Eigentümer | **ja** |
| Q4 | Vier Schichten je Feature | N6, N7, N10, N11, N12, N14 = 0; N15 (Hub) = 0. PWA: 34 von 41 Features mit allen vier Schichtordnern, 7 mit drei; Hub: 18 von 54 mit vier, 31 mit drei, 5 mit zwei. Ein Feature ohne `domain/` oder `presentation/` hat die Schicht nicht — der Maßstab verlangt keine leeren Ordner | **ja** (nach Epic-Maßstab) |
| Q5 | Verstöße technisch ausgeschlossen | N15 und N16 gelöscht: keine Baseline-Datei existiert, `check:arch-ratchet` meldet jede neue; 18 Regeln mit `severity: "error"`, keine `warn`; `check:architektur-note1` läuft in `verify`, `gate` und im Gate je Aufgabe | **ja** |

## Messwerte

`check:architektur -- --status`: N1–N17, N19, N20 = 0; N18 (Tests nie weniger): 642 Dateien, 4.390 Tests, 13.527 `expect`.

| Schicht | Hub (Z.) | PWA (Z.) |
|---|---:|---:|
| domain | 8.156 | 7.399 |
| application | 32.045 | 8.719 |
| infrastructure | 16.370 | 4.720 |
| presentation | 10.544 | 32.103 |
| Türen und Texte an `features/<f>/` | 2.087 | 7.186 |

Größte Datei in einer Schicht: 399 Z. (Limit 400 `.ts`, 300 `.tsx`); größte Composition-Datei 147 Z. (Limit 150).
`.max-lines-exceptions.json`, `eslint-suppressions.json` und `.dependency-cruiser-known-violations.json` sind gelöscht
(11.12.: 455 bekannte Verstöße, 90 max-lines-Ausnahmen).

Messlatten (Messlauf 15.12., Host-Load 22–30): K1 p95 35 ms (≤ 100), K2 p95 39 ms und 0 von 1.812 Frames über 200 ms,
K7 `recovery_ms` max ≤ 156 ms, ready p95 1.452–2.417 ms in drei Läufen (≤ 2.000), K8 570 ev/s ohne Verlust (≥ 500).

## Was bleibt (Vorbehalte)

- **K7:** einer von drei Läufen lag mit ready p95 2.417 ms über der Toleranz (Last); die beiden anderen bei 1.45 s. Nicht auf
  Ursache untersucht.
- **K2:** Kurzlauf (60 s) bei hoher Last, mit geändertem Messpunkt (Emit-Stempel des Hubs). Der Vergleichslauf gegen
  `1088bbeb` auf ruhigem Host (T112.117) fehlt; deshalb ist T112.117 nicht abgehakt.
- **Verhalten:** abgeschaltete Dienste (Push, Desktop, Medien, Player, Anhänge, TTS) antworten jetzt 501 statt 404
  (T112.116). Das ist gewollt, aber eine sichtbare Änderung an Routen.
- **Messgrenze:** N-Werte messen Struktur, nicht Qualität; die Schichtordner sagen nicht, ob ein Schnitt fachlich gut ist.

## Einschätzung (nicht die Note)

Nach dem Maßstab von EPIC-P112 §3.10 sind Q1–Q5 erfüllt und K1, K2, K8 in der Toleranz; K7 ist es in zwei von drei Läufen.
Strukturell ist das Ziel erreicht und durch Prüfskripte ohne Ausnahmeliste gesichert. Ob das Note 1 ist, entscheidet, wie die
beiden Vorbehalte (K7-Ausreißer, fehlender ruhiger K2-Vergleich) gewertet werden — das ist Kais bzw. des Eigentümers Urteil.
