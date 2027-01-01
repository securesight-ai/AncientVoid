# AncientVoid am 01.01.2027

Basis `efe04a2dc`. Der [Epic-Index](epics/README.md) und `npm run epics:status` führen die einzelnen Vorhaben.
Frühere Versuche und Messungen stehen im [Problemindex](sim/INDEX.md). P30 und P31 bleiben zurückgestellt.

## Konsolidierung (P0085)

- #2099, #2111 und #2114 sind nach persönlicher Owner-Freigabe gemergt (P0085, V19).
- [Nightly #2002](https://github.com/securesight-ai/AncientVoid/issues/2002) ist rot, seit Lauf 53046403605 nur noch
  wegen eines Falls: `herausloesen.spec.ts:126`. Lauf 53143065305 auf `d3b936194` (1695 Tests, 1 Fehler).
  Ursache ist ein Produktfehler: Die Kachel löscht beim Herauslösen die Leseposition
  ([BUG-0526](bugs/bug-0526-herausloesen-loescht-lesposition.md), P0085 V20). Nach dem Merge des Fixes den nächsten
  vollständigen Lauf prüfen; ein grüner Lauf schließt #2002 automatisch.
  Desktop-Eingabe und Live-Antwort bestanden lokal je drei Wiederholungen.
- P109 hat Freigaben (#2103) und Demo-Inventar (P0086, 69 Wege und neun begründete
  Ausnahmen). Der Workflow für `echoes-demo` ist gemergt (#2111).
  Anschließend den ersten grünen Lauf und die Einbettung in Echoes prüfen.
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
- P91 braucht für den Modellvergleich ein festes Budget. P117 hängt für Empfehlungen von P102 ab.

## Betrieb und Abnahme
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
