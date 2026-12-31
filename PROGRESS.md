# AncientVoid am 31.12.2026

Basis `d35ed13fd`. Der [Epic-Index](epics/README.md) und `npm run epics:status` führen die einzelnen Vorhaben.
Frühere Versuche und Messungen stehen im [Problemindex](sim/INDEX.md). P30 und P31 bleiben zurückgestellt.

## Konsolidierung (P0085)

- [Nightly #2002](https://github.com/securesight-ai/AncientVoid/issues/2002) ist rot. Die zwei gemeldeten
  Vitest-Dateien für Evo und Spracherkennung bestehen lokal. Die Demo-Auswahl ist in #2101 korrigiert,
  T109.8 lokal geprüft (29/29). Weitere E2E-Fehler sind zu prüfen.
- P98 ist über #2102 abgeschlossen. Die Konvention bleibt ohne zusätzlichen Lint.
- BUG-0513 wurde in #2031 behoben. Beide PWA-Wächter bestehen lokal. BUG-0514 wartet in
  [#2099](https://github.com/securesight-ai/AncientVoid/pull/2099) auf Kreuzprüfung.
- Die P128-Abnahmen T000.82–85 sind erledigt. T000.90 bleibt ARTEX zugeordnet,
  die Handy-Abnahme von P131 steht jetzt unter T000.92.
- P131 hat die Messung mit zwei Modellen am Evo bestanden. Der Live-Checkout enthält fremde Änderungen.
  Den Nachweis in der laufenden App vor dem Abschluss nachholen. P118 nutzt die Leitung von P131 mit.
- P91 braucht für den Modellvergleich ein festes Budget. P117 hängt für Empfehlungen von P102 ab.

## Betrieb und Abnahme

- Diktat (P0073) mit echter Stimme unter Alltagsbedingungen prüfen. Bei Halogen (P0071) bleiben
  der Fallback unter Anbieterlimit und der ausgefallene Zugang evo-qwen offen.
- Chat und Modellwechsel siehe P0081–P0084. Der Stand des Quellcodes belegt keinen Live-Rollout.
- Geräteabnahmen stehen in [P000](epics/EPIC-000-testsuite-fuer-menschen.md).
