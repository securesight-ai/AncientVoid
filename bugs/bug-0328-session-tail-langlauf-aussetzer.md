---
id: BUG-0328
slug: session-tail-langlauf-aussetzer
status: open
severity: S3
area: pwa
instance: dev
commit: "53e3ee63"
forge: "https://github.com/securesight-ai/AncientVoid/issues/645"
epic: "EPIC-P61 (§8, abgeschlossener Vorher-/Nachher-Vergleich; Aussetzer bestanden schon vor P61)"
created: 2026-12-01
reporter: Agent (Messläufe 23./25.11.2026)
---

# BUG-0328 — Session-Tail-Langlauf: sporadische Aussetzer über der 200-ms-Grenze

## Gesehen

Bei 30 Events/s über mehrminütige Messfenster überschreiten einzelne
Events die 200-ms-Grenze (Event-Zeitstempel bis DOM-Frame) — sporadisch,
nach Minuten ohne Auffälligkeit. Der p95 bleibt unverändert bei ~34 ms;
einzelne Ausreißer erreichen 252–815 ms. Der Effekt ist **nicht** die
i18n-Umstellung: er trat im Vorher-Stand genauso auf.

## Erwartet

K2 (PRD §9): flüssig bei 30 Events/s; Ausreißer über der Grenze gehören
nicht in den Langlauf, und die Ursache soll belegbar sein, bevor die Grenze
als „ok“ gilt.

## Repro

Voraussetzung: lokaler Hub mit Dummy-Adapter (kein LLM), frischer PWA-Bau,
Chromium Headless auf der Messmaschine, deutsches Fixture, Desktop-Projekt.

1. `npx --no-install playwright test e2e/specs/appearance-presets.spec.ts --project=desktop --grep '30 Events/s' --workers=1`
   — p95 wie erwartet ~33–34 ms, Frame-Abstand ~16,8 ms.
2. Dieselbe Messung über 30-Sekunden-Messfenster (erweiterter Langlauf,
   Grenze 200 ms, wie am 25.11.2026 gefahren): bricht sporadisch ab.

**Ergebnis nach Schritt 2:** Vorher-Stand `f50fa3a8` brach im ersten Fenster
bei 252 ms ab; der Nachher-Stand `53e3ee63` im sechzehnten Fenster bei
306 ms — p95 weiter 34 ms. Ein instrumentierter Lauf (nur neue DOM-Knoten,
WebSocket-Empfang und Long-Tasks) überschritt im elften Fenster bei 20
beobachteten Events die Grenze: 278 ms zwischen Event und
WebSocket-Callback, danach 61 ms bis zum DOM; Chromium meldete eine Folge
langer Aufgaben mit 51–131 ms. Ein Chromium-CPU-Profil über zehn Minuten
zeigt den größten JavaScript-Anteil beim Layout-Effekt für das automatische
Mitrollen in `apps/pwa/src/features/session/SessionTail.tsx`. Eine
Probeänderung (Mitrollen gebündelt pro Frame) machte alle fünf mobilen Fälle
in `e2e/specs/session-scroll.spec.ts` grün, erreichte im Desktop-Langlauf
aber 767 ms und wurde verworfen.

**Häufigkeit:** manchmal (in drei separaten Läufen am 25.11.2026
reproduziert, im Vorher- wie im Nachher-Stand)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (lokaler Hub mit Dummy-Adapter, kein LLM) |
| Commit | `f50fa3a8` (vor P61) und `53e3ee63` (nach P61), Stand 25.11.2026 |
| Node-Version | 26.12.0 |
| Adapter | dummy |
| Repro-Weg | PWA (Playwright Chromium Headless, Chromium 159.0.8154.6) |

## Logs

Quelle: Messläufe vom 23./25.11.2026 auf der Messmaschine (Arch Linux,
Ryzen 7 5800X); details in
[`docs/messlauf/2026-11-23-p61-session-tail-k2.md`](../docs/messlauf/2026-11-23-p61-session-tail-k2.md)
und EPIC-P61 §8.

```text
Vorher f50fa3a8: p95 33/34/34 ms, max 35 ms, Frame-Abstand 16,8 ms; Langlauf Bruch im 1. Fenster bei 252 ms
Nachher 53e3ee63: p95 32/34/33 ms, max 38 ms, Frame-Abstand 16,8 ms; Langlauf Bruch im 16. Fenster bei 306 ms
Instrumentiert: Fenster 11 — 278 ms Event→WebSocket-Callback, 61 ms bis DOM; Long-Tasks 51–131 ms
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/appearance-presets.spec.ts` (`30 Events/s`, desktop) | grün — erfasst nur drei Kurzfenster, der Ausreißer ist seltener als die Fensterzahl |
| E2E | Langlauf-Fenster (25.11.2026) | nicht im Baum — ad-hoc gefahren |

Welcher Test **müsste** ohne Fix rot sein? Ein Langlauf-Fenster (≥ 10
× 30 s) auf dem bestehenden Spec — als Slow-Liste, nicht im PR-Gate. Datei
vorgeschlagen: `e2e/specs/appearance-presets.spec.ts` (Langlauf-Variante).

## Eingrenzung

`apps/pwa/src/features/session/SessionTail.tsx` — Layout-Effekt für das
automatische Mitrollen (größter JavaScript-Anteil im CPU-Profil).
Anteil des WebSocket-Callbacks (Wartezeit auf dem Browser-Hauptthread,
im instrumentierten Lauf 278 ms) ist nicht weiter aufgeschlüsselt —
offen, wie viel davon auf den Transport entfiel.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
