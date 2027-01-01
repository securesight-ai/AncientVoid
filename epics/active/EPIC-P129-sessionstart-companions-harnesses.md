# EPIC-P129 — Sessionstart, Companions und Harness-Vergleich

**Status:** offen, in Umsetzung, Ersatzplanung vom 28.12.2026 · **Phase:** P129 · **Dauer:** je Integrationspaket nach Kompatibilitätstest schätzen. · **Tracker:** [#2143](https://github.com/securesight-ai/AncientVoid/issues/2143)
**Abhängigkeit:** [P128](../done/EPIC-P128-arbeitsplatz.md) ist abgeschlossen. Die Abnahmen T000.82–85 sind in [P000](../EPIC-000-testsuite-fuer-menschen.md) erledigt.

Startcheck 28.12.2026 auf 72d2db511. #1958 und #1959 vor Umsetzung bis 9a40e70ef übernommen.
Parallel läuft eine Epic-Bestandsaufnahme. Der frühere Decepticon-Entwurf und T000.81 entfallen.

## 1. Ziel

Vom Handy eine Aufgabe ohne Eingabeverzug starten. Eine nachvollziehbare Kombination aus Harness,
Modell und Reasoning wählen, nur benötigte Ressourcen belegen und die Oberfläche persönlich gestalten.

## 2. Scope

PWA, Hub, Contracts, Adapter, Anleitung und Evaluation. Eigene laufende ARTEX- oder Strix-Dienste
pro Nutzer verbinden. Kein Deployment, keine Steuerung von Pentest-Läufen, keine automatische
Installation von CLIs, keine Weitergabe von Prompts an die öffentliche Rangliste. Bestehende
Integrationen und gespeicherte Sessions bleiben lesbar. P30 und P31 bleiben zurückgestellt.

## 3. Design

### Sessionstart und Übersicht

Desktop-Dialog und mobile Vollbildansicht nutzen die aktuellen Design-Tokens. Projekt, Branch und
Arbeitsplatz oben, Prompt im Fokus, Anhänge, Skill und Sprache am Feld, darunter Empfehlung oder
manuelle Auswahl, Worktree, Rechte und aufklappbare Details. Start bleibt bei offener Tastatur
erreichbar. Bestehende Loop-, Remote- und Bestätigungswege erhalten. Texteingabe lokal isolieren,
Entwurf nach 400 ms Ruhe sowie beim Verlassen sichern. Nach Erfolg ausstehende Schreibvorgänge
verwerfen. Eingabe bis zum nächsten sichtbaren Frame vor und nach dem Umbau messen.

Genau eine sichtbare Aktion zum Herauslösen der Session, einzelne Ansichten im Menü.
Quell-Link bei Übergabe zeigt Titel und führt zur richtigen Session auf demselben Host.
Gruppen unabhängig per Tastatur und Touch falten, Anzahl und Freigabehinweis sichtbar halten.
Fertig von Ruhig unterscheiden, keine Doppelzählung. Suche öffnet Treffer nur vorübergehend.

### Persönliche Einstellungen

Galerie mit Upload, Editor, Vorschau, Aktivierung, Umbenennen, Entfernen und Rückkehr zu Nyx.
ZIP enthält companion.json (Version, Name, Zustände, Frameanzahl und Dauer), atlas.png und
preview.png. Vorlage mit transparentem Streifen 2112 × 64 px, 64 px je Bild. Reihenfolge
idle 7, listening 5, approval_pending 4, executing 6, success 3, error 4, offline 4.
Editor ordnet Einzelbilder und Animationen zu, regelt Tempo und exportiert das Paket.
Anleitung mit Download, Beispielbildern, Bildprompts, Fehlerhilfe und Prüfung aller sieben Zustände.
Nur erlaubte Dateien, feste Größen- und Pixelgrenzen auch nach Entpacken, keine Pfade, Skripte oder
externen Ressourcen. Bewegungsreduktion und Offline-Anzeige erhalten.

Je Konto unter Einstellungen → Verbindungen ARTEX oder Strix auswählen, laufenden Dienst über
freigegebenes Ziel und persönliche Vermittlerreferenz zuordnen, Verbindung testen, speichern,
Status und vorhandene Berichte lesen, ändern und trennen. Keine Geheimnisse im Browser oder Log.
Zugriffe serverseitig an die Identität binden, auch bei Cache, Export und Widerruf. Keine fremden
Ziele oder Weiterleitungen zulassen. Fehlende Berechtigung und Ausfall unterscheidbar anzeigen.

### Harnesses und Evaluation

Statischer Katalog für Fähigkeiten, Version und Installationsstatus. Prüfung auf Anfrage mit Cache.
Modul erst bei Benutzung laden, gleichzeitige Imports bündeln, nach Fehler erneut versuchen.
Laufzeit pro aktiver Session verwalten, nach letzter Nutzung Ressourcen freigeben. ESM-Cache
bei Messungen berücksichtigen, schwere Module in beendbaren Workern isolieren. Evaluation mit
begrenzter Warteschlange, standardmäßig seriell. Keine Versionsprozesse beim Anzeigen der Liste.

Öffentliche [Benchmarkdaten](https://huggingface.co/spaces/harness-hub/harness-leaderboard)
versioniert lokal puffern. Quelle, Datum, Modellversion, Effort, Harness-Version, Versuche,
Unsicherheit, Kosten und Zeit anzeigen. Eigene Repo-Läufe mit Tests, Regelkonformität,
Korrekturen, Tokens, menschlichen Eingriffen und optionalem Feedback getrennt ausweisen.
Gleiche Aufgaben und Bedingungen vergleichen. Aufgabentypen Bugfix, Feature, Refactoring,
Architektur, Review, Frontend, Terminal, Dokumentation, Recherche und Langlauf separat auswerten.
Keine Ableitung unbelegter Spezialfähigkeiten aus dem Gesamtscore.

Reiter Harnesses mit Filtern für Aufgabe, Modell, Effort, Verfügbarkeit und lokale Daten.
Kosten-Qualitäts-Diagramm und Rangliste. Innerhalb vergleichbarer Läufe normierte Qualität,
Kostenersparnis und Geschwindigkeit gewichten (Vorgabe 60/25/15, einstellbar). Gleichstände
und Datenlücken sichtbar machen. Empfehlung begründen, per Klick in den Startdialog übernehmen,
manuelle Auswahl respektieren.

## 4. Aufgaben

- [ ] T129.1 Eingabeverzug reproduzieren, messen und beheben (K2, K7).
  [Messung vom 31.12.](../../docs/messlauf/2026-12-31-p129-eingabe.md) · Entwurf nach Wiederöffnen geprüft. Abnahme mit `P129_K2=1` auf ruhigem Prüfstand fehlt.
- [x] T129.2 Header, Quellnavigation und Gruppen in Übersicht und Sessionliste prüfen und korrigieren (K1, K2).
- [x] T129.3 Startdialog für beide Formate umbauen und bestehende Abläufe prüfen (K1, K2, K6).
- [x] T129.4 Companion-Format, Galerie, Editor, Vorlage und Anleitung liefern (K2, K5, K7).
- [ ] T129.5 Persönliche Dienstverbindungen und Kontentrennung testen (K7, K9, K10).
- [ ] T129.6 Katalog und bedarfsgeladene Adapter samt Lastvergleich implementieren (K5, K7, K8).
- [ ] T129.7 Benchmarkimport, eigene Prüfläufe, Diagramm und Vergleich umsetzen (K5, K9).
- [ ] T129.8 Zuerst Qwen Code, Kimi Code, Mistral Vibe, Goose und Cline prüfen und integrieren,
  danach OpenHands, Crush, mini-swe-agent und OpenClaw. DeepSeek Harness und oh-my-pi über
  vorhandene ACP-Presets verifizieren. Je Kandidat Protokoll, Rechte, Abbruch, Testkit,
  Verfügbarkeit und Start im Dialog belegen. Inkompatibilität bleibt offen (K1, K5, K9).
- [x] T129.9 Empfehlung mit dem Startdialog verbinden und Ende-zu-Ende prüfen (K2, K10).
- [x] T129.10 Geräteabnahme → nach P000 verschoben (T000.88).

## 5. Abnahmekriterien

### Stand 28.12.2026 auf 765298a03 mit lokalen Änderungen

[Messbericht für K2 und K8](../docs/messlauf/2026-12-28-p129-katalog.md). Beide K8-Funktionsproben ohne Sequenzlücken, Ruhegrenze überschritten.

- T129.1 bis T129.3. Eingabe und Entwurf isoliert. `startdialog.spec.ts` und
  `prompt-draft.test.ts` prüfen das Speichern. [P0039](../sim/P0039-startdialog-schreibt-bei-jedem-tastendruck.md)
  dokumentiert die Messung samt Ausreißer. `sessions-modal.spec.ts`, `start-warteschlange.spec.ts`,
  `herausloesen.spec.ts` und `uebergabe-modal.spec.ts` prüfen die Bedienung. Der Quellknopf
  öffnet den Ursprung der Übergabe. `fleet.spec.ts` bestätigt den Rückweg auf dem entfernten Hub.
- T129.4. [Anleitung](../docs/companions.md), lokale Galerie, ZIP und Editor.
  `companion.spec.ts` prüft Vorlage, Import, Namenswechsel, ungültige Bildzeit und Rückkehr zu Nyx.
- T129.5. [Konfiguration](../docs/adapters.md#persönliche-berichtsseiten) pro authentifiziertem
  Gerätelabel. `connections/routes.test.ts` prüft zwei Identitäten, Widerruf, 403 und Ausfall. Nur Status und externer
  Berichtslink. Persönliche Vermittlerreferenzen und kontoweite Zuordnung fehlen.
- T129.6. [ADR-0177](../docs/adr/0177-adapter-katalog-und-laufzeit.md) und
  [P0037](../sim/P0037-leerlaufkosten-durch-harness-registrierung.md) dokumentieren Katalog
  und Messung. Fremdmodule bleiben beim bisherigen Verhalten. Ein geladener Treiber bleibt
  im ESM-Cache. Die Statusseite lädt Modellkataloge einzeln auf Anfrage und prüft Versionen
  seriell mit 30 Sekunden Cache (`use-providers.test.ts`, `inventory.test.ts`, `provider-status.spec.ts`).
  Der Evaluationsstarter hat einen aktiven und einen wartenden Platz. Bei Neustart gelten beide als
  unterbrochen (`evaluation-launcher.test.ts`, `evaluation.spec.ts`). Prozessisolation bleibt offen.
- T129.7 und T129.9. [Import und Vergleich](../docs/adapters.md#harnesses-vergleichen),
  `harness-ranking.test.ts`, `evaluation-summary.test.ts` und `harness-vergleich.spec.ts`.
  Übernahme und manuelle Änderung mit Testdaten auf beiden Formaten bestanden.
  Echtdaten, automatische Aktualisierung und vollständige Aufgabenklassifikation fehlen.
- T129.8. Acht weitere experimentelle ACP-Presets. `optional-presets.test.ts` nutzt
  einen Testagenten. Isoliertes ACP-initialize ohne Modellauftrag gelang lokal mit
  oh-my-pi und DeepSeek Harness. Das lokale qwen antwortete nicht per ACP.
  Sieben weitere CLIs fehlen. Echte Modellläufe und mini-swe-agent bleiben offen.

### Abnahme

- AC-P129-1 Wenn 10.000 Zeichen im Feld stehen, bleibt p95 weiterer Eingaben unter 50 ms auf
  dokumentiertem Testgerät. Schließen erhält den letzten Stand, Absenden leert ihn dauerhaft
  (← PM129-1). Beweis: Playwright-Eingabemessung und Entwurfstest mit kontrollierter Uhr.
- AC-P129-2 Wenn eine Quelle fehlt, erklärt die Ansicht den Ausfall (← PM129-2).
  Beweis: uebergabe-modal.spec.ts mit lokaler, entfernter und gelöschter Quelle, Fenster- und Gruppentests nach Reload.
- AC-P129-3 Wenn die Tastatur öffnet, bleiben Eingabe und Start sichtbar (← PM129-3).
  Beweis: mobile und breite Playwright-Ansicht mit Anhängen, Sprache und Rechteabfrage.
- AC-P129-4 Wenn ein Paket ungültig ist, bleibt die aktive Figur erhalten (← PM129-4).
  Beweis: Importgrenzfälle, Editor-Rundlauf und Vorschau aller Zustände.
- AC-P129-5 Wenn Konto B eine Referenz von A verwendet, wird der Zugriff verweigert (← PM129-5).
  Beweis: Routentests mit zwei Konten, beiden Diensttypen, Widerruf und Ausfall.
- AC-P129-6 Wenn 50 Harnesses registriert sind, starten im Leerlauf null Harness-Prozesse
  und null Adapterimporte (← PM129-6). Beweis: Importzähler, paralleler Start, Abbruch,
  Neustart und Vergleich von Startzeit, RAM, CPU und Prozesszahl gegen einen Eintrag.
- AC-P129-7 Wenn die Quelle ausfällt, bleibt der letzte gültige Stand mit Datum sichtbar
  (← PM129-7). Beweis: Importtests mit Schemawechsel und Offline-Test.
- AC-P129-8 Wenn ein CLI fehlt, bleibt der Rest startbar (← PM129-6).
  Beweis: Adapter-Testkit und Sessionstart je Kandidat, übersprungene Tests gesondert ausweisen.
- AC-P129-9 Wenn keine vergleichbaren Daten vorliegen, gibt es keinen behaupteten Sieger
  (← PM129-7). Beweis: Ranking-Fixtures, Gewichtungswechsel und Start mit manueller Übersteuerung.

## 6. Premortem

- PM129-1 Ein verzögertes Speichern überschreibt den nächsten Entwurf. Schreibauftrag je Dialog abbrechen.
- PM129-2 Gleichnamige Sessions auf zwei Hosts führen zum falschen Ziel. Host und ID zusammen testen.
- PM129-3 Die mobile Tastatur verdeckt Aktionen. Sichtbaren Viewport und Fokuswechsel prüfen.
- PM129-4 Ein komprimiertes Paket überlastet das Gerät. Vor Aktivierung begrenzt dekodieren.
- PM129-5 Ein gemeinsamer Cache zeigt fremde Berichte. Identität und Verbindung getrennt prüfen.
- PM129-6 Die Verfügbarkeitsprüfung startet alle CLIs. Katalog ohne ausführbare Importe prüfen.
- PM129-7 Ein neuer Datenstand vermischt Aufgaben. Versionen und Vergleichsgruppen vor Übernahme validieren.

## 7. Definition of Done

Alle Agentenaufgaben und AC mit Messwerten und benannten Tests belegt. Gemeinsame Verträge zuerst,
ADR bei Adapter-, Event- oder Worker-Änderung. Lint, Typecheck, betroffene Specs, npm run gate
und K8 lokal grün. Review über sechs Dimensionen, PR mit grünem verify, E2E und K8 gemäß
ADR-0169 im Nightly nachverfolgen. Keine übersprungenen Tests als Erfolg zählen.
