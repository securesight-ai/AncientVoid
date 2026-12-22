# EPIC-P122: Modell-Katalog mit Versionen und Effort-Stufen

**Status:** offen · **Phase:** P122 · **Dauer:** 3–4 Agenten-Tage (grobe Schätzung) · **Abhängigkeit:** EPIC-P117 (Modellwahl pro Nachricht, ADR-0155) grün; ADR-0158 vorgeschlagen.

## 1. Ziel

Neue Modelle (heute Opus 5.6, Sonnet 5.6) sind im Dropdown wählbar, und die Denktiefe (`--effort`) lässt sich je Session und je Nachricht einstellen — ohne Code-Änderung bei jedem neuen Modell, soweit der Katalog es hergibt.

## 2. Scope (In / Out)

**In:** feste Versionen im Claude-Katalog; Feld `efforts`/`defaultEffort` in `ModelOption`; `effort` in Start und Einmalwahl; `--effort` im Claude-Adapter; Auswahl in der PWA (Neustart-Dialog, Session-Composer, Loop-`ModelSelect`).

**Out:** Effort für Codex/Copilot/ACP (nur wenn der Anbieter Stufen hat); automatisches Wählen der Stufe; Kostenanzeige je Stufe.

## 3. Design-Details

Siehe [ADR-0158](../docs/adr/0158-modell-katalog-mit-versionen-und-effort-stufen.md). Kern: Effort ist ein eigenes Feld, der Hub validiert gegen den Katalog, das Journal hält die Wahl fest, fehlende Wahl lässt `--effort` weg.

## 4. Aufgaben (Checkliste)

- [ ] T122.1 Claude-Katalog mit festen Versionen (PR #1676, offen bis zum Merge)
- [ ] T122.2 Contracts: `ModelOption.efforts`, `defaultEffort`, `effort` in `SessionSpec` und Einmalwahl (+ Schema-Test)
- [ ] T122.3 Claude-Adapter: Stufentabelle je Modell, `--effort` im Spawn, Test „ohne Wahl kein Flag“
- [ ] T122.4 Hub: Validierung gegen den Katalog, `effort` im Session-Meta und in `session.turn_model`
- [ ] T122.5 PWA: Stufenwahl neben dem Modell, nur wenn der Katalog Stufen nennt
- [ ] T122.6 E2E-Spec: Modell und Stufe wählen, gelaufene Wahl sichtbar
- [ ] T122.7 Doku: ADR-0158 auf „angenommen“, `docs/` Modellwahl-Abschnitt, Pflegehinweis für neue Modelle

## 5. Acceptance Criteria

- **AC-P122-1:** Wenn Claude Code ein neues Modell einführt, dann muss der Katalog es nach einem Eintrag in der Adapter-Tabelle und ohne Hub-Änderung anbieten (← PM122-1). Beweis: Adapter-Test.
- **AC-P122-2:** Wenn für ein Modell keine Stufe gewählt ist, dann muss der Spawn ohne `--effort` laufen (← PM122-2). Beweis: Adapter-Test.
- **AC-P122-3:** Wenn eine Stufe gewählt wird, die der Katalog für das Modell nicht nennt, dann muss der Hub sie ablehnen und nichts starten (← PM122-3). Beweis: Hub-Test.
- **AC-P122-4:** Wenn ein Modell keine Stufen kennt, dann zeigt die PWA keine Auswahl. Beweis: PWA-Test.
- **AC-P122-5:** Die gewählte Stufe steht im Journal. Beweis: Hub-Test auf `session.turn_model`.

## 6. Premortem

1. **PM122-1 Tabelle veraltet:** Ein neues Modell fehlt im Dropdown. ⇒ Pflegehinweis (T122.7), Retro-Punkt; später Abruf aus dem CLI-Katalog.
2. **PM122-2 Falscher Standard:** Wir setzen eine Stufe, die der Nutzer nie gewählt hat. ⇒ Ohne Wahl kein Flag.
3. **PM122-3 Stufe nicht unterstützt:** Die CLI bricht beim Start mit Exit 1 ab. ⇒ Validierung im Hub vor dem Spawn.
4. Planungsunsicherheit, kein Störfall: Ob `--effort` bei `--resume` gilt oder erneut gesetzt werden muss — in T122.3 live messen.

## 7. Definition of Done

Alle AC erfüllt; `npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün; die Stufenwahl hat eine Spec in `e2e/specs/`; die Auswahl ist in der PWA erreichbar; ADR-0158 auf „angenommen“.
