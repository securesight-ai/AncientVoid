# Störfall-Kriterien (EARS If–then)

**Art:** referenz

Schreibkonvention für Epic-Premortems und Acceptance Criteria
([EPIC-P98](../epics/done/EPIC-P98-ears-stoerfall-kriterien.md)). Kein Parser, kein
Lint, kein Manifest — nur lesbare Paarung Risiko ↔ Prüfung. Musterquelle ist
diese Seite; Skills und Vorlagen verweisen hierher, zitieren die Muster nicht
nach.

## Zweck

Jeder Premortem-Punkt, der ein **unerwünschtes Verhalten im Störfall** beschreibt,
bekommt mindestens eine Akzeptanzbedingung der Form
„Wenn ⟨Störfall⟩, dann muss ⟨System⟩ ⟨Reaktion⟩“ (EARS *unwanted behaviour*,
Mavin et al. 2009). Die Zeile nennt den Beweis (Test, Spec, Sichtung).

Messlatten dort, wo der Störfall sie berührt: **K7**, **K8**, **K9**, **K10**.

## Fünf Muster, ein Einsatz je Satz

| EARS-Muster | Form | Wann hier verwenden | Beispiel |
|---|---|---|---|
| Ubiquitous | „Das ⟨System⟩ muss ⟨Verhalten⟩" | Dauerhaftes Verhalten, keine Bedingung | Der Hub muss jede Karte mit Herkunfts-Hash ausliefern. |
| When (Ereignis) | „Wenn ⟨Ereignis⟩ eintritt, muss das ⟨System⟩ ⟨Reaktion⟩" | Reaktion auf ein bestimmtes Ereignis | Wenn ein Worktree entfernt wird, muss die Karte „Arbeitsordner entfernt" zeigen. |
| While (Zustand) | „Solange ⟨Zustand⟩, muss das ⟨System⟩ ⟨Verhalten⟩" | Verhalten während eines Zustands | Solange ein Nightly-Lauf läuft, müssen neue Sessions den Wartepfad nehmen. |
| **If–then (Störfall)** | „**Wenn ⟨Störfall⟩, dann muss ⟨System⟩ ⟨Reaktion⟩**" | **Jeder Premortem-Störfall erzeugt mindestens einen solchen Satz** | Wenn der Adapter-Token während eines Zugs abläuft, dann muss der Hub den Zug mit `auth_expired` beenden und keine Teilereignisse als fertig markieren. |
| Where (Kontext) | „Sofern ⟨Kontext⟩, muss ⟨System⟩ ⟨Verhalten⟩" | Nur auf einer Plattform/Fläche | Sofern die Session auf einem Fremdhost läuft, muss der Download über die Fleet-Strecke gehen. |

Satzbau: ein Satz = eine Bedingung = ein Beweis; ⟨System⟩ ist ein benanntes
Modul; ⟨Reaktion⟩ ist beobachtbar (Statuscode, Ereignis, sichtbarer Zustand,
Logzeile); kein „sollte", kein „nach Möglichkeit"; **fail-loud** statt stillem
Kürzen.

## Paarung Premortem ↔ Akzeptanz

- Premortem-Punkte tragen IDs je Epic: `PM98-1`, `PM98-2` … (nicht global).
- If–then-Bedingungen tragen die Rückreferenz und den Beweis, z. B.
  `**AC-Pn-k:** Wenn …, dann muss … (← PMn-2). Beweis: e2e/specs/<name>.spec.ts`.
- Ein Premortem-Punkt **ohne** If–then ist entweder (a) **Planungsunsicherheit,
  kein Störfall** — so in der Premortem-Zeile benannt — oder (b) eine Lücke fürs
  Review. Still bleiben ist nicht erlaubt.
- Bestehende ACs bleiben; neue bekommen die nächste freie `k`-Nummer.
- Abgeschlossene Epics werden nicht umgeschrieben.

## Störfall-Kategorien (Prompts vor dem Schreiben)

Netz · Prozess-Tod/Neustart · Speicher voll · Token/Quota abgelaufen · Zeit/Timer
(Sommerzeit, Rückstellung) · Parallelität/Race (K7, K8) · Gerät offline (K10) ·
Rechtegrenze (K9) · Fremdeingabe (Datei, Link, Eingabe) · Teilausfall (ein Adapter,
ein Host) · **Struktur/Umzug** (Modul als umgezogen gemeldet, while die Kartei bleibt;
Prüfungen wandern nicht mit; eine Instanz wird heimlich verdoppelt).

Muster für die letzte Kategorie: „Wenn ein Modul als umgezogen gilt, dann muss die
Kernkartei fehlen **und** die Prüfungen unter der Feature-Prüffläche zählen — sonst
bleibt das Gate rot." Der Beweis ist hier meist ein Wächter (`check:core-migration`,
`check:arch`), nicht nur ein Test: bei Struktur-Störfällen ist die Prüfung die
Reaktion.

Wer eine Kategorie im Premortem nicht benennt, muss sie nicht ergänzen — muss
sie aber kurz geprüft haben.

## Erhebung der Kennzahlen

Basis und Vergleich für die Messhypothese (vier Wochen nach Nachrüstung).

```bash
# If–then-Zeilen in ACs offener Epics (Heuristik wie EPIC-P98 §3.1)
rg -c -i 'AC-P[0-9.]+-[0-9]+.*(Wenn |Falls |If |When )' epics/*/EPIC-P*.md

# Premortem-IDs je Datei
rg -c 'PM[0-9]+-[0-9]+' epics/*/EPIC-P*.md

# Offene Epics (Statuslogik)
node scripts/epic-status.mjs | rg 'offen:'
```

| Kennzahl | Basis (30.11.2026) | Nach Nachrüstung (03.12.2026) | Vergleich (T98.5, 31.12.2026) | Quelle |
|---|---|---|---|---|
| If–then-Bedingungen je offenen Epic | 0,35 (alle Epics) | 5,16 (25 offene Epics; 129 If–then; 127 Störfall-PM, 14 Planungsunsicherheiten) | 6,00 (192 Treffer in 32 offenen Dateien vor Nacharbeit) | `rg` / Zählskript oben |
| Geschlossene Bugs der Klasse „Störfall nicht spezifiziert" | nicht erhoben | Erhebung startet mit dieser Doku (Hinweis im Bug-Text) | 0 explizite Markierungen in bugs/ | Bug-Triage (`area` + Hinweis) |
| Wiedervorlagen im Review wegen unklarer AC | nicht erhoben | Erhebung startet mit dieser Doku | 0 explizite Treffer in 334 Kommentaren, 0 Inline-Kommentare | PR-Review-Notizen |

**Entscheidung am 31.12.2026** Die Konvention bleibt ohne zusätzlichen Lint.
Gezählt wurde auf c497dfda4 mit dem Ausdruck aus §3.1 von P98 in active, on-hold,
planned und P000, ohne done. 192 / 32 gegenüber 129 / 25 beschreibt die Textabdeckung
bei verändertem Bestand. Eine Zeile kann mehrere Risiken behandeln oder eine Bedingung
nur erwähnen. Darum wurden insbesondere P102, P111, P121 und P127 einzeln geprüft.

Für die zwei anderen Zeilen fehlt die Ausgangsmessung. In den Bug-Akten wurde die
Klassenbezeichnung gesucht. Die GitHub-Endpunkte issues/comments und pulls/comments
wurden ab 03.12.2026 00 UTC vollständig durchblättert. Gesucht wurden „unklare“ und
„AC“ oder „Akzeptanz“ im Abstand von höchstens 15 Zeichen, umgekehrt „unklar“.
Andere Formulierungen und eigenständige Review-Texte sind nicht erfasst. Aus null
Markierungen lässt sich weder ein Rückgang noch Fehlerfreiheit ableiten.

## Review 07.12.2026 (Drift-Prüfung)

40-Commits-Schwelle der Frischhalte-Regel überschritten (Epics und
`epic-creation`-Skill seit letzter Berührung). Geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert; die Vorlage im
  `epic-creation`-Skill verlangt weiterhin Premortem-ID, If–then mit `← PMn-k` und
  Beweis — oder die ausdrückliche Einordnung „Planungsunsicherheit, kein Störfall".
  Kein Auseinanderlaufen von Doku und Vorlage.
- Neu seit der letzten Berührung ist nur eine Kategorie (Struktur/Umzug, oben
  ergänzt); die übrigen Kategorien decken die neuen Epics (Fremdhost/Fleet,
  Sandbox und Not-Stopp, PWA-Flächen) weiterhin ab — sie sind Fälle von
  Teilausfall, Rechtegrenze und Gerät offline, keine neuen Muster.
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 157 If–then-ACs in
  32 Dateien, 171 verschiedene Premortem-IDs, 31 offene Epics → ≈ 5,1 If–then je
  offenem Epic (Basis 0,35; nach Nachrüstung 5,16). Der Vergleich nach T98.5 bleibt
  auf ~28.12.2026 angesetzt — diese Zeile ist keine Vorab-Auswertung.

## Review 08.12.2026 (Drift-Prüfung)

Zählerstand 39 von 40 (Epics und `epic-creation`-Skill seit letzter Berührung),
geprüft bevor die anstehenden P106-Belege die Schwelle reißen. Geprüft und für
gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert, die Doku selbst seit dem
  Review am 07.12. nicht angefasst. Die Vorlage im `epic-creation`-Skill ist ohne
  Commits dazwischen und verlangt weiterhin Premortem-ID, If–then mit `← PMn-k`
  und Beweis oder die ausdrückliche Einordnung „Planungsunsicherheit, kein Störfall“.
- Seitdem berührt: EPIC-P106 (Kreuzbelege, T106.44), EPIC-P94, die Epic-Liste und
  ein neues Epic, EPIC-P109 (Demo-Build). Dessen Störfälle sind Leck nach draußen,
  echte Daten in der Fixture, Drift zwischen Build und Inventar und Missbrauch des
  Tour-Signals — Fälle von Fremdeingabe, Rechtegrenze und Struktur/Umzug; keine
  neue Kategorie.
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 173 If–then-ACs in
  35 Dateien, 188 verschiedene Premortem-IDs, 34 offene Epics → ≈ 5,1 If–then je
  offenem Epic. Der Vergleich nach T98.5 bleibt auf ~28.12.2026 angesetzt.

## Review 10.12.2026 (Drift-Prüfung)

Schwelle überschritten (42 von 40; Epics und `epic-creation`-Skill seit dem 08.12.),
`check:context` und damit `verify` waren auf main rot. Geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert. Der `epic-creation`-Skill hat
  seit dem 08.12. keine Commits; die Drift kommt allein aus `epics/`.
- Seitdem berührt: EPIC-P106 (Belege, M5), EPIC-P109, EPIC-P110 (Netz-Cockpit) und
  EPIC-P111 (Swarm-Teams über das private VPN). Deren Störfälle (Netz, Gerät offline,
  Fremdeingabe, Rechtegrenze, Struktur/Umzug) sind Fälle bestehender Kategorien,
  keine neue.
- Zwischenstand der Heuristik oben: 179 If–then-ACs in 36 Dateien, 124 Premortem-IDs
  (gezählt mit `rg -oh | sort -u`; nicht vergleichbar mit der Zählweise vom 07./08.12.).
  Der Vergleichslauf nach T98.5 bleibt auf ~28.12.2026 angesetzt.

## Review 12.12.2026 (Drift-Prüfung)

Schwelle überschritten (41 von 40; Epics seit dem letzten Review),
`check:context` blockierte den PR-Gate. Review 12.12.2026 — geprüft und für
gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert; `epic-creation` ohne neue
  Commits seit dem 08.12. Drift kommt aus `epics/` (vor allem EPIC-P112
  Architektur Note 1: Backend-Abschluss T112.53–T112.58, Hub N10/N16 am Ziel).
- Die Störfälle in P112 (falsche Schicht, stille Baseline, fehlende Messung)
  fallen unter bestehende Kategorien Struktur/Umzug und Fail-loud — keine neue
  Kategorie.
- Der Vergleichslauf nach T98.5 bleibt auf ~28.12.2026 angesetzt.

## Review 15.12.2026 (Drift-Prüfung)

Schwelle überschritten (42 von 40; Epics seit dem Review vom 12.12.),
`check:context` blockierte den PR-Gate. Review 15.12.2026 — geprüft und für
gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert; `epic-creation` ohne neue
  Commits. Drift kommt aus `epics/` (EPIC-P112: Belege und Statuszeilen der
  Feature-Schichten T112.84–T112.100, T112.115).
- Die P112-Störfälle (falsche Schicht, stille Baseline, fehlende Messung) fallen
  weiter unter Struktur/Umzug und Fail-loud — keine neue Kategorie.
- Der Vergleichslauf nach T98.5 bleibt auf ~28.12.2026 angesetzt.

## Review 17.12.2026 (Drift-Prüfung)

`main` steht bei 40 von 40 — der nächste Commit in `epics/` reißt die Schwelle;
`check:context` war auf dem Merge-Ref von PR #1363 rot (42 von 40). Review
17.12.2026 — geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert; `epic-creation` ohne neue
  Commits seit dem 15.12. Die Drift kommt aus `epics/`: Belege und Statuszeilen in
  P112, P113, P114 und P103, die Epic-Liste — und fünf neue Epics: P113
  (Repo-Audit), P114 (Sitzungsregeln, Skill-Vorschläge), P115 (Apps in der
  Kommandozentrale), P116 (Release und Versionierung), P117 (Multi-Modell-Sessions).
- Deren Störfälle sind Fälle bestehender Kategorien, keine neue: Regeln nach
  Kompaktierung verloren, nach Neustart doppelt, temporäre Wahl bleibt nach
  Fehler hängen (Prozess-Tod/Neustart, K7); Retry nach verlorenem Ack, spätes
  Ergebnis überschreibt den Abbruch, zwei Agenten an einer Datei
  (Parallelität/Race, K8); Seite täuscht Hub-Nachrichten vor, Dateiname als
  Einfallstor, veraltete Einstellung (Fremdeingabe); Review im Blindmodus, Vorschau
  gegen Versand, Geheimnis im Vorschlag (Rechtegrenze, K9); fehlendes Chunk,
  Anbieter ändert Frame-Regeln, Vault je Gerät (Teilausfall); altes Ziel wirkt
  offline weiter (Gerät offline, K10); stille Baseline, Vertrag ohne ADR, Skills
  laufen auseinander (Struktur/Umzug).
- **Berichtigt:** die „124 Premortem-IDs" vom 10.12. waren die Zeilenzahl der
  `rg`-Hilfe — `rg -oh` ist `--help`, nicht „ohne Dateinamen". Richtig gezählt
  (`rg -o --no-filename`): 232 verschiedene Premortem-IDs. Zwischenstand, nicht
  der Vergleichslauf: 216 If–then-ACs in 41 Dateien, 37 offene Epics → ≈ 5,8
  If–then je offenem Epic.
- Der Vergleichslauf nach T98.5 bleibt auf ~28.12.2026 angesetzt.

## Stichprobe vom 19.12.2026

[EPIC-P117](../epics/active/EPIC-P117-multi-modell-sessions.md) trennt bei PM117-2 zwei Störfälle. AC-P117-2 prüft
doppelte Zustellung bei Wiederholung auf zwei Geräten. AC-P117-4 prüft den
Absturz zwischen Versand und Bestätigung. Für beide Fälle nennt das Epic
eigene Tests. Bei mehreren Fehlerpfaden pro Risiko bleibt deshalb jeder
Pfad einzeln prüfbar.

## Verweise

- Skill-Vorlage: [`.claude/skills/epic-creation/SKILL.md`](../.claude/skills/epic-creation/SKILL.md)
- Arbeitsregel: [`AGENTS.md`](../AGENTS.md) (Zeile „Neue Phase")
- Epic: [`EPIC-P98`](../epics/done/EPIC-P98-ears-stoerfall-kriterien.md)

## Review 21.12.2026 (Drift-Prüfung)

`main` stand bei 40 von 40 (Commits in `epics/` und im `epic-creation`-Skill seit
letzter Berührung); `check:context` war auf dem Merge-Ref von PR #1548 rot (41 von 40).
Geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert. Der `epic-creation`-Skill hat
  seit dem 17.12. keinen Commit; die Vorlage verlangt weiter Premortem-ID, If–then mit
  `← PMn-k` und Beweis oder die Einordnung „Planungsunsicherheit, kein Störfall“.
- Die Drift kommt aus `epics/`: Belege und Statuszeilen (EPIC-P119, P96, P105, P100,
  DoD-Nachträge) und die neuen Störfall-ACs von EPIC-P100 (AC-P100-7…11, je mit
  `← PM100-k`). Sie folgen der Paarung Premortem ↔ Akzeptanz; keine neue Kategorie —
  die Fälle (Fremdeingabe, Stale-Register, Rechtegrenze) stehen schon oben.
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 238 If–then-ACs in 44
  Dateien, 41 Dateien mit Premortem-IDs, 40 offene Epics → ≈ 6,0 If–then je offenem
  Epic (Basis 0,35; nach Nachrüstung 5,16). Der Vergleich nach T98.5 bleibt auf
  ~28.12.2026 angesetzt — diese Zeile ist keine Vorab-Auswertung.

## Review 22.12.2026 (Drift-Prüfung)

`main` stand bei 46 von 40 (Commits in `epics/` und im `epic-creation`-Skill seit letzter
Berührung); `check:context` war auf jedem PR-Merge-Ref rot. Geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert. Der `epic-creation`-Skill hat seit dem
  letzten Review keinen Commit.
- Die Drift kommt aus `epics/`: Belegzeilen „nach Merge von PR #…“ zu EPIC-P112 (T112.129–149),
  Stände von EPIC-P116 und P114, der Abschluss von EPIC-P96, P100 und P105 und die Aufgaben
  der Nachprüfung vom 21.12. (Stufe F). Kein Commit fügt eine If–then-Zeile (`AC-Pn-k`) hinzu
  oder ändert die Paarung Premortem ↔ Akzeptanz; keine neue Störfall-Kategorie.

## Review 24.12.2026 (Drift-Prüfung)

`main` stand bei 40 von 40 (Commits in `epics/` und im `epic-creation`-Skill seit letzter
Berührung, 04508e24f am 22.12.); `check:context` war auf dem Merge-Ref jedes PR rot, der
`epics/` berührt (42 von 40, PR #1736). Geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert. Der `epic-creation`-Skill hat seit dem
  letzten Review keinen Commit.
- Die Drift kommt aus `epics/`: Epic-Liste, Stände und Belege (EPIC-P114 mit Abschluss und
  Retro, P115 mit T115.7, P116, P117, P102, P112, P000, P90) und die neuen Epics P121, P122,
  P123 und P124.
- Neue Paarungen folgen der Konvention: AC-P115-8 (← PM115-7) in P115; P122 mit PM122-1…3 am
  If–then und der vierte Punkt als Planungsunsicherheit; P123 mit PM123-1…9 am If–then und
  PM123-10 als Planungsunsicherheit; P124 mit PM124-1…6 am If–then und PM124-7 als
  Planungsunsicherheit. Die Störfälle sind Fälle bestehender Kategorien — Klartext im Rahmen
  (Fremdeingabe), Forge drosselt oder antwortet nicht, Gerät offline, Neustart mit Zustand
  (Prozess-Tod/Neustart, K7, K10), zwanzig gleichzeitige Messungen (K8), Ableitung in die
  falsche Schicht (Struktur/Umzug) —, keine neue.
- **Befund, offen:** EPIC-P121 (Host-Grenzwächter, Planungsentwurf) trägt fünf Premortem-Punkte
  ohne IDs und drei Akzeptanzkriterien ohne If–then-Form und ohne Rückreferenz. Nachzutragen
  beim Start von P121 (Startcheck des Epics): je Punkt die Paarung oder die Einordnung als
  Planungsunsicherheit.
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 224 Stellen der Form „Wenn …, dann
  …“ in 43 Epic-Dateien (gezählt mit `rg -o --no-filename 'Wenn .{0,240}dann (muss|darf|bleibt|zeigt|gilt|antwortet|endet)'`
  über `epics/*.md`; nicht vergleichbar mit den Zählungen davor), 273 verschiedene
  Premortem-IDs in 45 Dateien, 44 offene Epics (129 Epics, 85 mit „abgeschlossen“ in der
  Statuszeile) → ≈ 5,1 If–then je offenem Epic. Der Vergleich nach T98.5 bleibt auf ~28.12.2026
  angesetzt — diese Zeile ist keine Vorab-Auswertung.

## Review 27.12.2026 (Drift-Prüfung)

`main` stand bei 44 von 40 (Commits in `epics/` und im `epic-creation`-Skill seit dem
Review vom 24.12.2026); `check:context` war auf `main` selbst rot. Geprüft und für
gültig befunden:

- Die fünf Muster, der Satzbau und die Kategorien sind unverändert. Der
  `epic-creation`-Skill hat seit dem letzten Review keinen Commit.
- Die Drift kommt aus `epics/`: Abschlüsse von P104, P123, P125 und P126, Belege zu
  P112 (T112.138, T112.143–T112.146, T112.148–T112.150) und die neuen Epics P126
  und P127.
- Neue Paarungen folgen der Konvention: P125 mit PM125-1…6 am If–then und PM125-7
  als Planungsunsicherheit; P126 mit PM126-1…6 am If–then und PM126-7 als
  Planungsunsicherheit. Die Störfälle sind Fälle bestehender Kategorien — Rechtegrenze
  (K9, Fremdhost, `!` ohne Text), Fremdeingabe (Autokorrektur), K5 (Ausgabe über
  4 KB), Prozess-Tod/Neustart (K7) —, keine neue.
- **Befund, offen:** EPIC-P127 (Modellwechsel in jeder Kombination) trägt drei
  Premortem-Punkte, aber nur drei Akzeptanzkriterien für PM127-1 und PM127-2;
  PM127-3 (Verlauf passt nicht zum neuen Modell) hat kein If–then und keine
  Rückreferenz. Nachzutragen beim Start von P127 (Startcheck des Epics).
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 253 Stellen der Form
  „Wenn …, dann …“ in `epics/*.md` (gezählt mit `grep -c 'Wenn .\{0,240\}dann'`
  über `epics/*.md`; nicht vergleichbar mit den Zählungen davor). Der Vergleich
  nach T98.5 bleibt auf ~28.12.2026 angesetzt — diese Zeile ist keine
  Vorab-Auswertung.

## Review 28.12.2026 (Drift-Prüfung)

Der Zweig von PR #1923 stand bei 41 von 40 (Commits in `epics/` und im
`epic-creation`-Skill seit dem Review vom 27.12.2026, 808144642); `check:context`
war auf seinem Merge-Ref rot. Geprüft:

- Die fünf Muster, der Satzbau und die Kategorien sind unverändert. Der
  `epic-creation`-Skill hat einen Commit (5266372f9: Menschen-Aufgaben nur noch in
  EPIC-P000, T000-Verweise, K4-Gate); die Vorlage verlangt weiter `PMn-k`, If–then
  mit `← PMn-k` und Beweis oder die Einordnung „Planungsunsicherheit, kein Störfall“.
- Die Drift kommt aus `epics/`: das neue EPIC-P128 (Arbeitsplatz) und der
  Planungsentwurf EPIC-P129, EPIC-P000 (T000.77–T000.80, T000.87), Belege in P112, die
  Epic-Liste und die Teilumsetzungen von EPIC-P110 (T110.1, T110.3, T110.4, T110.6,
  T110.21–T110.23).
- P128 folgt der Konvention: 15 Premortem-IDs, If–then-ACs mit `← PM128-k` und Beweis
  (19 Rückbezüge). Seine Störfälle — Reihenfolge geht nach einem Update verloren, Datei
  ändert sich von außen oder der Host wechselt, eine Quelle fällt aus, ein fehlender Wert
  erscheint als Zahl — sind Fälle bestehender Kategorien (Neustart mit Zustand,
  Fremdeingabe, Teilausfall), keine neue.
- **Befund, nachgetragen am 28.12.2026:** EPIC-P110 (freigegeben am 09.12.2026, in
  Arbeit) trug neun Premortem-Punkte ohne IDs und neun ACs ohne If–then-Form und
  Rückreferenz; vier Verweise nannten „ADR-0150“, gemeint ist ADR-0154 (Netz-Zustand).
  Jetzt PM110-1…9 und AC-P110-10…19 je mit Rückreferenz und Beweis; die freigegebenen
  AC-P110-1…9 blieben unverändert. Die Störfälle sind Fälle bestehender Kategorien
  (Rechtegrenze: Die Sonde nimmt kein Kommando, der Traumlauf löscht nur mit Freigabe;
  Struktur/Umzug: falsche Schicht; Teilausfall: Ein Peer antwortet nicht), keine neue.
- **Befund, offen:** EPIC-P129 (Decepticon als Separatdienst, Planungsentwurf,
  gesperrt bis zum Nutzer-Review) trägt acht Premortem-Punkte ohne IDs und neun ACs
  ohne If–then-Form und Rückreferenz. Nachzutragen beim Start von P129 (Startcheck des
  Epics).
- Offen wie am 24. und 27.12.: EPIC-P121 (Premortem ohne IDs) und PM127-3 (kein
  If–then).
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 272 Stellen der Form
  „Wenn …, dann …“ in `epics/*.md` vor dem Nachtrag zu P110, 282 danach (Summe über die
  Dateien, gezählt mit `git grep -c 'Wenn .\{0,240\}dann'`), 134 Epic-Dateien, 34 offene
  Epics → ≈ 8,0 bis 8,3 If–then je offenem Epic. Der Vergleich nach T98.5 (EPIC-P98) ist
  nicht Teil dieses Reviews.

## Review 29.12.2026 (Drift-Prüfung)

Schwelle überschritten (41 von 40; Epics seit dem Review vom 28.12.), `check:context`
blockierte das `verify` von PR #2019. Review 29.12.2026 — geprüft und für gültig befunden:

- Die fünf Muster und der Satzbau sind unverändert. Der Großteil der Drift ist die
  Umordnung aus EPIC-P130: Die Epics liegen jetzt in `active/`, `planned/`, `on-hold/` und
  `done/`. Deshalb zeigen der Verweis auf EPIC-P98 und die beiden `rg`-Zählbefehle oben
  jetzt auf `epics/*/EPIC-P*.md` (vorher `epics/EPIC-P*.md`, das nach dem Umzug nichts mehr fand).
- Inhaltlich neu: EPIC-P131 (Inferenz-Seite, Sonde, Pool) und der Abschluss von EPIC-P128.
  Die Störfälle in P131 (Engine unbekannt = Startfehler, fehlende Werte nie erdichten,
  Pool misst im Stromweg) fallen unter Fail-loud und Teilausfall — keine neue Kategorie.
- Offen wie am 28.12.: EPIC-P129 (Premortem ohne IDs), EPIC-P121 und PM127-3.

## Review 29.12.2026, Nachtrag (Drift-Prüfung zu EPIC-P131)

Der Änderungszähler stand bei 41 von 40 (Commits in `epics/` und im `epic-creation`-Skill seit dem Review vom
28.12.2026); `check:context` war auf dem Zweig von T131.5 rot. Ein Review desselben Tages (oben, PR #2019)
deckt die Umordnung aus EPIC-P130; dieser hier das neue EPIC-P131. Geprüft:

- Die fünf Muster, der Satzbau und die Kategorien sind unverändert. Der `epic-creation`-Skill hat
  seit dem 28.12. einen Commit (294c0afc5: Pfade nach der Umordnung der Epics-Ordner), die Vorlage
  verlangt weiter `PMn-k`, If–then mit `← PMn-k` und Beweis oder die Einordnung
  „Planungsunsicherheit, kein Störfall“.
- Die Drift kommt aus `epics/`: das neue EPIC-P131 (Planungs-PR #1996, Go der Entwicklerin am
  selben Tag) mit Nachträgen bis T131.4 (PRs #2021, #2022, #2024, #2027), die README-Indexzeile,
  T000.90 in EPIC-000 und die Umordnung in `active/`, `planned/`, `done/` aus EPIC-P130.
- P131 folgt der Konvention: PM131-1 … PM131-11 mit IDs; If–then-ACs mit `← PM131-k` und Beweis
  (zehn Rückbezüge, 20 If–then-Zeilen in 21 ACs); PM131-8 ist ausdrücklich „Planungsunsicherheit,
  kein Störfall“. Nachträge während der Umsetzung ändern eine Zahl an einer AC nur mit Messung
  (AC-P131-6: Liste 6 KB statt 4 KB, gemessen 4 865 Byte) und ergänzen eine Paarung
  (AC-P131-21 ← PM131-1). Die Störfälle sind Fälle bestehender Kategorien — Netz (Vermittler als
  Flasche), Prozess-Tod/Neustart (K7), Parallelität/Race (K8), Fremdeingabe (Brücke als Loch),
  Teilausfall (eine Engine fällt aus), Struktur/Umzug (Zyklus im Vertrag, falsche Schicht) —,
  keine neue.
- **Nachgetragen seit dem 28.12.:** EPIC-P129 führt jetzt PM129-1 … 7 mit Rückbezug (7/7).
  **Offen:** EPIC-P121 (Premortem weiter ohne IDs) und PM127-3 (kein If–then). Nachzutragen beim
  Start des jeweiligen Epics.
- Zählerstand als Zwischenstand (nicht der Vergleichslauf): 341 Zeilen der Form „AC-Pn-k: Wenn …“
  über alle Epics, 33 offene Epics → ≈ 10 je offenem Epic. Der Vergleich nach T98.5 (EPIC-P98)
  ist nicht Teil dieses Reviews.
