# EPIC-P95 — Statusseite: Kontingent für alle Provider, Strom für lokale Modelle

**Status:** abgeschlossen am 28.12.2026 für claude/codex und lokale Engines (T95.1 ohne GLM-Captures, T95.3, T95.5–T95.7; [ADR-0178](../docs/adr/0178-letzter-kontingentstand-je-adapter-liegt-als-datei.md)); GLM (T95.2) und PAYG (T95.4) ausgelagert nach [sim/P0041](../sim/P0041-glm-und-deepseek-kontingent-fehlen.md), weil der Vermittler die Abfragepfade sperrt; Sichtprüfung am Gerät nach P000 verschoben (T000.89) · Auftrag zur Umsetzung vom Nutzer am 28.12.2026 · **Phase:** P95 · **Dauer:** 1–2 Agenten-Wochen · **Tracker:** [#567](https://github.com/securesight-ai/AncientVoid/issues/567). Bis 30.11.2026 trug dieser Entwurf die Nummer P91 doppelt (neben den Dark-Factory-Loops) und ist mit [EPIC-P94](EPIC-P94-tracker-im-gleichgang.md) T94.2 umnummeriert
**Abhängigkeit:** keine blockierende (Quer-Epic wie P80–P90); baut auf bestehendem Betrieb auf: `UsageQuota`-Contract (ADR-0004), Hosterfassung aus P81 (abgeschlossen 25.11.2026), ADR-0023 (echte Quellen, keine erfundenen Nullen). P30/P31 bleiben On hold und unberührt.

## 1. Ziel

Auf der Seite hinter **Status** in der Kopfzeile sieht der Nutzer für **alle
angebundenen Provider**, wie viel Kontingent **verbraucht** ist und wie viel
**übrig** bleibt — mit **exakten Reset-Zeiten**, nicht nur einem Prozentwert.

- **Coding-Pläne** (5-h- und 7-Tage-Fenster, je Provider die echten Fenster):
  verbrauchter Anteil, Rest, absoluter Reset-Zeitpunkt (Gerätezeitzone) plus
  relativ („noch 3 h 12 min“).
- **GLM/Z.ai-Sonderregel (vom Nutzer benannt):** die GLM-API liefert
  nachweislich **falsche Reset-Zeiten**. Die angezeigte Zeit wird deshalb aus
  dem **Host** korrekt berechnet (Fensterbeginn + Fenstersdauer, bereichert um
  die Host-Uhr, ISO-8601 UTC gespeichert); ein abweichender API-Wert wird nur
  als „API-Meldung, unbelegt“ sichtbar, nie als Wahrheit.
- **API-Abrechnung (PAYG):** wo API-Konten existieren (Guthaben/Budget-Fenster),
  sind Verbraucht und Überschaubarkeit auch dort einsehbar — nur echte Werte,
  sonst „nicht gemeldet“ (ADR-0023).
- **Lokale Modelle:** statt Kontingent der **durchschnittliche Stromverbrauch
  der letzten 5 h und der letzten 7 Tage** auf dem Host, auf dem das Modell
  läuft — Datenbasis ist der P81-Host-Verlauf, keine zweite Messwahrheit.

Vorher/Nachher: die Statusseite zeigt heute pro Provider nur eine Zeile
Provider-Text (`StatusPage.tsx`, `quotaLine`/`formatWindow`). Zielbild: pro
Provider eine Karte mit Fenster-Balken (verbraucht/rest), exaktem Reset und
Datenalter; lokale Provider zeigen die beiden Stromfenister.

## 2. Scope (In / Out)

### In
- ADR + behutsame Contract-Erweiterung für `UsageQuota`/`UsageWindow`
  (Herkunft je Fenster, nächstfreie ADR-Nummer — Regel 1 in `AGENTS.md`).
- Erfassung/Normalisierung: claude und codex melden heute schon; GLM/Z.ai über
  eine echte Capture-Basis (Fixtures, secret-gescannt) mit Host-Berechnung der
  Reset-Zeit; PAYG-Konten über belegbare Abfragen oder Adaptermeldungen.
- Statusseiten-Karten: Fenster mit verbraucht/rest, exakte Reset-Zeit (Geräte-
  zeitzone, ISO-Tooltip), Datumsalter je Anzeige; Refresh beim Öffnen plus
  gedrosseltem Intervall; Offline: letzte Daten + Zeitstempel (K10).
- Lokale-Provider-Karten: Ø-Verbrauch 5 h und 7 Tage aus dem P81-Verlauf.
- i18n (Schema-Regel: Englisch-Pfad), E2E-Spec, Guide-Eintrag, P000-Eintrag.

### Out
- Keine Euro-Beträge (bleibt bei P81 D4), keine Kosten-Prognose.
- Keine zweite Messwahrheit fürs Streaming: P81 bleibt der Sammelort, P95 zeigt
  nur zwei Fenster seiner Daten auf der Statusseite.
- Kein Alarm/Push bei Kontingentgrenzen (P64/Ding-Logik), kein Routing
  (P88), kein Providers-Katalog-Ausbau (P31, On hold).
- Kein Umbau des Bestandsdialogs (der behält seine Zeile; geteilt wird der
  Format-Baustein `formatWindow`, nicht doppelte Formatlogik).

## 3. Design-Details

### 3.1 Bestand (geprüft 29.11.2026)

| Provider/Zugang | Kontingent-Quelle heute | Stand |
|---|---|---|
| claude | `rate_limit_event` → `unifiedWindows` (5 h, 7 d), Adapter meldet via Event (ADR-0004) | funktioniert, Fenster ohne Rest/Reset-Hervorhebung |
| codex | `account/rateLimits/updated` → 5-h-/7-d-Fenster (`app-server-events.ts`) | funktioniert |
| opencode + Provider `zai-coding-plan` (GLM) | Adapter meldet `usage: false` — kein Account-Signal im Stream (belegt, R9.7) | **Lücke: GLM-Kontingent unsichtbar** |
| PAYG-API-Konten (z. B. GLM-API, Anthropic-API) | je Anbieter unterschiedlich; teils nur via API-Abfrage | **Lücke** |
| lokale Modelle (llama.cpp auf gpubox) | kein Kontingent; P81-Watt-Verlauf vorhanden (`/api/hostmetrics/history`) | **Lücke: auf der Statusseite nicht sichtbar** |

`AdapterUsageSnapshot` ist bewusst In-Memory (ADR-0004): nach einem Hub-Neustart
ist sie leer, bis der nächste Zug frische Daten bringt. Die neue Oberfläche muss
das als „Alter der letzten Meldung“ zeigen dürfen, ohne die Snapshot-Regel zu
brechen (K7: Recovery-Pfad = nächste Meldung; Anzeige: letzter Known mit Zeit-
stempel, nie 0).

### 3.2 Contract und ADR (T95.1)

`UsageWindow` behält `id`/`utilization`/`resetsAt` (Stabilitätszusage). Ergänzungen
nur, wo belegbar nötig, im ADR festgeschrieben:
- `source` je Fenster: `adapter-report` | `host-calc` | `api-probe` (Anzeige der
  Belegquelle; ADR-0023-Grafik: Quelle steht daneben).
- `remaining` ist nie ein zweiter Zustand — Rest = 1 − utilization, gerechnet
  beim Lesen (P81-Regel: „Wirkungsgrad wird beim Lesen gerechnet“).
Der Event-Contract selbst bleibt unverändert (K5: payload ≤ 4 KB; die Fenster-
liste ist klein, kein Blob nötig).

### 3.3 GLM/Korrektur (T95.2, T95.3)

Reihenfolge zwingend wie im `bugfix`/P1-Muster: **erst echte Captures** der
GLM-Nutzungs-API (anonymisiert, secret-gescannt, Fixtures unter
`packages/adapters/*/test/fixtures/`), dann Regel. Regel: Die angezeigte
Fensterzeit wird aus Fensterbeginn + Fensterdauer auf der Host-Uhr berechnet
(ISO UTC); weicht der API-Wert davon ab, zeigt die Karte den berechneten Wert
mit Vermerk „berechnet (API meldete abweichend: …)“. Kann die Korrektur nicht
angewendet werden (kein Fensterbeginn belegbar), wird gar kein Fenster gezeigt —
„gemeldet, unbelegt“ statt erfunden (Fail loud). Clock-Offset des Hosts wird
beim Host-Clock-Vergleich mitgeführt; Anzeige immer in Gerätezeitzone mit TZ-
Kennzeichnung.

### 3.4 PAYG-Konten (T95.4)

Je Anbieter nur, was er echt hergibt: echte API-Abfrage (Interval, im ADR
begründet — Probe darf nicht selbst relevante Limits fressen) oder bestehende
Adapter-Meldung. Konten ohne belegbare Quelle bleiben beim ehrlichen
„meldet kein Kontingent“-Text; „unbekannt“ ist kein Quadrat mit 0 %.

### 3.5 Lokale Modelle: Strom statt Kontingent (T95.5)

Die Karte des lokalen Providers zeigt Ø-Watt der letzten 5 h und der letzten
7 Tage (gleiche Fenster-Namen wie die Coding-Pläne, damit „5h/7d“ auf der Seite
eine einheitliche Bedeutung hat). Quelle ist ausschließlich der P81-Verlauf
(Hub-Host bzw. Host, auf dem das Modell laut Session läuft); Lücken im Verlauf
sind Lücken, keine Nullen; Sensorwerte nur von Hosts, wo P81 sie als lesbar
belegt hat. kWh je Fenster daneben, weil P81 es ohnehin führt.

### 3.6 Oberfläche (T95.6)

Pro Provider-Karte: Fenster als Balken (verbraucht/rest in %), darunter
„reset …“ absolut (Gerätezeitzone) + relativ, Quelle und Zeitstempel der
Meldung. Karten ohne Signal bleiben kurz (R9.7 bleibt). Degradierung auf Handy:
eine Spalte; Desktop darf zwei. Kein neuer Navigationspunkt — es ist dieselbe
Statusseite.

## 4. Aufgaben

- [x] **T95.1** (ADR-0178 samt Nachtrag, Captures als Fixtures) ADR (Contract-Erweiterung `source`, Probe-Intervall, GLM-
  Korrekturregel) + Fixture-Captures der GLM-API (secret-gescannt).
  → AC-P95-1
- [x] **T95.2** (29.12.: ohne Host-Berechnung, ADR-0178 Nachtrag) GLM/Zai-Erfassung mit Host-Berechnung der Reset-Zeit; Abweichung
  als Vermerk. → AC-P95-2
- [x] **T95.3** Anzeige-Pfad für claude/codex-Fenster mit rest/exaktem Reset
  (bestehende Meldungen, nur die volle Darstellung). → AC-P95-3
- [x] **T95.4** (29.12.: DeepSeek-Guthaben) PAYG-Konten: belegbare Quellen anschließen, Rest ehrlich.
  → AC-P95-4
- [x] **T95.5** Lokale Provider: Ø-Strom 5 h / 7 d aus P81-Daten.
  → AC-P95-5
- [x] **T95.6** Statuskarten in der PWA (mobil + Desktop), i18n, geteilter
  Format-Baustein mit dem Bestandsdialog. → AC-P95-6
- [x] **T95.7** E2E-Spec `status-kontingent.spec.ts`; Guide-Eintrag; P000-Eintrag
  für die Menschen-Abnahme. → AC-P95-6

## 5. Acceptance Criteria

- **AC-P95-1:** ADR angenommen; Contract-Änderung nur darin; Captures liegen als
  Fixtures; kein Test behauptet eine Provider-Formel ohne Capture-Beleg.
- **AC-P95-2:** Bei GLM zeigt die UI die host-berechnete Zeit; weicht die API ab,
  ist der abweichende Wert als unbelegt sichtbar; ohne Beleg kein Fenster.
- **AC-P95-3:** claude/codex zeigen je Fenster verbraucht, rest und exakte
  Reset-Zeit (Gerätezeitzone, relativ + absolut) mit Zeitstempel der Meldung.
- **AC-P95-4:** Kein erfundener Wert: „nicht gemeldet“ bleibt Text, nie 0 %;
  Probe-Intervall und Kosten der Probe stehen im ADR.
- **AC-P95-5:** Lokale Provider zeigen Ø-Watt 5 h/7 d aus P81-Daten; Verlaufs-
  lücken bleiben sichtbar; keine zweite Messquelle.
- **AC-P95-6:** Alles auf Handy und Desktop erreichbar, offline mit letztem
  Stand + Zeitstempel (K10); Spec grün; Hub-Neustart: alte Meldung mit Alter,
  nie „kein Kontingent“ aus Leere.


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P95-7:** Wenn GLM-API ändert Formate oder liefert weiterhin Müll. Die Korrektur ist an Captures festgemacht; deshalb Fixtures + schmale, datengetriebene Regel und die Option, auf „meldet nichts Belastbares“ zurückzufallen — nie raten, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM95-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P95-8:** Wenn Uhren-Zerritt (Host ↔ Anbieter ↔ Browser) und Zeitzone/DST. Gespeichert wird nur ISO UTC; die Gerätezeitzone ist Anzeigekleider, nicht Rechnungsweg; Host-Offset wird mitgeführt und ab einer Bandbreite als Warnung gezeigt, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM95-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P95-9:** Wenn Die Pollerei frisst selbst Kontingent oder Rate-Limits. Deshalb nur belegte Quellen, Intervall nur mit ADR-Begründung; Adapter-seitige Meldungen haben Vorrang vor aktiver Befragung, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM95-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P95-10:** Wenn Leere Snapshot-Tabelle nach Hub-Neustart wird als „kein Kontingent“ gelesen. Trennung von „nicht gemeldet“, „alt (seit …)“ und „gemeldet“, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM95-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P95-11:** Wenn Falscher Host beim Strom. Provider ≠ Host des Modells (Multi-Host-Flotte, P6); die Karte zeigt den Host, auf dem die Session laut Sitzungskopf läuft, und benennt ihn, dann muss das System (laut Epic-Scope) sicherstellen: die dokumentierte Mitigation greifen und der Fehler fail-loud sichtbar sein (← PM95-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

## 6. Premortem

1. **PM95-1 GLM-API ändert Formate oder liefert weiterhin Müll.** Die Korrektur ist an
   Captures festgemacht; deshalb Fixtures + schmale, datengetriebene Regel und
   die Option, auf „meldet nichts Belastbares“ zurückzufallen — nie raten.
2. **PM95-2 Uhren-Zerritt (Host ↔ Anbieter ↔ Browser) und Zeitzone/DST.** Gespeichert
   wird nur ISO UTC; die Gerätezeitzone ist Anzeigekleider, nicht Rechnungsweg;
   Host-Offset wird mitgeführt und ab einer Bandbreite als Warnung gezeigt.
3. **PM95-3 Die Pollerei frisst selbst Kontingent oder Rate-Limits.** Deshalb nur
   belegte Quellen, Intervall nur mit ADR-Begründung; Adapter-seitige Meldungen
   haben Vorrang vor aktiver Befragung.
4. **PM95-4 Leere Snapshot-Tabelle nach Hub-Neustart wird als „kein Kontingent“
   gelesen.** Trennung von „nicht gemeldet“, „alt (seit …)“ und „gemeldet“.
5. **PM95-5 Falscher Host beim Strom.** Provider ≠ Host des Modells (Multi-Host-Flotte,
   P6); die Karte zeigt den Host, auf dem die Session laut Sitzungskopf läuft,
   und benennt ihn.

## 7. Definition of Done

AC-P95-1 bis -6 durch benannte Tests belegt; `lint`, `typecheck`,
`check:context`, `check:arch` grün; `npm run gate` lokal grün und GitHub-
Actions-Lauf (`verify`, `nightly`-Messlatte) auf dem Abschluss-PR grün; jede
neue Ansicht/ jeder Ablauf mit Spec in `e2e/specs/`; Gerät-/Menschen-Abnahme
nach P000 verschoben (Eintrag dort); Guide-Eintrag und Navigations-/
Einstellungen-Erreichbarkeit; Tracker-Issue angelegt und gesichtet
(`docs/issues.md`).

## 8. Abschluss und Retro (28.12.2026)

Umgesetzt auf der bestehenden Provider-Seite (Seitenleiste „System“ → Provider-Status), ohne neuen Navigationspunkt.

| AC | Stand | Beleg |
|---|---|---|
| AC-P95-1 | teilweise: ADR-0178 angenommen, Contract unverändert; GLM-Captures fehlen | `docs/adr/0178-…`, sim/P0041 |
| AC-P95-2 | offen, ausgelagert | sim/P0041 |
| AC-P95-3 | erfüllt: je Fenster verbraucht, Balken, Rest, Neustart absolut (Gerätezeitzone mit Kürzel) und relativ, Alter der Meldung | `e2e/specs/status-kontingent.spec.ts` (AC-P95-3/-5/-11) |
| AC-P95-4 | erfüllt für bestehende Quellen: „noch keine Kontingentmeldung“ / „meldet kein Kontingent“ bleiben Text, nie 0 %; keine neue Abfrage | `apps/pwa/test/features/status/provider-facts.test.ts`, `e2e/specs/provider-status.spec.ts` |
| AC-P95-5 | erfüllt: Ø-Watt und kWh für 5 h/7 d nur aus dem P81-Verlauf; Lücken als gemessene Zeit benannt | `apps/pwa/test/features/status/engine-power.test.ts` |
| AC-P95-6 | erfüllt: Handy und Desktop ohne Querscrollen; Neustart zeigt die alte Meldung mit Alter | `status-kontingent.spec.ts` (AC-P95-6), `session-manager-lifecycle.test.ts` (AC-P95-10) |
| AC-P95-8 | erfüllt für die Anzeige: gespeichert nur ISO-UTC, Zone nur in der Anzeige; ein Host-Uhrversatz wird nicht gemessen | ADR-0178 §3 |
| AC-P95-9 | erfüllt: keine aktive Abfrage hinzugefügt | ADR-0178 §5 |
| AC-P95-10 | erfüllt | `usage-snapshot-file.ts`, Test „AC-P95-10 …“ |
| AC-P95-11 | erfüllt: Karte nennt den messenden Rechner; nackte IP ergibt „keinem gemessenen Rechner zugeordnet“ statt Hub-Wert | `engine-power.test.ts`, Spec |
| AC-P95-7 | offen mit GLM (P0041) | — |

**Was gut lief:** Der Lesepfad aus P128 (Angaben mit Quelle, Zeit, Gültigkeit) trug Balken und Strom ohne Contract-Änderung.
**Was nicht lief:** GLM und DeepSeek hängen am Vermittler; der Vorschlagsweg aus der Session (`hubctl zugang vorschlagen`) ist für diese Session gesperrt.
**Action Items:** (1) Mensch legt die zwei Vermittler-Regeln an (P0041). (2) Danach Captures und T95.2/T95.4 als Ergänzung zu ADR-0178. (3) Host-Uhrversatz (AC-P95-8) messen, sobald GLM die Host-Berechnung braucht.

**Nachtrag 29.12.2026:** Nach den zwei Vermittler-Regeln sind T95.2 und T95.4 umgesetzt. AC-P95-1 erfüllt (Captures
als Fixtures), AC-P95-2 abweichend erfüllt (kein Fensterbeginn in der Antwort, daher Plausibilitätsfilter statt
Host-Berechnung), AC-P95-7 erfüllt (unbekannte oder unglaubwürdige Antwort zeigt den Grund statt eines Werts).
Beleg: `apps/hub/test/features/harness/account-quota.test.ts`, `e2e/specs/status-kontingent.spec.ts`.
