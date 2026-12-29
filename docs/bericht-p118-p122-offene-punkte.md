# Bericht: Offene Punkte in EPIC-P118 und EPIC-P122

**Art:** referenz

**Datum:** 29.12.2026  
**Auftrag:** Analyse der offenen Punkte in EPIC-P118 und EPIC-P122

---

## EPIC-P118 — Zustand der lokalen Modelle

### Status
**Planungsentwurf** (19.12.2026). Keine Karte umgesetzt.

### Offene Aufgaben
Alle neun Aufgaben sind unbestritten (`[ ]`):

- **T118.1** Startcheck und ADR (K5/K7, AC1)
- **T118.2** Vertrag (K5, AC6)
- **T118.3** Pool-Dienst (K7, AC2/AC3/AC4)
- **T118.4** Brücke (K5/K9, AC5/AC6)
- **T118.5** Hub (K7/K9, AC5/AC7)
- **T118.6** PWA Inferenz-Seite (K10, AC1/AC3/AC8)
- **T118.7** PWA Dock (K2, AC1/AC7)
- **T118.8** Betrieb (K9, AC3)
- **T118.9** Menschen-Abnahme (K2) → T000.79 in P000

### Abhängigkeiten
- **P117** (Multi-Modell-Sessions) ist in Umsetzung, aber T117.17–T117.19 sind noch offen.
- P118 berührt die Inferenz-Schicht und die Modellwahl im Dock aus T117.6, nicht T117.18/.19.
- P117 startete am 17.12.2026 mit außer Kraft gesetztem Gating; für P118 entscheidet die Entwicklerin, ob sie parallel läuft.

### Menschen-Abnahme
**T000.79** in EPIC-000 (Zeile 710): „P118 Lokale Modelle am Handy“ — offen.

### Empfehlung
P118 ist vollständig ungeplant und nicht begonnen. Umsetzung beginnt mit dem Go der Entwicklerin.
Die Abhängigkeit zu P117 ist geklärt (P117 T117.18/.19 betreffen P118 nicht direkt).

---

## EPIC-P122 — Modell-Katalog mit Versionen und Effort-Stufen

### Status
**Umgesetzt** am 22.12.2026 (T122.1–T122.7).

### Abgeschlossene Aufgaben
Alle sieben Aufgaben sind erledigt (`[x]`):

- **T122.1** Claude-Katalog mit festen Versionen (PR #1676)
- **T122.2** Contracts: `ModelOption.efforts`, `defaultEffort`, `effort` in `args` und `configure`, `effortChoice` (+ Vertragstest)
- **T122.3** Claude-Adapter: Stufentabelle je Modell, `--effort` im Spawn, Test „ohne Wahl kein Flag"
- **T122.4** Hub: Validierung gegen den Katalog, `effort` im Session-Record (Spalte, Migration 47) und in `session.configured`
- **T122.5** PWA: Stufenwahl neben dem Modell, nur wenn der Katalog Stufen nennt
- **T122.6** E2E-Spec: Modell und Stufe wählen, gelaufene Wahl sichtbar
- **T122.7** Doku: ADR-0158 auf „angenommen", `docs/` Modellwahl-Abschnitt, Pflegehinweis für neue Modelle

### Offene Folgepunkte (Action Items)
Drei Folgepunkte aus der Retro sind offen, aber **nicht blockierend**:

- **AI-P122-1** Resume-Verhalten von `--effort` an der echten CLI messen (siehe PM122-4)
- **AI-P122-2** Einmalwahl der Stufe je Nachricht (ADR-0155-Pfad) — nur wenn gewünscht, eigene Messung
- **AI-P122-3** Katalog bei jedem neuen Claude-Modell nachziehen (`packages/adapters/claude/src/catalog.ts`)

### Acceptance Criteria
Alle fünf AC sind erfüllt (siehe Retro-Abschnitt im Epic).

### Empfehlung
P122 ist abgeschlossen. Die drei Folgepunkte sind optionale Verbesserungen, die nicht
blockieren. AI-P122-3 ist ein laufender Pflegeprozess (Katalog bei neuen Modellen aktualisieren).

---

## Zusammenfassung

| Epic | Status | Offene Aufgaben | Blocker | Empfehlung |
|---|---|---|---|---|
| **P118** | Planungsentwurf | 9 von 9 | P117 ( indirekt) | Warten auf Go der Entwicklerin |
| **P122** | Umgesetzt | 0 | Keine | Abgeschlossen, 3 optionale Folgepunkte |

### Nächste Schritte
1. **P118:** Auf Entscheidung der Entwicklerin warten, ob P118 parallel zu P117 startet oder nach P117.
2. **P122:** Keine weiteren Schritte nötig. AI-P122-3 (Katalog-Pflege) ist ein laufender Prozess.

---

**Erstellt von:** Evo (av-evo/qwen4-35b)  
**Kontext:** Worktree `a49f0edd-241c-40a6-89c3-a1d1cc566aab`, Stand 29.12.2026