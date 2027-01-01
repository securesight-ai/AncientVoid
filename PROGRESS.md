# AncientVoid am 01.01.2027

Basis `393fa4e3b`. Der [Epic-Index](epics/README.md) und `npm run epics:status` führen die einzelnen Vorhaben.
Frühere Versuche und Messungen stehen im [Problemindex](sim/INDEX.md). P30 und P31 bleiben zurückgestellt.

## Konsolidierung (P0085)

- [Nightly #2002](https://github.com/securesight-ai/AncientVoid/issues/2002) ist rot. Der Lauf auf `9f2fa249e`
  meldete 21 E2E-Fehler in elf Dateien. Er enthält die Änderungen ab #2105 noch nicht.
  Nach den gemergten Korrekturen bis #2109 den nächsten vollständigen Lauf prüfen.
  Desktop-Eingabe und Live-Antwort bestanden lokal je drei Wiederholungen.
- P109 hat Freigaben (#2103) und Demo-Inventar (P0086, 69 Wege und neun begründete
  Ausnahmen). Offen sind Nightly-Artefakt und Einbettungsnachweis in Echoes.
- P98 ist über #2102 abgeschlossen. Die Konvention bleibt ohne zusätzlichen Lint.
- BUG-0513 wurde in #2031 behoben. Beide PWA-Wächter bestehen lokal. BUG-0514 wartet in
  [#2099](https://github.com/securesight-ai/AncientVoid/pull/2099) auf Kreuzprüfung.
- Die P128-Abnahmen T000.82–85 sind erledigt. T000.90 bleibt ARTEX zugeordnet,
  die Handy-Abnahme von P131 steht jetzt unter T000.92.
- P131 hat die Messung mit zwei Modellen am Evo bestanden. Der Live-Checkout enthält fremde Änderungen.
  Den Nachweis in der laufenden App vor dem Abschluss nachholen. P118 nutzt die Leitung von P131 mit.
- P91 braucht für den Modellvergleich ein festes Budget. P117 hängt für Empfehlungen von P102 ab.

## Betrieb und Abnahme
- P0088 begrenzt Neustartvorschläge auf ausgefallene Benutzer-Units im Soll. Nach Ablauf oder Nein
  mindestens sieben Tage Abstand ab Anfrage. Nach dem Rollout den nächsten Traumlauf prüfen.
- P0089 korrigiert die englischen Statuszähler. Login-Zeichen waren mobil und am Desktop korrekt.
  Für die weitere Diagnose fehlt die betroffene Textstelle.

- P129 (P0039) erhält den vollständigen Entwurf. Die [Eingabeprobe](docs/messlauf/2026-12-31-p129-eingabe.md)
  verfehlte die Ruhegrenze auch auf Evo (2,11 beim zweiten Durchgang). T129.1 bleibt offen.

- Diktat (P0073) mit echter Stimme unter Alltagsbedingungen prüfen. Bei Halogen (P0071) bleiben
  der Fallback unter Anbieterlimit und der ausgefallene Zugang evo-qwen offen.
- Chat und Modellwechsel siehe P0081–P0084. Der Stand des Quellcodes belegt keinen Live-Rollout.
- Geräteabnahmen stehen in [P000](epics/EPIC-000-testsuite-fuer-menschen.md).
