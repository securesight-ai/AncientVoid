# E2E-PR-Gate: Merge-Durchlaufzeit der Pfad-PRs, 2026-11-23 – 2026-11-30

**Art:** messlauf · **Epic:** [P94](../../epics/EPIC-P94-tracker-im-gleichgang.md) T94.8, AC-P94-6 · **Entscheidung:**
[ADR-0134](../adr/0134-e2e-im-pr-gate-fuer-oberflaechen-prs.md) · **Frage:** Wie lange dauert es heute
(ohne `e2e-pr`), bis ein PR mit Oberflächen-, Spec- oder Contract-Änderung gemergt ist — und wie sieht die
Messung aus, wenn der informative Job erst einmal läuft?

## Prüfstand

- Zeitraum: gemergt von 2026-11-23 bis einschließlich 2026-11-30 (UTC).
- Abfragezeitpunkt: 2026-11-30T20:19:29.295Z.
- Werkzeug: gh version 2.105.0 (2026-11-17).
- Skript: `scripts/messlauf-e2e-pr-gate.mjs` @ `eb2ccdb9`.
- Kommando: `node scripts/messlauf-e2e-pr-gate.mjs --since 2026-11-23 --until 2026-11-30 --out docs/messlauf/2026-11-30-e2e-pr-gate-baseline.md`.
- Pfad-Filter: `apps/pwa/src/**`, `e2e/**`, `packages/contracts/src/**` — Dateipfade des PR.

## Rohzahlen

| Kennzahl | Wert |
|---|---|
| Gemergte PRs im Fenster | 208 |
| davon mit Pfad-Treffer | 114 (54,8 %) — `apps/pwa/src` 90 · `e2e` 73 · `packages/contracts/src` 40 |

| Größe | n | Median | p90 | Minimum | Maximum |
|---|---|---|---|---|---|
| (a) Öffnung → Merge | 114 | 0,2 h | 4,2 h | 0,0 h | 24,6 h (PR #474) |
| (b) letzter Commit → Merge | 114 | 0,1 h | 3,5 h | 0,1 h | 19,5 h (PR #439) |

PRs ohne auswertbaren Commit-Zeitstempel (in b nicht gezählt): 0.

## Check `e2e-pr` auf den Pfad-PRs

| Kennzahl | Wert |
|---|---|
| Pfad-PRs mit Check `e2e-pr` | 0 |
| … davon grün | 0 |
| … davon rot | 0 |
| … davon sonst (abgebrochen, übersprungen, offen) | 0 |
| Pfad-PRs ohne Check `e2e-pr` | 114 |
| `e2e-pr` rot bei `verify` grün | 0 |

## PRs im Einzelnen

| PR | (a) Öffnung → Merge | (b) letzter Commit → Merge | `verify` | `e2e-pr` | Titel |
|---|---|---|---|---|---|
| #321 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B core: Bild-Auslese nennt fehlendes OCR-Werkzeug, Eingabezeile zeigt Vorschaubild (BUG-0266) |
| #318 | 0,2 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Tages-Anker im Chat — Heute, Gestern, Datum statt nur Uhrzeit |
| #317 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B core: Kontextueberlauf erhaelt eigene Fehlerkategorie statt Anmeldehinweis (BUG-0265) |
| #315 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Screenshots einfügen, Vorschaubild im Chat, Bild-Link mit einem Klick |
| #314 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Seiten-Kachel als eigenes Fenster — Vault/Werkzeug statt leerer Session (BUG-0262) |
| #311 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F core: Suche schlägt das echte Wort vor — „tokdek“ traf nur die eigene Frage |
| #310 | 1,1 h | 0,1 h | SUCCESS | kein Check | ! B pwa: Fehler im Browser-Gate beheben |
| #309 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F core: Suche berichtigt Vertipper — „tokdek“ findet jetzt „tokdeck“ |
| #308 | 0,1 h | 0,1 h | SUCCESS | kein Check | . B pwa: Hub-Zeile in der Suche sagt „Sitzungen 1, Doku 0“ statt „1 Fundstellen“ |
| #307 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F hub: Cross-Hub-Suche — die Suche fragt die gekoppelten Rechner |
| #306 | 2,3 h | 1,1 h | SUCCESS | kein Check | ! F adapters: Native Befehle und Compaction verifizieren |
| #303 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B pwa: Doku aus fremdem Projekt öffnet die richtige Datei — Fundorte nach oben |
| #302 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F hub: Suche über alle Projekte — Toolnamen mit Punkten, Fundort-Projekt, verdeckte Rollen |
| #298 | 3,8 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Statistik, Metriken und Inferenz als eine Analyse-Seite mit Reitern (BUG-0257) |
| #292 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Badge-Zahl der Glocke an ihr verankern und links setzen (BUG-0256) |
| #352 | 0,1 h | 0,1 h | SUCCESS | kein Check | . B core: „Jetzt senden“ nur anbieten, wenn der Adapter mitten im Zug annimmt |
| #350 | 0,2 h | 0,1 h | SUCCESS | kein Check | ! F hub: Bilder in der Sitzung — Vorschau gelesener Bilder, Einfügen per Pfad unter Linux |
| #348 | 0,4 h | 0,3 h | SUCCESS | kein Check | ! F terminal: Farben aus Tokens, Shell-Auswahl mit Auto-Erkennung, Copy/Paste (BUG-0273) |
| #344 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Einstellungs-Beschriftungen brechen nicht mehr zeichenweise um |
| #343 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B core: Pforte pro Modell-Endpoint — Sitzungen warten statt im KV zu streiten (BUG-0272, ADR-0116) |
| #339 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F hub: Warteschlange fremder Sitzungen — Editieren, Streichen und Jetzt-Senden funktioniert |
| #338 | 0,3 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Toasts als Overlay ohne Layout-Shift (BUG-0271) |
| #335 | 0,2 h | 0,2 h | SUCCESS | kein Check | ^ B pwa: Status nach turn_end sofort idle statt „aktiv“ (BUG-0270) |
| #331 | 0,2 h | 0,2 h | SUCCESS | kein Check | ! F pwa: Datum im Chat sichtbar — Tageslinie bleibt oben, ältere Stempel tragen den Tag |
| #329 | 0,8 h | 0,8 h | SUCCESS | kein Check | ! B pwa: Fundstelle hält — die laufende Sitzung fällt nicht ans Ende zurück |
| #328 | 0,2 h | 0,2 h | SUCCESS | kein Check | ! B pwa: derselbe Tipp springt wieder — und die Fundstellen-Zeile ist richtig gebeugt |
| #327 | 1,5 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Navigationshistorie, Behind-Main-Merge-Modal und Base-Modal statt Browser-Dialogen |
| #326 | 0,6 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Statistik-Schnitt sofort festschreiben und Report beim Schnittwechsel halten (BUG-0269) |
| #324 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B core: Eingefuegtes Bild wird dem Agenten als Bild angekündigt (BUG-0267) |
| #323 | 0,2 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Sitzungsfilter sucht im Inhalt — ein Tipp springt zur Fundstelle |
| #392 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B core: Halogen-Anfragen aus Zählern statt Momentaufnahme (BUG-0278) |
| #390 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B pwa: Host-Monitoring nach Live-Prüfung geradegezogen, Retro (EPIC-P81 T81.13) |
| #384 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Statistik, Metriken und Inferenz mit Kacheln, Kurven und Balken (EPIC-P81 T81.11/T81.12) |
| #381 | 0,2 h | 0,1 h | SUCCESS | kein Check | ^ B core: Zug-Historie serverseitig — RunEstimate traegt Session-Median (BUG-0167) |
| #380 | 0,2 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Reiter Hosts mit Leistung, Verlauf und allen Messpunkten (EPIC-P81 T81.9/T81.10) |
| #379 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ t e2e: Start-Klick erst nach abgeschlossener Arbeitsort-Vorschau (BUG-0176) |
| #378 | 0,2 h | 0,2 h | SUCCESS | kein Check | ! F hub: Host-Metriken mit Verlauf, Peers und NAS (EPIC-P81 T81.5–T81.8) |
| #376 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ t e2e: Ralph-Stand-in bedient die Review-Rolle des Loops (BUG-0276) |
| #374 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ t e2e: Quellensprung-Faltprobe nur in der Kachel, am Handy Geraetewahl |
| #373 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: /notizen/wissen wieder als Route erkannt (BUG-0275) |
| #371 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B core: Glocke behält Horizont — Retention und Offline-Cache kein Poll (BUG-0226) |
| #369 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Strg-Klick öffnet im fixierten Raster eine zweite Kachel (BUG-0268) |
| #367 | 0,3 h | 0,3 h | SUCCESS | kein Check | ^ B pwa: Bildchips rechnen cd richtig — keine Vorschau auf 404-Pfade |
| #366 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F core: Host-Sammler und Messpunkt-Vertrag (EPIC-P81 T81.3/T81.4) |
| #365 | 0,2 h | 0,2 h | SUCCESS | kein Check | ! B core: Host-Watt aus hwmon lesen, APU-Paket von GPU trennen (BUG-0274) |
| #359 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Bildvorschau auch für Dateinamen aus Shell-Ausgaben |
| #354 | 0,1 h | 0,2 h | SUCCESS | kein Check | ! B pwa: Bildvorschau auch in der Zug-Ansicht — die eigene Sitzung hat immer eine hostId |
| #345 | 2,9 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Git-Graph zeigt Branch-Chips am Commit, HEAD und woher ein Merge kommt |
| #419 | 0,4 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Sprach-FAB weicht Bedienelementen auch bei internem Scroll aus (BUG-0283) |
| #417 | 0,7 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Eigene Vorgemerke als Zeile mit Status im Fluss — Streifen bleibt Verwaltung (BUG-0280) |
| #415 | 0,8 h | 0,8 h | SUCCESS | kein Check | ^ B pwa: Gerätekürzel nur bei mehreren Akteuren — Einzel-Token ist mehrdeutig |
| #408 | 0,9 h | 0,2 h | SUCCESS | kein Check | ^ F devices: Simulator-Setup komplett in der App — SDK, AVD, Start ohne CLI |
| #406 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B pwa: Shell endet an der Statusleiste, Rauszoomen bis 50 Prozent (BUG-0279) |
| #405 | 0,3 h | 0,3 h | SUCCESS | kein Check | ^ B pwa+pi: Nachschau — Bildchips ehrlich gemacht, RPC-Echo exakt |
| #399 | 8,7 h | 8,8 h | SUCCESS | kein Check | ^ F pwa: Umgebung-Reiter bleibt nachweislich ohne Workspace weg |
| #398 | 9,2 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Übersicht-Knopf am Handy ersetzt den Zurück-Pfeil (BUG-0279) |
| #458 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B adapter: Cache-Token von ACP-Agenten und cursor gehen nicht mehr verloren |
| #457 | 2,3 h | 2,4 h | SUCCESS | kein Check | ^ B pwa: Neue Session am PC als Modal über dem Raster, beim Start von selbst zu (BUG-0291) |
| #454 | 1,8 h | 0,1 h | SUCCESS | kein Check | ! F eval: Serienzusammenfassung in PWA und Pilot-Report aus einer Quelle, Planung und Serien-Vorlage |
| #453 | 0,6 h | 0,6 h | SUCCESS | kein Check | ^ F eval: Negativkontrolle im Korpus und Export ins Benchmark-Repo |
| #449 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F eval: Cache getrennt sichtbar (Pi, OpenCode, Codex), maki-Messregistrierung |
| #448 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F eval: P84 Protokoll v2 (Zellen, Provider-Deckel, Infrastruktur-Trennung, Cache-Kosten) |
| #446 | 0,2 h | 0,2 h | SUCCESS | kein Check | Denk-Strom gehört zum Schwanz: Verlauf-Reiter streamt wie die Native-App (BUG-0288) |
| #444 | 0,1 h | 0,1 h | SUCCESS | kein Check | Fokus-Sprung auf eine offene Kachel füllt nicht die Historie (Eigenkritik an #443) |
| #443 | 0,6 h | 0,1 h | SUCCESS | kein Check | Zurück-Knopf im Browser folgt echten Schritten; Sitzungsliste ohne Flotten-Warten |
| #439 | 16,0 h | 19,5 h | SUCCESS | kein Check | ^ F eval: P84 Korpus, Protokoll, Runner und Ergebnisablage (T84.1-T84.5) |
| #438 | 19,1 h | 0,1 h | SUCCESS | kein Check | ^ F team: T83.1–T83.3 Kopplung und T83.4 Umschlag/Journal-Anfang |
| #430 | 0,2 h | 0,1 h | SUCCESS | kein Check | . d inference: P79 mit Betriebsdoku und ADR-0125 abschließen |
| #426 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! e e2e: Nightly-E2E auf Hosted-Runnern — kvmPath, Git-Identitaet, Warte- und Mess-Fixes |
| #424 | 5,7 h | 4,1 h | SUCCESS | kein Check | ^ F scan: pentest-seite — contracts, core-modul, hub-routen, pwa, hubctl und e2e (p80) |
| #423 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B hub: EPIC-P82 Audit-Räumen — Session-Tail-Tickets, Knip-Gate, SessionManager-Schnitt |
| #486 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Sitzungskopf kürzen/ausklappen und Eingabe mit einem Tipp leeren |
| #484 | 0,2 h | 0,2 h | SUCCESS | kein Check | ^ F pwa: Bildschirmtastatur räumt der Terminal-Tastenleiste Platz ein (ADR-0087) |
| #483 | 0,1 h | 3,0 h | SUCCESS | kein Check | ^ F terminal: herdr-Ziel, dimensionierte PTYs und Tastenleiste fürs Handy (ADR-0087) |
| #482 | 0,8 h | 0,8 h | SUCCESS | kein Check | ^ B acp: Zug-Abschluss ohne Tool-Call flusht gepufferten Text per Trailing-Debounce (BUG-0293) |
| #481 | 3,0 h | 0,1 h | SUCCESS | kein Check | ! F epic-p90: Sitzungsfokus, Chat-Historie und Repo-Evaluation ergänzen |
| #478 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! B pwa: Übergabe aus der Karte als Modal über allem — Knöpfe waren unterm Dock tot (BUG-0292) |
| #474 | 24,6 h | 0,1 h | SUCCESS | kein Check | ^ F p84: Korpus-Arten, Cache-Bepreisung, Abbrueche als Ergebnisse, Serienuebersicht |
| #472 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa+adapter: Handy-FAB stabil bei Tastatur; Modellanbindung modular (GLM überall) |
| #464 | 0,8 h | 0,7 h | SUCCESS | kein Check | ! F pwa: 3D-Tiefe herausgehoben — Fenster, Fluege und Schalter (EPIC-P86 Stufe 1) |
| #524 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Sitzungsdetails am Titel anzeigen und Epic-Startcheck festhalten |
| #518 | 2,9 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Entire-Checkpoints und Trails neben dem Git-Graphen (P91 T91.9–T91.11, ADR-0132) |
| #517 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Dynamische Kontextampel und frühere native Verdichtung |
| #516 | 3,2 h | 0,1 h | SUCCESS | kein Check | ! F ralph-hub: P91 Dark-Factory mit Automationen und Entire-Trail integrieren (ADR-0129/0132) |
| #514 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Notizen kopieren und die Dateiansicht am Handy vereinfachen |
| #512 | 3,3 h | 3,5 h | SUCCESS | kein Check | ^ F pwa: Link-Policy und Bildvorschau-Registry für alle Familien (P85, BUG-0290) |
| #511 | 4,0 h | 4,0 h | n/a | kein Check | ! F core: Entire-Trails und Checkpoints nur lesend neben Git (P91 T91.10, ADR-0130) |
| #510 | 2,9 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Markdown-Bericht zeigt relative Bilder, XLSX/ODS als Tabelle (EPIC-P92 T92.9) |
| #509 | 4,1 h | 4,1 h | n/a | kein Check | ! F core: Git-Graph liefert Entire-Checkpoint-Trailer je Commit (P91 T91.9, ADR-0130) |
| #508 | 3,0 h | 0,1 h | SUCCESS | kein Check | ^ F sessions: Dauerhaft wird, was benannt wurde — Snapshots in den Anhang-Speicher (EPIC-P92 T92.7) |
| #507 | 4,2 h | 4,2 h | n/a | kein Check | ! F automations: Dark-Läufe per Automation mit Not-Aus, Limits und Dedupe (P91 T91.4, ADR-0129) |
| #506 | 0,9 h | 0,1 h | SUCCESS | kein Check | ^ B adapter-pi: Kontextfenster aus pi --list-models — glm-5.4 läuft mit 1 M, nicht 204.800 (BUG-0297) |
| #505 | 1,2 h | 0,1 h | SUCCESS | kein Check | ^ F hub: ein Betrachter für Anhänge und Dateien, Bytes mit denselben Garantien (EPIC-P92 T92.6) |
| #503 | 0,4 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Datei-Links der eigenen Session werden im Chat klickbar (EPIC-P92 T92.5) |
| #501 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Ergebnis-Karten unter der Antwort — Öffnen und Herunterladen (EPIC-P92 T92.4) |
| #500 | 4,7 h | 4,7 h | n/a | kein Check | ! F ralph-hub: Betriebsart dark mit Merge nur durch den Connector (P91 T91.2/T91.3) |
| #496 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F core: Ergebnisse eines Zugs erkennen — Fund, Schreib-Werkzeug, Benennung (EPIC-P92 T92.2) |
| #495 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F contracts: Ergebnis-Vertrag ArtifactRef, Ereignisse und artifacts.save (EPIC-P92 T92.1) |
| #490 | 4,4 h | 3,9 h | SUCCESS | kein Check | . d bugs+epics+e2e: Bug-Closeouts nachgezogen, P91-Entwurf, Bericht-Test-Filter (BUG-0295) |
| #489 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Kopf-Knöpfe teilen das Band der Titelzeile statt sich am Kopf zu zentrieren |
| #488 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ F pwa: Kopf-Titel eine Stufe kleiner, Antippen zeigt ihn komplett im Modal |
| #571 | 0,1 h | 0,1 h | SUCCESS | kein Check | . d tracker: Bestand nachziehen — Doppel-IDs, Tracker-Issues, Altbestand fuer check:ids (EPIC-P94 T94.2) |
| #557 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: Mobile Lesefläche mit kompaktem Sitzungskopf sichern (BUG-0309) |
| #554 | 1,4 h | 1,4 h | SUCCESS | kein Check | ^ F epic-p93: zweites Pentest-Backend — ARTEX läuft neben dem Deck |
| #553 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B pwa: PC-Fortsetzung, Kontingent und Titelbreite im Chat korrigieren |
| #540 | 0,1 h | 0,1 h | SUCCESS | kein Check | ! F pwa: Prompt-Verlauf über die Antwortzeile, Liste öffnet nach oben |
| #535 | 0,1 h | 0,1 h | SUCCESS | kein Check | Verlaufszeilen: Aufwärts-Haken + mehr Polster (Handy ohne Hover) |
| #534 | 0,1 h | 0,1 h | SUCCESS | kein Check | Prompt-History: Ring füllt sich wirklich, Liste ohne Tooltip-Kasten |
| #533 | 0,2 h | 0,2 h | SUCCESS | kein Check | Prompt-History: Ring bleibt auch in langen Sitzungen gefüllt |
| #531 | 0,4 h | 0,1 h | SUCCESS | kein Check | Prompt-History im Composer: ↑/↓ + Handy-Chip (Geräte-Ring pro Sitzung) |
| #530 | 11,5 h | 11,6 h | SUCCESS | kein Check | ! F securesight-factory: Vorgabemodelle auf glm-5.4, Doku-Beispiele der Adapter-Defaults nachgezogen |
| #529 | 11,5 h | 11,6 h | SUCCESS | kein Check | ! F pwa: Lauf-Leiste am Handy fasst Lauf, Kontext und Tokens in einer Zeile zusammen |
| #528 | 0,1 h | 0,1 h | SUCCESS | kein Check | ^ B hub: Relatives Bild im Markdown-Anhang über die Quelle auflösen (BUG-0301) |
| #527 | 12,1 h | 12,1 h | SUCCESS | kein Check | ! F ralph-hub: Dark Factory autonom — reparieren, wieder aufnehmen, gegen die Anforderung prüfen (ADR-0133) |


- Prüfstand der Maschine: das Entwicklungstablet des Nutzers (geteilt, andere Läufe aktiv), Node v26.13.1;
  das Skript rechnet nur, die Zeiten stammen aus GitHub (`createdAt`, `mergedAt`, `committedDate`).

## Befund

1. **Ohne `e2e-pr` geht die Hälfte der Merges in unter 15 Minuten über die Bühne.** Von 114
   Pfad-PRs liegen 68 unter 15 Minuten (Öffnung → Merge) und 90 unter 15 Minuten (letzter Push →
   Merge). Der Median liegt bei 0,2 h beziehungsweise 0,1 h.
2. **Kein PR hat einen `e2e-pr`-Check.** Er existiert vor dem Merge dieses PRs nicht; die Spalte
   ist die Nulllinie für die Messphase. `verify` ist bei 110 von 114 grün, bei 4 ohne Ergebnis
   im Rollup (#500, #507, #509, #511 — alle am 29.11. um 23:18 UTC gemergt; der Grund fehlt, sie sind `n/a`, nicht rot).
3. **Mehr als die Hälfte der Merges berührt die drei Pfade** (114 von 206, 55,3 %); 73 davon
   `e2e/`. Der Job wird also nicht selten laufen — pro Pfad-PR stehen vier Runner-Shards
   von zusammen rund 35 Minuten Wanduhr (längster Shard) an.

## Streuung und Ausreißer

| Größe | n | p25 | Median | p75 | p90 | Maximum | < 15 min | < 1 h | > 4 h |
|---|---|---|---|---|---|---|---|---|---|
| (a) Öffnung → Merge | 114 | 0,1 h | 0,2 h | 1,1 h | 4,2 h | 24,6 h | 68 | 85 | 13 |
| (b) letzter Commit → Merge | 114 | 0,1 h | 0,1 h | 0,2 h | 3,5 h | 19,5 h | 90 | 98 | 9 |

- Verteilung ist rechtsschief: Median und p75 liegen dicht beieinander, der Rest ist ein langer
  rechter Rand. Mittelwerte sind deshalb nicht genannt (Skill `messlauf`, Falle 1).
- Ausreißer (a): PR [#474](https://github.com/securesight-ai/AncientVoid/pull/474) 24,6 h, #438 19,1 h,
  #439 16,0 h — alle nach dem letzten Push in 0,1 h gemergt; die Zeit lag vor dem letzten Push
  (Arbeit oder Review), nicht in der CI.
- Ausreißer (b): #439 19,5 h, #527 12,1 h, #529/#530 je 11,6 h, #399 8,8 h — der letzte Push wartete
  auf den Merge; warum, wurde nicht untersucht.

## Was das nicht sagt

- **Öffnung → Merge hängt von Arbeitszeit und Review ab, nicht von CI.** Die Zahl misst den
  Prozess des Menschen, nicht die Geschwindigkeit eines Gates.
- **Letzter Push → Merge misst heute ohne `e2e-pr`.** Wie viel der Job ab Required wirklich
  hinzufügt (~35 min je Pfad-PR), zeigt erst die Messphase ab 14.12.2026.
- **Kein `e2e-pr`-Check vor dem Merge dieses PRs.** Die Spalte ist leer, weil es den Job noch
  nicht gibt; sie ist weder grün noch rot.
- **Das Fenster ist klein und das Verfahren neu:** 8 Tage, eine Abfrage, 206 Merges. Die
  Zahlen des Votums (152 gemergte PRs, 82 mit Treffer, 54 in `e2e/`) stammen aus einer früheren
  Abfrage am 30.11.; das Skript zählt bis einschließlich 30.11. und sieht 206/114/73 — derselbe
  Trend, andere Zahlen je nach Zeitpunkt und Fensterrand.
- **Ein Runner, ein Stand:** auf dem geteilten Desktop laufen andere Sessions; die Rohzeiten
  kommen aus GitHub und leiden nicht darunter, die Laufzeit des Skripts (35–60 s) schon.
- **p90 ist bei n = 114 der 103. Wert** (Nearest-Rank), also empirisch: ein einzelner langsamer PR
  verschiebt ihn. Median und p25/p75 sind die belastbareren Größen dieser Baseline.
