# ADR-0161 — Hintergrundläufe: Herkunft an jeder Geschichte, Ende bleibt sichtbar

Status: vorgeschlagen (EPIC-P123 T123.7, 24.12.2026; ein ADR nimmt ein Mensch an, nicht der Agent) ·
Bezug: [EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md) (AC-P123-13, AC-P123-14),
ADR-0074/0076 (Aktivitätsregister), ADR-0157 (Session-Nebenstatus), P43.

## Kontext

Der Nebenstatus (ADR-0157) zeigt laufende Arbeit neben dem Hauptstatus. Am Code von `main c70dd285a`
gelesen (EPIC-P123 §3 „Hintergrundläufe: was fehlt“):

1. **Die Herkunft fehlt.** Das Register kennt zwei Meldewege: den Adapter (erster Weg) und
   `hubctl activity` (zweiter Weg, ADR-0074). Die Projektion `deriveSideStatus` unterscheidet sie nicht —
   eine Karte sagt nicht, ob der Harness die Arbeit meldete oder der Agent selbst.
2. **Das Ende verschwindet spurlos.** Ein Ende fällt aus dem Register (`session.activity_end`), die Karte
   verliert die Marke. Sichtbar wird nur das Ende des letzten Jobs als Zugende (`closeIfLast`); ob ein
   Lauf erfolgreich war, wie lange er lief und wie er hieß, steht nirgends. Bei mehreren Läufen geht
   jedes Ergebnis vor dem des letzten verloren (Befund 2 aus T123.1).
3. **Namen sind Rohtext** bis 160 Zeichen — Befehlszeile, Beschreibung oder Job-ID, auch mehrzeilig.

## Entscheidung

**Vertrag (additiv, `@ancientvoid/contracts`, `sessions/side-status.ts`).**

1. Jede Geschichte trägt ihre Herkunft: `SideStatusStory.origin` ist `harness` oder `agent`, Vorgabe
   `harness`. Ein Registereintrag mit Quelle `external` (gemeldet über `hubctl activity`) ist `agent`;
   Adapter-Einträge, Kind-Sessions und Automationen sind `harness`. Die Herkunft sagt, wer die Arbeit
   gemeldet hat — nicht, wer sie ausführt.
2. Beendete Läufe bleiben stehen: `SideStatus.ended` ist eine Liste von `SideStatusEndedStory`
   (`id`, `kind`, `label`, `startedAt`, `endedAt`, `code`; `code` 0 = Erfolg, sonst Fehler), neuester
   zuerst, höchstens fünf. `deriveSideStatus` nimmt die Liste optional entgegen und reiht sie nach
   `endedAt` absteigend.

**Register (Hub, `features/sessions/domain/activity-register.ts`).**

3. Ende und Begin folgen zwei Regeln, im Lauf wie beim Zurückfalten aus dem Journal dieselben:
   `closeActivity` stellt ein Ende mit Art, Name und Start **vom Begin** sowie Ergebnis und Zeitpunkt
   vom Ende ans Listenende (höchstens fünf, das älteste fällt weg); `beginActivity` leert die Liste,
   wenn ein neuer Nebenlauf beginnt. Mehrere Ergebnisse entstehen nur aus Arbeit, die zugleich offen war.
4. Werkzeugarbeit des Zuges (Werkzeug-Ids, `tool` ohne externe Quelle) ist kein Nebenlauf — dieselbe
   Regel wie in der Projektion (`isSideStatusActivity`): sie hinterlässt keine Ende-Geschichte und leert
   die Liste nicht.
5. Der Zeitpunkt reist im Ereignis: `session.activity_end` trägt `endedAt`. Alle vier Endewege
   (Aktivitätsbericht, `endActivity`, verwaisste Werkzeugaufrufe, Reset beim Wieder-Öffnen) gehen durch
   `closeActivity`. Journale von vor diesem ADR tragen den Zeitpunkt nur am Ereignis; die Faltung nimmt
   ihn dort.

**Anzeige (PWA).**

6. Die Karte zeigt laufende Nebenläufe mit Zahl (an der Marke), Name und Laufzeit; Projekt- und
   Host-Karte fassen ihre Sessions zusammen und sagen selbst „arbeitet“ (sie haben keinen
   Zustandspunkt); die Handy-Karte trägt dieselbe Marke.
7. Der Name eines Laufs ist seine erste Zeile, höchstens 60 Zeichen; der ganze Text steht im Tooltip.
8. Die Herkunft steht an der Marke als Kürzel (H, A, H·A) mit Attribut `data-origin` und Wort im
   Tooltip — nicht nur als Farbe (P43). Beendete Läufe sind je eine Marke mit Ergebniszeichen, Name und
   Dauer (`data-result` = `ok` oder `failed`, voller bzw. offener Kreis) an der Karte der Session, nicht
   an der Gruppenkarte.

## Folgen

- `SideStatus` bleibt ein abgeleitetes Lesemodell: nichts wird gespeichert. Die Ende-Geschichten
  entstehen im Lauf aus dem Register und nach einem Neustart aus dem Journal (K7);
  `foldActivityRegister` falten offene Arbeit und Ende-Geschichten in einem Durchgang.
- Die Listenzeile bleibt klein (K5): höchstens fünf Ende-Geschichten je Session, Name höchstens
  200 Zeichen; die Liste `/api/sessions` und die Detailroute liefern sie über `sideStatus`.
- Beendete Läufe stehen nur an geladenen Sessions. Eine beendete Session (`stopped`) lädt der Hub
  beim Öffnen ohne Journal (`openStopped`); ihre Ende-Geschichten erscheinen dann nicht mehr — dieselbe
  Grenze wie heute für offene Arbeit.
- Ein fehlgeschlagener Lauf bleibt auch dann sichtbar, wenn der Session-Zustand schon `error` sagt;
  die Karte zeigt das Ergebnis, bis ein neuer Lauf beginnt. Ein neuer Zug allein (Werkzeugarbeit) räumt
  es nicht weg.
- Ältere Hubs senden `origin` und `ended` nicht: der Vertrag liefert die Vorgaben (`harness`, leer),
  die PWA rendert ohne Ende-Marken.
- Tests: `packages/contracts/test/sessions/side-status.test.ts` (Herkunft, Reihung, Obergrenze,
  Schema), `apps/hub/test/features/sessions/activity-ended.test.ts` (Register und Neustart),
  `apps/hub/test/features/sessions/side-status.test.ts` (Weitergabe an Liste und Detail),
  `apps/pwa/test/features/side-marks.test.ts`, `apps/pwa/test/features/overview/side-runs.test.ts`,
  `apps/pwa/test/features/overview/side-views.test.ts`, `apps/pwa/test/app/windows/phone-card.test.ts`,
  `e2e/specs/session-side-status.spec.ts` (AC-P123-13), `e2e/specs/session-robustheit.spec.ts`
  (AC-P123-14).
