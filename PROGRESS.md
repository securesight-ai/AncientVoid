# AncientVoid am 01.01.2027

Basis `18c543e80`. Der [Epic-Index](epics/README.md) und `npm run epics:status` führen die einzelnen Vorhaben.
Frühere Versuche und Messungen stehen im [Problemindex](sim/INDEX.md). P30 und P31 bleiben zurückgestellt.

## Konsolidierung (P0085, gelöst 1.1.2027)

- #2099, #2111 und #2114 sind nach persönlicher Owner-Freigabe gemergt (P0085, V19).
- [Nightly #2002](https://github.com/securesight-ai/AncientVoid/issues/2002) ist geschlossen: Lauf
  [53167146981](https://github.com/securesight-ai/AncientVoid/actions/runs/53167146981) auf `18c543e80` ist grün
  (1699 Tests, 0 Fehler, 103 benannte Skips) — der erste grüne Gesamtlauf seit Eröffnung des Tickets am 29.12.2026.
  Ursachen des Rot waren [BUG-0526](bugs/bug-0526-herausloesen-loescht-lesposition.md) (Fix #2131) und zwei Specs
  (#2135); das Dock-Verhalten dahinter ist mit
  [BUG-0527](bugs/bug-0527-dock-klappt-unter-ruhendem-zeiger-ein.md) behoben.
- P109 ist abgeschlossen (1.1.2027): Freigaben (#2103), Demo-Inventar (P0086, 69 Wege und neun begründete
  Ausnahmen), Workflow für `echoes-demo` (#2111). Das Artefakt liegt aus dem grünen Lauf 53167146981 bereit und
  darf übernommen werden; Einbettung in Echoes und Handy-Sichtung: T000.94.
  BUG-0528 (Abbruch von `demo-record` ohne Test) ist offen.
- P0085 ist gelöst. Die Tracker-Drift in
  [#587](https://github.com/securesight-ai/AncientVoid/issues/587) ist abgearbeitet (P0093): 53 Funde auf null im
  Trockenlauf des Audits; 29 dokumentierte Ausnahmen für erledigte Akten und abgeschlossene Epics ohne Issue.
- P98 ist über #2102 abgeschlossen. Die Konvention bleibt ohne zusätzlichen Lint.
- BUG-0513 wurde in #2031 behoben. Beide PWA-Wächter bestehen lokal. BUG-0514 wurde in
  [#2099](https://github.com/securesight-ai/AncientVoid/pull/2099) behoben.
- Die P128-Abnahmen T000.82–85 sind erledigt. T000.90 bleibt ARTEX zugeordnet,
  die Handy-Abnahme von P131 steht jetzt unter T000.92.
- P131 ist abgeschlossen: Der Nachweis in der App am echten Evo ist erbracht (P0090,
  [Messlauf](docs/messlauf/2027-01-01-p131-live-in-der-app.md)); dabei gefundene BUG-0520 und BUG-0521 sind
  mit #2120/#2122 behoben. Am Live-Hub fehlt der `pool`-Eintrag mit Neustart — Entscheidung der Entwicklerin
  (T000.92). Der Live-Checkout enthält weiter fremde uncommittete Arbeit und hängt hinter `main`.
  BUG-0522 (Laden-Zeichen am Handy) und BUG-0523 (Grenzwächter nur als Test) sind offen. P118 nutzt die
  Leitung von P131 mit.
- P91 ist abgeschlossen (1.1.2027): 21 ACs gegen ihre benannten Tests grün (29 Dateien, 335 Tests; zwei
  E2E-Specs 14 bestanden). T91.8/AC-P91-6 (pstack-Eval-Serie) ist ausdrücklich bis zum Go vertagt — Go und
  Budget bei der Entwicklerin (T000.93); die Sperrliste der pstack-Playbooks steht nur im Prompt (Retro
  AC-P91-18). P117 hängt für Empfehlungen von P102 ab.

## Betrieb und Abnahme
- Die lokalen Messserien (P84 Kernserie n=5, 50 Läufe; P90 Scan an/aus n=5×10, 100 Läufe) starten Sonntag
  3.1.2027 um 5:00 Uhr über den dauerhaften Timer `messstand-nacht-2027-01-03` am Prüfstand-Hub mit Halogen
  auf dem Evo; Energie über den Vermittler `hub-lesen`. Die Kette ist mit einem Durchstich belegt (4 von 4 Läufen,
  5–7 Minuten je Lauf); der Start am 2.1. scheiterte dreimal an der Verdrahtung (P0095), zuletzt am globalen
  Git-Hook des Benutzers (BUG-0530). Auswertung und Bericht stehen aus.
- P0091 (#2128, gemergt) erklärt eine abgebrochene Passkey-Registrierung für den aktuellen Host.
  Am Android-Gerät bleibt zu prüfen, ob der Anbieter die Registrierung abschließt.
- P0088 begrenzt Neustartvorschläge auf ausgefallene Benutzer-Units im Soll. Nach Ablauf oder Nein
  mindestens sieben Tage Abstand ab Anfrage. Nach dem Rollout den nächsten Traumlauf prüfen.
- P0089 korrigiert die englischen Statuszähler. Login-Zeichen waren mobil und am Desktop korrekt.
  Für die weitere Diagnose fehlt die betroffene Textstelle.

- P124 (P0087, BUG-0517) zeigt das Formular im Dialog der passenden App-Adresse.
  #2114 ist gemergt. Geräteprüfung mit Zertifikat nach Auslieferung.

- P129 (P0039) erhält den vollständigen Entwurf. Die [Eingabeprobe](docs/messlauf/2026-12-31-p129-eingabe.md)
  verfehlte die Ruhegrenze auch auf Evo (2,11 beim zweiten Durchgang). T129.1 bleibt offen.

- Diktat (P0073) mit echter Stimme unter Alltagsbedingungen prüfen. Bei Halogen (P0071) bleiben
  der Fallback unter Anbieterlimit und der ausgefallene Zugang evo-qwen offen.
- Chat und Modellwechsel siehe P0081–P0084. Der Stand des Quellcodes belegt keinen Live-Rollout.
- Geräteabnahmen stehen in [P000](epics/EPIC-000-testsuite-fuer-menschen.md).
