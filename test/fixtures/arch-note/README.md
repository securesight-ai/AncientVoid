# EPIC-P112 T112.1 — Fixture-Hinweis: die Messgrößen-Fälle leben als treeOf in scripts/check-architektur.test.mjs; dieses Verzeichnis hält Beispieldateien für Reviews.

- `n8-platform/`: ein Eintrag außerhalb der Zielstruktur.
- `n19-presentation-io/` (T112.118): `presentation/` mit I/O (Treffer) und die
  sauberen Gegenstücke über Port bzw. Hook; `pwa-labels.ts` zeigt, dass `fetch`
  als Zeichenkette, RegExp und Objektschlüssel kein I/O ist. Die Dateien liest
  der Test „Beispieldateien unter test/fixtures/arch-note/n19-presentation-io“.
