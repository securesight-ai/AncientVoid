# EPIC-P100 — Session-Nebenstatus: Sub-Agents, Background-Task, Cron

**Status:** abgeschlossen 21.12.2026 (beauftragt 03.12.2026); Geräteabnahme liegt als Menschenabnahme in EPIC-000 (T000.54) · **Phase:** P100 · **Dauer:** 1–2 Agenten-Wochen · **Abhängigkeit:** keine blockierende (Quer-Epic); baut auf Session-Karten/StatusDot (P43), Activity-Register ([ADR-0074](../docs/adr/0074-session-activity.md) / [ADR-0076](../docs/adr/0076-activity-report.md), `hubctl activity`) und Automationen (P41) auf. P30/P31 bleiben On hold. · **Tracker:** [#723](https://github.com/securesight-ai/AncientVoid/issues/723).

Quelle: Nutzerauftrag 03.12.2026 — Session-Karten zeigen „bereit“, obwohl
Hintergrundprozesse für die Wiederaufnahme laufen oder Cronjobs für spätere
Validierung geplant sind. Es braucht drei weitere Statusmeldungen mit eigener
Farbe sowie eine einklappbare Sektion, wenn sich solche Stories häufen.

## 1. Ziel

Wer eine Session-Karte liest, soll **sofort** sehen, ob neben dem Hauptstatus
(arbeitet / bereit / pausiert …) noch parallele Arbeit hängt:

1. **Sub-Agents** — Kind-Agenten / Subagent-Läufe zur Session.
2. **Background Task** — registrierte Hintergrundjobs (`hubctl activity … run`,
   Activity-Register `kind: job|tool` mit `running`).
3. **Cron** — geplante Automationen/Zeitpläne, die diese Session oder ihr
   Projekt betreffen (nächster Lauf oder laufende Automation).

Jede der drei Meldungen hat eine **eigene Farbe** (und Form/Bewegung wie bei
StatusDot, damit Zustand ohne Farbe lesbar bleibt — P43). Häufen sich Einträge,
öffnet eine **einklappbare Sektion** die Stories (Titel, Art, seit wann / nächster
Termin), ohne die Kartenliste zu sprengen.

## 2. Scope (In / Out)

**In**

- Contracts: öffentlicher, stabiler Nebenstatus am Session-Record bzw. als
  abgeleitete Projektion (ADR nötig, wenn der Session-Vertrag wächst).
- Hub: Aggregation aus Activity-Register, Subagent-Verknüpfung
  (`parentSessionId` / identity) und Automationen; Fail loud, wenn eine Quelle
  fehlt oder inkonsistent ist.
- PWA: Karten + Detail — drei farbige Neben-Status (Dot/Badge + Label);
  einklappbare Sektion „Nebenläufe“ / Stories; i18n de/en.
- E2E-Spec für Karte mit Background-Task und aufgeklappter Sektion.
- Geräteabnahme nach P000.

**Out**

- Umbau des Haupt-`SessionStatus` (working/idle/…) — Nebenstatus **ergänzt**,
  ersetzt nicht „bereit“.
- Neues Job-System jenseits von Activity/Automationen — vorhandene Quellen
  verdrahten.
- Push/Notification-Pflicht für jeden Nebenstatus (kann später folgen).
- Dark-Factory-/Fabric-Orchestrierung (P91/P96) umbauen.

## 3. Design-Details

### 3.1 Drei Nebenstatus (Farbe + Semantik)

| ID | Label (de) | Quelle (Ist) | Wann aktiv |
|---|---|---|---|
| `subagents` | Sub-Agents | Sessions mit `parentSessionId` / Activity `kind: agent` running | ≥ 1 laufender Subagent |
| `background` | Background Task | Activity `kind: job` oder `tool` mit `state: running` (TTL/Heartbeat ADR-0074/0076) | ≥ 1 laufender Job |
| `cron` | Cron | Automationen (P41), die Session/Projekt referenzieren — geplant oder gerade laufend | nächster Termin in der Zukunft **oder** Lauf `running` |

Farben: drei neue CSS-Tokens im bestehenden Status-Designsystem (nicht die
Arbeits-/Fehler-/Freigabe-Farben wiederverwenden). Form und ggf. Bewegung wie
`StatusDot` (P43): Zustand bleibt ohne Farbe unterscheidbar.

Priorität auf der Karte, wenn mehrere gleichzeitig: `background` >
`subagents` > `cron` (laufende Arbeit vor Plan). Alle aktiven Arten bleiben
als Marken sichtbar, nicht nur die höchste.

### 3.2 Beziehung zu „bereit“

`idle` / Display „bereit“ bleibt wahr, wenn der **Hauptzug** nichts tut.
Nebenstatus sind **zusätzliche** Signale. Beispiel: Session idle, aber
`hubctl activity … run` meldet Heartbeats → Karte: „bereit“ + Badge
„Background Task“.

### 3.3 Einklappbare Sektion

- In Session-Detail (und auf Wunsch kompakt in der Karte ab N ≥ 2 Einträgen):
  Sektion „Nebenläufe“ / gleichwertiger i18n-Schlüssel.
- Default: zugeklappt, wenn > 1 Story; eine einzelne Story darf inline bleiben.
- Zeile je Story: Art-Icon/Farbe, Kurzlabel, relative Zeit bzw. nächster Cron,
  Link/Aktion nur wenn schon vorhanden (kein neuer Workflow).
- Leere Sektion wird nicht gerendert.

### 3.4 Vertrag und K7

- Ableitung aus JSONL/Activity/Automationen rekonstruierbar (K7).
- Payloads klein halten; Listen von Stories bei Bedarf über bestehenden
  Blob-/Paging-Pfad (K5).
- Unbekannte Activity-Arten: sichtbar, nicht still droppen (Fail loud).

## 4. Aufgaben (Checkliste T100.m)

- [x] **T100.1** ADR: Nebenstatus-Projektion (Felder, Quellen, TTL, Farben- Beleg: https://github.com/securesight-ai/AncientVoid/pull/1543 @1ee0123935f06ce22c507dd6cac543351883edf1
  Tokens); Contracts-first; ADR-Index. Messlatte: Contracts-first.
- [x] **T100.2** Contracts + Core: Typen/Aggregation; Unit-Tests rot-dann-grün Beleg: https://github.com/securesight-ai/AncientVoid/pull/1543 @1ee0123935f06ce22c507dd6cac543351883edf1
  (Subagent, Background running/expired, Cron geplant/laufend, Kombi).
- [x] **T100.3** Hub-API: Nebenstatus in Session-Liste/Detail bzw. schlanker Beleg: https://github.com/securesight-ai/AncientVoid/pull/1545 @59d1e9ed36863902c25b9d02b1a75fdd2e5b320c
  Endpoint; Recovery nach Neustart (K7).
- [x] **T100.4** PWA: drei farbige Neben-Status an Karte und Kopf; Tokens; Beleg: https://github.com/securesight-ai/AncientVoid/pull/1547 @e068b980e2cc0fba42aba693771f780b326b3d6b
  i18n; nicht „bereit“ ersetzen.
- [x] **T100.5** PWA: einklappbare Sektion Stories; E2E-Spec Beleg: https://github.com/securesight-ai/AncientVoid/pull/1547 @e068b980e2cc0fba42aba693771f780b326b3d6b
  `e2e/specs/session-side-status.spec.ts` (rot-dann-grün).
- [x] **T100.6** `docs/funktionsinventar.md` + Kurznotiz Einstellungen/Guide Beleg: https://github.com/securesight-ai/AncientVoid/pull/1547 @e068b980e2cc0fba42aba693771f780b326b3d6b
  falls nötig; Epic-Abschluss. Geräteabnahme → [T000.54](EPIC-000-testsuite-fuer-menschen.md).

## 5. Acceptance Criteria (AC-P100-k)

- **AC-P100-1:** Session mit laufendem Activity-Job zeigt Nebenstatus
  „Background Task“ mit eigener Farbe, auch wenn Hauptstatus `idle` ist.
- **AC-P100-2:** Session mit laufendem Subagent zeigt „Sub-Agents“; ohne
  laufenden Subagent verschwindet der Badge.
- **AC-P100-3:** Session/Projekt mit fälligem oder laufendem Cron zeigt „Cron“.
- **AC-P100-4:** ≥ 2 Stories → einklappbare Sektion; Aufklappen listet Labels
  und Zeiten; Spec grün.
- **AC-P100-5:** Abgelaufene Activity (kein Heartbeat) gilt nicht als laufend
  (TTL wie ADR-0074); Test belegt das.
- **AC-P100-6:** Ohne Farbe (Simulation/forced colors) bleiben die drei Arten
  über Form/Label unterscheidbar (P43-Disziplin).


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P100-7:** Wenn „Bereit“ wird abgeschafft oder umgefärbt — Nebenstatus sind Add-ons; Hauptstatus-Semantik bleibt; Tests für idle+background, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM100-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P100-8:** Wenn Verwechselbare Farben — eigene Tokens; Kontrast prüfen; Form/Motion Pflicht (AC-P100-6), dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM100-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P100-9:** Wenn Kartenflut durch viele Jobs — Sektion zugeklappt; Karte zeigt max. die drei Art-Badges, nicht jede Story, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM100-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P100-10:** Wenn Stale Background nach abgebrochenem Job — TTL/Heartbeat unverändert durchsetzen; fail loud bei inkonsistentem Register, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM100-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P100-11:** Wenn Cron ohne Session-Bezug rauscht rein — nur Automationen mit klarem Session- oder Projektbezug; sonst nicht anzeigen, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM100-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

## 6. Premortem (Failure-Modi + Mitigation)

1. **PM100-1 „Bereit“ wird abgeschafft oder umgefärbt** — Nebenstatus sind Add-ons;
   Hauptstatus-Semantik bleibt; Tests für idle+background.
2. **PM100-2 Verwechselbare Farben** — eigene Tokens; Kontrast prüfen; Form/Motion
   Pflicht (AC-P100-6).
3. **PM100-3 Kartenflut durch viele Jobs** — Sektion zugeklappt; Karte zeigt max. die
   drei Art-Badges, nicht jede Story.
4. **PM100-4 Stale Background nach abgebrochenem Job** — TTL/Heartbeat unverändert
   durchsetzen; fail loud bei inkonsistentem Register.
5. **PM100-5 Cron ohne Session-Bezug rauscht rein** — nur Automationen mit klarem
   Session- oder Projektbezug; sonst nicht anzeigen.

## 7. Definition of Done

Alle T100.* und AC-P100-* mit Evidenz. Gezielte Tests (rot-dann-grün, Spec-
Name), Lint und Typecheck grün; lokale Gates und GitHub `verify` auf dem
Abschluss-PR grün. Neue UI mit Spec in `e2e/specs/`; Eintrag
Funktionsinventar; ADR geschrieben und indexiert; Tracker mit `Fixes #`;
K5/K7/K10 wo einschlägig. Geräteabnahme nach P000 T000.54 verschoben.

## Abschluss (21.12.2026)

Belege: ADR-0157 und Projektion (PR #1543), Hub-API (PR #1545), PWA mit Sektion, E2E und Inventar (PR #1547).

| AC | Beleg |
|---|---|
| AC-P100-1, -2, -3 | `packages/contracts/test/sessions/side-status.test.ts`; `apps/hub/test/features/sessions/side-status.test.ts` |
| AC-P100-4 | `e2e/specs/session-side-status.spec.ts` (zwei Jobs → Sektion zugeklappt, aufgeklappt mit Labels) |
| AC-P100-5, -10 | `side-status.test.ts` „abgelaufener Job … Herzschlag“ (TTL-Konstante aus ADR-0074/0076) |
| AC-P100-6, -8 | `apps/pwa/test/app/tokens.test.ts` (Kontrast ≥ 4,5:1, beide Themes), Form je Art in `38-status.css`, `forced-colors`-Regel; `apps/pwa/test/features/side-marks.test.ts` |
| AC-P100-7 | `side-status.test.ts` „idle + background“: Hauptstatus bleibt, Nebenstatus kommt hinzu |
| AC-P100-9 | `side-marks.test.ts` „eine Marke je Art — nicht je Story“; Sektion ab zwei Stories zugeklappt |
| AC-P100-11 | `apps/hub/test/features/sessions/side-status.test.ts` „Cron nur mit Bezug“ |

Nicht gebaut: ein E2E mit einem echten Subagent-Lauf — `subagents` und `cron` sind auf Unit-Ebene belegt, die Spec fährt den Background-Pfad. Menschenabnahme: [T000.54](EPIC-000-testsuite-fuer-menschen.md).
