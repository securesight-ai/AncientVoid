---
id: P0047
title: Nachlese der Chat-Flaeche — ein gemeldetes Merkmal fehlte, und zwei Fehler im Nachladen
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

# P0047: Nachlese der Chat-Flaeche — ein gemeldetes Merkmal fehlte, und zwei Fehler im Nachladen

- **Context:** Nach dem Zusammenfuehren von Pull Request #1981 wurde die eigene Arbeit
  nochmals komplett durchgelesen. Drei Funde, alle in derselben Flaeche.
- **Change:**
  1. Der Hinweisstrich an der wachsenden Antwort wurde wirklich gesetzt (inklusive ruhiger
     Variante fuer Menschen, die weniger Bewegung wuenschen).
  2. Fehlgeschlagene Volltext-Anfragen werden beim Wechsel der Unterhaltung vergessen.
  3. Ist der Volltext einer langen Antwort nicht zu holen, gibt die wachsende Blase ab —
     die Antwort steht dann nur einmal in der Flaeche.
- **Why:**
  1. In der frueheren Meldung stand ein ruhiger Cursor als erledigt. Die Gestaltung war nie
     im Zweig gewesen: Meldung und Wirklichkeit hatten sich entfernt.
  2. Das Merken der Fehlversuche war pro Unterhaltung gemeint, blieb aber ueber den Wechsel
     hinweg stehen — die Nummern wiederholen sich, also blieb eine holbare Antwort
     abgeschnitten.
  3. Die Abgabe der wachsenden Blase haengte daran, dass der Volltext geladen ist. War er
     nicht holbar, blieb die Blase stehen und dieselbe Antwort erschien zweimal.
- **Hypothesis:** Wenn das Merken mit der Unterhaltung faellt und die Blase auch bei
  nicht holbarem Volltext abgibt, zeigt die Flaeche jede Antwort genau einmal und holt
  nachtraglich, was zu holen ist.
- **Expected (before the test):** Zwei Tests: eine nicht holbare lange Antwort erscheint
  genau einmal; nach dem Wechsel der Unterhaltung wird derselbe Volltext erneut versucht.
- **Result:** Beide Tests sind vor der Korrektur rot, danach 16/16 gruen in 0,4 s. Der Strich
  ist im Browser nachgewiesen: 45 → 1015 → 1820 Zeichen mit laufendem Hinweis, nach
  Abschluss keine wachsende Blase mehr und drei Antworten fuer drei Fragen.
