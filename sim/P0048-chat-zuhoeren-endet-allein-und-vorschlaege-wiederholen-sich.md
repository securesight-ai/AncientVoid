---
id: P0048
title: Chat-Flaeche — das Zuhören endet von selbst, und Vorschlaege wiederholen die eigene Frage
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
severity: 2
---

# P0048: Chat-Flaeche — das Zuhören endet von selbst, und Vorschlaege wiederholen die eigene Frage

- **Context:** Rueckmeldung des Eigentuemers nach dem ausgerollten Chat-Zug: das Mikrofon
  hoere nicht mitlaufend und hoere von selbst auf; die vorgeschlagenen Fragen seien sinnlos,
  weil sie genau die Fragen wiederholten, die die Antwort selbst schon gestellt hatte.
- **Change:**
  1. Die gemeinsame Erkennung bekommt ein durchgehendes Zuhören (ohne Zeitlimit, ohne Ende
     beim ersten Stück): die Vorschau waechst in die Eingabe, beendet wird nur per Knopfdruck.
     Der Chat nimmt genau dieses Zuhören, ein zweites Mikrofon bleibt weg.
  2. Die Alltagsweisung verlangt jetzt ausdruecklich: keine Frage wiederholen, die die Antwort
     selbst stellt, kein allgemeines Angebot; die Zeile entfaellt ganz, wenn die Antwort keinen
     Inhalt hatte.
  3. Zusaetzlich faengt die Flaeche Wiederholungen ab: eine Vorschlagsfrage, die wortgleich in
     der Antwort steht, bekommt keinen Knopf.
- **Why:** Das Einzel-Satz-Hören der Befehlsleiste war fuer den Chat falsch — Diktat braucht
  Zuhören bis zum Knopfdruck. Die Vorschlagszeile war zu frei formuliert, also wiederholte das
  Modell eigene rhetorische Fragen als Vorschlaege.
- **Hypothesis:** Wenn die Quelle bis zum Knopfdruck zuhoert und die Vorschau ersetzt statt
  anhaengt, bleibt der gesprochene Stand einmal in der Eingabe; wenn die Weisung Wiederholungen
  ausschliesst und die Flaeche sie zusätzlich filtert, zeigt die Flaeche keine Frage zweimal.
- **Expected (before the test):** Pruefungen: kein Ende nach einem fertigen Stück, Feld zeigt
  Grundtext plus gesprochener Stand, eine wortgleiche Vorschlagsfrage faellt weg.
- **Result:** Pruefungen: 9/9 am Mikrofonablauf, 2/2 am Adapter, 6/6 an der Vorschlagszeile.
  Browsernachweis mit einer gestellten Erkennung: Eingang "Notiz: " plus "erstes Wort" (fertig)
  und "zweites Wort" (laufend) -> "Notiz: erstes Wort zweites Wort"; der Knopf bleibt an, bis er
  zum zweiten Mal gedueckt wird, der Text bleibt stehen. Bild: /tmp/chat-mikrofon-durchgehend.png
