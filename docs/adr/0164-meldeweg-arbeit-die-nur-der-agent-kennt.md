# ADR-0164 — Meldeweg für Arbeit, die nur der Agent kennt: ein Zugang nur für die eigene Session

Status: vorgeschlagen (EPIC-P123 T123.8, 24.12.2026) — **wartet auf die Entscheidung eines
Menschen; bis dahin gilt der Stand von T123.6** · Bezug: [EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md),
ADR-0074 (Aktivitätsregister, zwei Meldewege), ADR-0076 (Activity-Route, Herzschlag und Frist),
ADR-0018 (Policy-Tabelle), die Werkzeug-Freigabe über die Permission-Bridge (T7.2: ein an eine
Session gebundener Zugang, der nur fragen darf).

## Kontext

- **Befund aus T123.6:** omp meldet seine Hintergrundjobs nicht im ACP-Strom. Claude Code meldet
  seine Hintergrund-Shells und Subagenten. Was der Harness nicht meldet — ein Auftrag im
  Hintergrund, ein Wächter, eine Messreihe, ein Gate — bleibt für den Hub unsichtbar. Die Session
  sagt „bereit“, während Arbeit läuft.
- **Der zweite Meldeweg hat ein Loch:** `hubctl activity <session> <id> run -- <Kommando>` braucht
  `ANCIENTVOID_TOKEN` im Agentenprozess. Die Policy lässt `sessions.activity` für `agent:`-Tokens
  nicht zu (`deny`), und der Hub reicht kein Token an die Session — einziger Setter ist der
  Auswerter (`apps/hub/src/features/runs/application/evaluation-launcher.ts`). Der Meldeweg
  funktioniert also nur, wo ein Mensch dem Agenten ein Geräte-Token gegeben hat.
- **Verboten bleibt** (ADR-0074, Nicht-Ziele): der Hub rät nicht aus Prozessbaum, systemd oder
  dem Text des Agenten.

## Entscheidung (Vorschlag)

1. **Ein Zugang je Session, nur für Meldungen.** Das Token-Label `reporter:<sessionId>` kennzeichnet
   den Akteur `reporter` in der Policy-Tabelle: `read` und jede Operation `deny`, außer
   `sessions.activity`. Die Auth prüft wie bei der Permission-Bridge (T7.2) den Weg selbst:
   `POST /api/sessions/<id>/activity` ist nur mit `<id>` gleich der Session des Tokens erlaubt,
   alles andere endet mit 403.
2. **Der Hub reicht ihn selbst.** Beim Start des Arbeitsprozesses einer Session stellt der Hub den
   Zugang aus — wie das Bridge-Token der Werkzeug-Freigabe: vorher widerrufen, neu ausgestellt,
   gespeichert nur als Hash — und gibt ihn der Arbeitsumgebung als `ANCIENTVOID_ACTIVITY_TOKEN`.
   Mit Ende, Archivieren oder Löschen der Session widerruft der Hub ihn.
3. **hubctl nutzt ihn von selbst.** `hubctl activity` nimmt `ANCIENTVOID_ACTIVITY_TOKEN`, wenn
   `ANCIENTVOID_TOKEN` fehlt. Kinder des gemeldeten Kommandos sehen ihn nicht (wie `ANCIENTVOID_TOKEN`,
   BUG-0325), außer mit `--keep-token`.
4. **Herkunft sichtbar.** Meldungen auf diesem Weg tragen die Herkunft „Agent“ (ADR-0161: `origin`
   an der Marke). Wer seine Session künstlich auf „arbeitet“ hält, ist erkennbar; jede Meldung
   steht als `session.activity_begin` und `session.activity_end` im Journal.
5. **Grenzen.** Der Zugang startet nichts, liest nichts und gibt nichts frei
   (ADR-0076: „Activity-Meldungen starten keine Befehle“). Er gilt für genau eine Session. Die Frist
   bleibt: ohne Herzschlag nach 90 s gilt die Arbeit als fehlgeschlagen bzw. unklar.
6. **Was er nicht löst.** Der Harness meldet weiterhin nichts von selbst. Ein Hintergrundjob
   erscheint nur, wenn der Agent ihn über `hubctl activity … run` anmeldet — die Regel in
   `AGENTS.md` gilt dann für jede Session, weil der Zugang immer vorhanden ist — oder wenn der
   Harness ihn später selbst meldet.

## Folgen

- Vertrag additiv: Präfix, Akteur und Policy-Zeile in `@ancientvoid/contracts`. Dazu Auth, Start-
  und Endpfad der Session, `hubctl activity` und Tests: eigene Session erlaubt, fremde Session
  abgewiesen, jede andere Route abgewiesen, Widerruf am Sessionende, das Kind sieht das Token nicht.
- Sicherheitsabwägung: das geringste Recht, das den Meldeweg trägt. Der mögliche Missbrauch —
  „arbeitet“ vortäuschen — ist sichtbar (Herkunft) und befristet (Frist).
- Verworfen: eine Heuristik über Prozesse (ADR-0074); ein Agenten-Token mit Schreibrecht für
  alle Sessions (zu weit); der heutige Stand (der Meldeweg hinge weiter an einem von Hand
  gegebenen Geräte-Token).
- **Bei Ablehnung:** der Stand von T123.6 bleibt, und diese Grenze wird im Epic festgeschrieben:
  Hintergrundarbeit einer omp-Session ist sichtbar, sobald der Harness sie meldet oder ein
  Mensch den Meldeweg freigibt.
