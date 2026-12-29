# EPIC-P108 — Spracheingabe vom Handy starten, Aufnahme am PC (Gerätekanal und Nyx-Tap-Relais)

**Status:** offen (Nutzerauftrag 07.12.2026; Planung, kein Umsetzungsstart) · **Issue:** [#864](https://github.com/securesight-ai/AncientVoid/issues/864) · **Phase:** P108 · **Dauer:** 2–3 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** P5 (Geräte-Identität `clientId`, Schreiber-Lease) ist abgeschlossen; das Diktat der PWA kommt aus P3/P10 (Push-to-talk, ADR-0028). Startet nach P106.

Schwester-Epic: VoidWarden P18 „Tipp auf Nyx startet die Spracheingabe am PC". Dieses Epic
hier liefert die Hub-Seite (wer hört, wen erreicht der Hub) und das Verhalten der PWA am PC.

**Startcheck 07.12.2026:** keine offene PR-Folge berührt `features/voice` oder die
Client-Präsenz; #852/#854/#855 (P106) ziehen am Backend — T108.2 und T108.3 erst nach deren
Landung. Am PC bleibt Alt+N (PR #862) der manuelle Weg; dieses Epic erspart ihn.

## 1. Ziel

Ein Tipp auf Nyx im Kiosk am Handy, und die **am PC offene PWA** beginnt zuzuhören: Der Text
landet im dort fokussierten Feld — ohne dass jemand am PC den Knopf anklickt. Der Nutzer
sieht am Handy, ob der PC hört, und am PC, welches Gerät gestartet hat.
PRD G1/G2, K1, K5, K7, K9, K10.

Leitsatz: **Das Handy ist die Fernbedienung für ein Mikrofon, das am PC hängt.**

## 2. Scope (In / Out)

**In:**
- Gerätekanal (ADR): der Hub weiß, welche PWA-Clients eines Nutzers online sind (Gerät,
  Formfaktor pc/handy, zuletzt gesehen, sichtbar) und kann einem einzelnen Gerät eine
  kurze Nachricht schicken.
- Route „Spracheingabe anfordern" für ein Gerät; Antworten 202 (zugestellt), 409 (kein PC
  online), 409 (PC kann nicht — Grund kommt vom PC).
- PWA am PC: Nachricht → Diktat starten, wenn Mikrofonrecht erteilt und die Seite sichtbar
  ist; sonst Grund melden. Toast nennt das auslösende Gerät.
- Stopp vom Handy, Bestätigung „eingefügt in …" oder „nur Zwischenablage" ans Handy.
- Tastatur-Kürzel und Klick am PC bleiben unverändert.

**Out:**
- Mikrofon am Handy für ein Diktat am PC — die Aufnahme läuft immer am PC; Sprachbefehle mit
  dem Handy-Mikrofon sind VoidWarden P16.
- Senden des eingefügten Texts vom Handy (bleibt Enter am PC oder P107 „Antwort senden").
- Hintergrundaufnahme ohne offene PWA, nativer Mikrofon-Daemon am PC (P11 bleibt abgeschlossen).
- Mehrere PCs gleichzeitig: Ziel ist das zuletzt aktive PC-Gerät; Auswahl folgt nur, wenn
  die Abnahme es verlangt.

## 3. Design-Details

### 3.1 Gerätekanal

Heute spricht der Hub einen Client nur über den Sitzungs-Stream an (`connectTail`, ADR-0083)
— pro Session, nicht pro Gerät. Für „PC, hör jetzt" braucht es einen Kanal pro Gerät: die
PWA meldet beim Start und bei Fokuswechsel `hello` mit `clientId` (P5), Formfaktor und
Sichtbarkeit; der Hub hält die Liste online (K7: flüchtig, kein Zustand, der rekonstruiert
werden muss — ein Neustart heißt „niemand online", und das Handy sieht es). Die Nachricht
`voice.capture_requested` ist transitiv (kein Event, kein JSONL-Eintrag, ≤ 4 KB — K5) und
trägt `requestId` und den Namen des auslösenden Geräts.

### 3.2 Was der Browser erlaubt

`getUserMedia` verlangt beim ersten Mal eine Nutzergeste am PC. Danach — Mikrofonrecht
erteilt — startet Chromium ohne weitere Geste. Dieses Epic verlangt deshalb **einmal**
„Mikrofon erlauben" am PC (der heutige erste Klick auf den Nyx-FAB genügt); ohne Recht meldet
die PWA den Grund, und das Handy sagt „am PC einmal erlauben". Firefox mit
`media.user_media.require-gesture` wird nicht versprochen: die Abnahme listet es als
bekannte Grenze.

### 3.3 Ziel und Einfügen

Gestartet wird das Diktat über dieselbe Stelle wie Alt+N (`usePushToTalk().toggle()`), also
mit demselben Pfad (lokal oder Browser, ADR-0094), demselben Abbruch bei Mikrofonverlust
(BUG-0041) und demselben Einfügen (`pasteTranscript`): fokussiertes Feld, sonst
Zwischenablage. Eingefügt wird sichtbar; gesendet wird nichts.

### 3.4 Rechte und Grenzen

Anfordern darf nur ein Gerät desselben Nutzers (gleiches Token-Konto wie das Ziel); die
Route ist `read` mit zusätzlichem Geräteabgleich, je Gerät höchstens 6 Anfragen je Minute.
Die Nachricht trägt keinen Text und keine Session — sie ist ein Klingelsignal. Agent-Output
kann sie nicht auslösen (es gibt keinen Pfad von Ereignissen zu dieser Route).

## 4. Aufgaben

- [ ] **T108.1 — ADR Gerätekanal.** Präsenz und server-initiierte Nachricht an ein Gerät; Contract in `@ancientvoid/contracts` (`voice`), K5/K7-Grenzen. `Deps=Mensch`: ADR-Akzeptanz.
- [ ] **T108.2 — Route „Spracheingabe anfordern".** Gerät des Nutzers, Rate-Limit, Antworten 202/409 mit Grund. K9.
- [ ] **T108.3 — Präsenz.** PWA meldet Gerät, Formfaktor und Sichtbarkeit; Hub hält die Online-Liste (API und `hubctl devices`). K7.
- [ ] **T108.4 — PWA am PC.** `voice.capture_requested` → `toggle()`, wenn Recht erteilt und Seite sichtbar; sonst Grund an den Hub; Toast nennt das Gerät. K1.
- [ ] **T108.5 — Stopp und Rückmeldung.** Zweiter Tipp stoppt; Status „hört", „eingefügt in …", „nur Zwischenablage", Fehlergrund ans Handy. K1.
- [ ] **T108.6 — E2E mit zwei Clients.** Fake-Kiosk als API-Client und PC-PWA mit gesteuertem Mikrofon: Start, Einfügen, Stopp, PC offline, Recht fehlt, Tab im Hintergrund. K1, K9.
- [ ] **T108.7 — Doku.** Runbook „Mikrofon am PC einmal erlauben", known limitation Firefox, Verweis auf VoidWarden P18.

## 5. Acceptance Criteria

- **AC-P108-1:** Wenn das Handy die Spracheingabe anfordert und genau ein PC-Client online ist, dann muss die PWA am PC die Aufnahme innerhalb von 1 s (p95) starten und das auslösende Gerät anzeigen. Beweis: E2E T108.6.
- **AC-P108-2:** Wenn kein PC-Client online ist, dann muss der Hub die Anfrage mit 409 ablehnen und das Handy „PC offline" zeigen (← PM108-1). Beweis: Route-Test, E2E.
- **AC-P108-3:** Wenn dem PC das Mikrofonrecht fehlt oder sein Tab im Hintergrund liegt, dann muss am Handy der Grund stehen und am PC darf nichts aufgenommen werden (← PM108-2). Beweis: E2E.
- **AC-P108-4:** Wenn die Verbindung zum Hub bricht, während der PC aufnimmt, dann muss die Aufnahme sichtbar enden oder sich weiter vor Ort stoppen lassen, und kein Retry darf neu starten (← PM108-3). Beweis: Unit, E2E.
- **AC-P108-5:** Wenn ein Gerät eines anderen Nutzers die Anforderung stellt oder die Anfrage ein Ereignis auslösen will, dann muss der Hub ablehnen (403) bzw. es darf keinen solchen Pfad geben (← PM108-4). Beweis: Policy-Test.
- **AC-P108-6:** Wenn der Text eingefügt wurde, dann darf er nicht gesendet sein (← PM108-5). Beweis: E2E — Composer enthält den Text, kein Zug gestartet.
- **AC-P108-7 (K5):** Die Nachricht an das Gerät ist ≤ 4 KB und hinterlässt keinen Eintrag im EventStore. Beweis: Contract-Test.

## 6. Premortem

1. **PM108-1 Niemand da.** PC aus, PWA zu, Tab in einem anderen Profil. ⇒ 409 mit Grund am Handy, Präsenz ehrlich „offline" nach Hub-Neustart.
2. **PM108-2 Browser verlangt eine Geste.** Mikrofonrecht nie erteilt, Firefox streng. ⇒ einmalig erlauben, Grund zurückmelden, Grenze dokumentiert statt versprochen.
3. **PM108-3 Abbruch mitten im Satz.** Hub-Neustart, WLAN wechselt. ⇒ Aufnahme endet sichtbar (BUG-0041), Esc/Alt+N am PC wirken weiter, kein Auto-Retry.
4. **PM108-4 Fremdes Gerät hört mit.** Ein anderes Konto startet das Mikrofon. ⇒ Geräteabgleich im Token-Konto, Rate-Limit, keine Ereignis-Quelle (K9).
5. **PM108-5 Unsichtbarer Text.** Etwas fügt ein und sendet. ⇒ nur Einfügen in das sichtbare Feld, Senden bleibt am PC.
6. **PM108-6 Fokus wandert.** Zwischen Start und Ende klickt jemand woanders hin. ⇒ Ziel beim Start festhalten, Einfügen nur dort oder Zwischenablage. Planungsunsicherheit: Produktentscheidung im ADR.

## 7. Definition of Done

AC-P108-1 bis -7 sind durch benannte Tests belegt; `lint`, `typecheck`, `check:*` und die
betroffenen Tests sind grün; E2E `e2e/specs/spracheingabe-vom-handy.spec.ts` läuft im PR.
Contracts first mit ADR. Die Abnahme am echten Handy und PC (echtes Mikrofon, Firefox,
Hintergrund-Tab) liegt bei Menschen → [P000](EPIC-000-testsuite-fuer-menschen.md).
