# ADR-0174 — Der Wächter nennt seinen Wissensstand; die Nacharbeit am Pane-Log beginnt dort, wo sie nötig ist

Status: angenommen (28.12.2026, mit dem Merge von PR #1939, ohne Review in GitHub) · Bezug: BUG-0320, BUG-0491, ADR-0136.

## Kontext

`SecretGuard` (ADR-0136) maskiert jede Zeile mit dem, was er im Moment weiß. Ein Wert, den er erst
später lernt, kann in jeder früheren Zeile stehen. Deshalb ging `finish()` des tmux-Workers am Ende
noch einmal über das ganze Pane-Log (`scrubFile(logPath)`): rund 25 ms je MB, bei 942 MB rund 25 s,
und der Hub meldet das Ende erst danach (BUG-0491). Die Nacharbeit hinter die Endemeldung zu schieben,
schwächt die Garantie von BUG-0320 — der Test liest das Log direkt nach dem Ende.

Der Tailer (`FileTailer.pump()`) maskiert jede neue Spanne vor der Auslieferung. Die Zeilen bis
`scrubbed` sind also vollständig maskiert gegen den Wissensstand, der beim Eintreffen galt. Ob der
heute noch reicht, weiß nur der Wächter: Er hat keinen Stand, den man vergleichen könnte.

## Entscheidung

- `SecretGuard` bekommt einen öffentlichen, nur lesbaren Zähler `generation`. Er wächst, wann immer
  der Wächter tatsächlich etwas Neues weiß: in `learn()` nur für einen noch unbekannten Wert, in
  `protect()` nur, wenn eine Form neu abgelegt wird. Ein wiederholter Wert, ein zu kurzer oder ein
  gewöhnliches Wort lassen ihn stehen.
- `FileTailer` merkt sich den Stand bei seiner Erzeugung und nennt mit `nacharbeitVon()`, ab welchem
  Byte die Nacharbeit beginnen muss:
  - `0`, wenn `startOffset > 0` (übernommener Worker nach Hub-Neustart): die Bytes davor hat ein
    anderer Prozess maskiert, dessen Wissen unbekannt ist;
  - `0`, wenn sich der Stand seit der Erzeugung geändert hat: ein neu gelernter Wert kann in jeder
    früheren Zeile stehen;
  - sonst `scrubbed`: nur der Rest hinter der letzten ausgelieferten Zeile ist noch unmaskiert.
- `finish()` ruft `scrubFile(logPath, tailer.nacharbeitVon())`. Alles andere bleibt in seiner
  Reihenfolge; die Nacharbeit steht weiter vor der Endemeldung. Der Wrapper (`.sh`, die Befehlszeile)
  wird immer ganz gelesen — er ist klein.

## Konsequenzen

- Ein Worker, der nichts Neues lehrt, kostet am Ende nur noch den Rest hinter der letzten Zeile.
- Zwei Fälle kosten weiter den vollen Gang: ein übernommener Worker und ein Worker, der während des
  Laufs einen Wert lehrt oder hinterlegt bekommt — auch über eine andere Session hinweg, weil der
  Wächter einer pro Prozess ist. Ein Log, das einen Befehl wie `echo <wert> | sudo -S id` enthält,
  lehrt den Wert schon beim ersten Maskieren und zahlt den vollen Gang.
- Die additive Änderung an einem öffentlichen Typ von `@ancientvoid/contracts` braucht die
  Kreuzfreigabe des anderen Maintainers vor dem Merge.
