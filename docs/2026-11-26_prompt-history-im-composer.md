# Prompt-History im Composer (2026-11-26)

## Warum

Auf dem Handy gab es keinen Weg, einen Prompt von vor einer halben Stunde wieder
in das Eingabefeld zu holen. Der Hub-Ring (Kontext des Laufes) ist dafür die
falsche Quelle: er enthält Modell-Kontext, nicht die eigene Eingabegeschichte,
und er hängt an Läufen, nicht am Gerät.

## Entscheidung

**Gerätezustand, nicht Hub-Ring.** Ein Ring pro Sitzung liegt im `localStorage`
unter `ancientvoid.promptHistory.<sessionId>`, höchstens 50 Einträge, Duplikate
werden zusammengezogen. Der Hub weiß davon nichts; ein Wechsel des Geräts nimmt
die History bewusst nicht mit.

**Zwei Wege, dieselbe Liste.**

- Tastatur: ↑ holte den letzten Prompt, ↓ geht wieder vorwärts. ↑ greift nur,
  wenn das Feld leer ist oder der Cursor ganz am Anfang steht — sonst blockiert,
  weil ↑ sonst in mehrzeiligen Eingaben nur den Cursor bewegt. Eigener Entwurf
  wird beim Blättern gemerkt und durch erneutes ↑/↓ oder Esc zurückgeholt.
- Handy: sichtbarer Chip `↑ History · n` unter dem Eingabefeld öffnet eine Liste,
  ein Tipp lädt den Prompt ins Feld und schließt die Liste.

Der Ring entsteht nicht nur beim Senden im eigenen Feld: `SessionTail` sammelt
die Prompt-Events der Sitzung beim ersten Öffnen ein, sonst wäre die History auf
einem frischen Handy leer, obwohl die Sitzung längst Prompts hat.

## Schutz gegen Fehlversand

Beim Blättern durch die History wird **kein** Prompt abgeschickt — Senden bleibt
Enter bzw. dem „Queue up"-Knopf vorbehalten (testiert).

## Wo

- `apps/pwa/src/features/composer/prompt-history.ts` — Regelmodul (ohne DOM)
- `apps/pwa/src/features/composer/prompt-history-store.ts` — localStorage-Ring
- `apps/pwa/src/features/composer/Composer.tsx` — ↑/↓, Chip, Liste (`data-testid`
  `composer-history-toggle` / `composer-history-list` / `composer-history-entry`)
- `apps/pwa/src/features/session/SessionTail.tsx` — Einsammeln beim Senden und
  beim ersten Öffnen
- `apps/pwa/src/app/styles/05-composer.css` — Chip + Liste (Liste im Lesefluss,
  kein Overlay)
- Tests: `apps/pwa/test/features/composer/prompt-history.test.ts` (21 Fälle)

## Nachweis (2026-11-26, Bundle `index-BVmAuDgo.js`)

- ↑ / ↑ / ↓↓ im echten Feld: `""` → „aelterer Prompt …" → „der neueste Prompt …"
  → zurück auf den leeren Start.
- Cursor-Regel: bei Cursor mitten im Text bleibt der Tipp stehen (Cursor 12 →
  12); `Home` + ↑ lädt den Verlaufseintrag; Esc gibt den Tipp zurück.
- Handy-Liste: Chip `↑ History · 3`, Liste 104 px hoch, drei Einträge unter-
  einander (x 538, y 395/427/459, je 700 × 30), Tipp auf Eintrag 2 lädt ihn ins
  Feld, Liste schließt, Fokus bleibt im Feld.

## Nachtrag: der Ring war in langen Sitzungen leer (Nutzerfund im Live-Betrieb)

Im ausgelieferten Stand (`index-cYWaaxp9.js`) zeigte der Chip keine Einträge. Der
Nachzug aus dem Protokold benutzte `events.slice(-300)` — in Kais Suche-Sitzung
(Gemessen: 13 899 Ereignisse, 36 Prompte, letzter Prompt bei seq 13 138) enthalten
die letzten 300 Ereignisse **keinen** Prompt. Außerdem war die Ereignisform nur im
eigenen Test nachgebaut, nie gegen die echte API geprüft: `GET
/api/sessions/:id/events` liefert `payload` als `unknown` mit Zusatzfeldern
(`actor`, `summary`, `blobRef`).

Der erste Fix (eine Seite Protokold nachziehen) blieb im Live-Betrieb trotzdem leer: der
Effekt bricht seinen Nachzug mit `alive = false` ab, sobald er erneut durchläuft — und er
läuft bei **jedem** neuen Ereignis neu. Der Nachzug war also praktisch immer weg, bevor die
Antwort kam. Wirksam erst, nachdem der Nachzug nicht mehr abgebrochen wird (er ist
idempotent: gefüllt wird nur, wenn der Ring noch leer ist) und rückwärts über höchstens
drei Seiten zu je 2 000 Ereignissen sucht. Nachgemessen im ausgelieferten Stand: Chip
`↑ History · 7`, sieben echte Prompte der Sitzung, neueste zuerst.

Der Payload wird abgetastet (`promptTextAusEreignis`) statt vorauszusetzen — fremde
Payloads (null, Zahl, andere `kind`) ergeben null und werfen nicht. Die Tests bauen die
**nachgemessene** Ereignisform nach (inkl. `actor`/`blobRef`), damit diese Annahme nicht
nochmals ungeprüft im Code steht.

## Darstellung der Liste (Nachtrag nach dem ersten Live-Bild)

Die Einträge waren erst `Button`s aus der UI-Bausteinbank. Der globale Tooltip-Mechanismus
desClients (`shared/Tooltip.tsx` nimmt bei klickbaren Elementen den Text als Tip) setzte
bei Überfahren einen Kasten **über die Nachbarzeilen** — im Bild deutlich zu sehen. Außerdem
fehlte jede Markierung für das Blättern mit ↑/↓.

Deshalb: Einträge sind eigene Zeilen (`div[role="option"]` mit `tabIndex`), die nicht zum
Tooltip-Ziel gehören — kein überlappender Kasten. Hover (`--bg-chip`), Fokus-Ring und die
Auswahl (`is-selected` → `--bg-elev`) sind sichtbar; Enter/Leertaste laden den Eintrag.
Die Liste ist auf `min(38vh, 300px)` begrenzt und scrollt intern, damit sie in niedrigen
Fenstern die Lesefläche nicht auffrisst.

Zeilen tragen zusätzlich einen dezenten Aufwärts-Haken (`::before`, `↑`) — auf dem Handy
gibt es kein Hover, der Haken zeigt aber, dass die Zeile ins Eingabefeld gehört. Polster
auf 9 px, Zeilenhöhe gemessen 31 px, Liste 241 px (unten 494 von 633), kein Tooltip-Element
über der Liste.

Nachweis im ausgelieferten Stand: ↑ markiert Zeile 0 (`history-entry is-selected`,
`aria-selected=true`, Hintergrund `rgb(18,19,22)` gegen durchsichtige Nachbarn), Enter auf
Zeile 3 lädt „ja das thinking wird jetzt sauber gestreamt …“ und schließt die Liste, der
Hover einer Zeile zeigt `rgb(33,37,44)`, kein Tooltip-Element über der Liste.
