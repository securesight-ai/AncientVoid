# ADR-0133 — Dark Factory autonom: Wiederaufnahme, Selbstreparatur, Abnahmekriterien

**Status:** akzeptiert (Nutzerauftrag 30.11.2026: „In der Dark Factory soll
alles autonom laufen. Anforderung rein, Ergebnis validiert und geprüft raus.“
Ein abgebrochener Lauf soll wieder aufgenommen, übergeben oder neu angestoßen
werden können) · **Betrifft:** EPIC-P91 T91.13–T91.16, Nachtrag zu
[ADR-0129](0129-dark-factory-ralph-connector-merge.md); `packages/contracts`
(`loops/connector.ts`), `packages/core`, `packages/loops/ralph-hub`,
BUG-0298

## Kontext

Nach ADR-0129 endet jedes rote Gate sofort als `blocked`, danach entscheidet
ein Mensch. Ein Lauf lässt sich weder fortsetzen noch am selben Branch neu
starten. Wartende `goal-gate`-Läufe sind nach einem Hub-Neustart taub
(BUG-0298), und ohne tmux beendet ein geordnetes Herunterfahren offene Läufe.
Geprüft wird „Aufgaben abgehakt“, nicht der Auftrag.

## Entscheidung

### 1. Läufe überstehen Neustart und Absturz

- `LoopConnector.resumesAfterRestart?(spec, cursor)`: Der Connector sagt je
  Lauf, ob er nach einem Neustart weiterarbeiten muss. Der Loop-Shim reicht
  das als `resumesWhileIdle` an die Recovery.
- Beim Herunterfahren ohne tmux stoppt der Hub solche Läufe nicht. Er trennt
  sie nur (`stop()` verwürfe die Startvorgabe). Der laufende Zug beginnt nach
  dem Neustart neu.
- `ralph-hub`: Dark-Läufe immer; Dark-Reviews und `goal-gate`, solange der
  Cursor `open` ist. Die laufende Review steht im Cursor, es startet keine
  zweite. Ein beendeter Lauf rührt nichts mehr an. Cursor aus der Zeit davor
  haben kein `open` und werden wie bisher nicht wieder aufgenommen.
- **Wächter:** Stürzt die Schleife unerwartet ab, läuft sie ab dem
  gespeicherten Stand neu an (dreimal), danach `loop.broken` und bei `dark`
  ein blockierter Lauf.

### 2. Rote Gates repariert der Lauf selbst

Bis zu `darkFactory.maxRepairAttempts` (Vorgabe 3, `0` schaltet ab):

| Anlass | Nächster Schritt |
|---|---|
| Agent `blocked`, Turn-Limit, State unlesbar, `verify` rot, Kriterium nicht erfüllt, Review `blocked`, Stand nach der Prüfung geändert, CI rot | Arbeitszug mit dem Grund als Datenblock (CI: Protokoll als Datei), eigene Aufgabe `REPAIR-n`, neues Turn-Budget |
| Review nicht startbar, ohne Urteil, Zeit- oder Turn-Limit, Kriterien fehlen im Urteil | neue Review |

**Nie** repariert werden: Not-Aus, alles nach der Merge-Freigabe, Merge oder
Stand auf dem Basis-Branch am Connector vorbei, Merge-Versuch des Agenten,
umgeschriebener Branch, fehlender Review-Starter, manueller Stopp,
CI-Zeitlimit. Wiederholbare Netzbefehle (Fetch, Push, PR-Liste, PR-Anlage)
bekommen drei Versuche.

Nach einer Reparatur bekommt derselbe PR den neuen Stand (Fast-Forward, nie
Force-Push). Als eigener Stand gilt nur, was der Lauf selbst gepusht hat; er
merkt sich die SHA vor dem Push.

### 3. Angehalten statt verloren

Ein blockierter Lauf meldet `loop.hold` mit Gate und Grund und steht auf
Pause. Drei Wege führen weiter:

- **„Weiter“** (`resume`): Der Hub lässt den Lauf neu zu, mit allen Bremsen
  einschließlich Tageslimit und Dedupe. Es geht auf dem Branch des Laufs mit
  frischem Reparatur-Budget weiter. Der Vermerk eines Merge-Versuchs ist damit
  erledigt. Uncommittetes auf dem eigenen Branch gehört zum Lauf; auf jedem
  anderen Branch blockiert ein unsauberer Arbeitsbaum weiter.
- **„Übergeben“:** Der Übergabetext nennt Auftrag, Kriterien, Branch, PR und
  Halt. Der Dark-Lauf wird **vor** dem Start des Ziels gestoppt
  (`endsOnHandover`), nie arbeiten beide im selben Checkout.
- **Neuer Start am Ziel:** Option „früherer Lauf am Ziel“. `weiterführen`
  (Vorgabe) nimmt Branch, Basis, Auftrag und Kriterien aus dem **Journal des Hubs**,
  nicht aus dem Projekt. `neu beginnen` legt `ralph/<Ziel>-<n>` an und lässt
  den alten Branch stehen. Einen Branch, den kein Dark-Lauf dieses Hubs
  angelegt hat, führt niemand weiter.

Ein gemergter Lauf wird nie wieder zugelassen.

### 4. Anforderung rein, geprüftes Ergebnis raus

- **Auftrag:** der Text vom Start und `bugs/<ziel>*.md`, soweit vorhanden; ein
  Epic zählt über seine Tasks. Ein Nachfolger ohne neuen Text erbt den Auftrag
  des unfertigen Vorgängers aus dem Journal. Ohne Text, Epic oder Bug-Datei auf der Basis blockiert der
  Lauf, bevor er einen Branch anlegt. Das Ziel darf ein neuer Kurzname sein.
- **Abnahmekriterien:** die Epic-Tasks; ohne Epic plant der Agent sie im
  ersten Zug (`acceptance`). Mit Auftragstext kommt `REQ` dazu („erfüllt den
  Auftrag vollständig“). Sie werden beim ersten Vorliegen festgehalten (Cursor
  und Journal); spätere Änderungen in State oder Epic zählen nicht. Ohne
  Kriterien gibt es keinen Merge.
- **Review:** bekommt Auftrag und Kriterien als Datenblock und urteilt je
  Kriterium (`criteria: [{id, ok, evidence}]`). Grün ist nur `wartend` **und**
  jede festgehaltene Kennung `ok`. Der PR listet die Kriterien.

### Vertrag

`LoopDarkLimits.maxRepairs`; `LoopDarkCriterion`, `LoopDarkBranch`,
`LoopDarkPrevious`; `LoopDarkGate.record?`; `admit` liefert `previous?` und
lässt einen blockierten Lauf derselben Session neu zu;
`LoopConnector.resumesAfterRestart?`.

## Alternativen

- **Unbegrenzt reparieren:** unbegrenzte Kosten, und ein falscher Auftrag
  liefe endlos. Verworfen.
- **Neuer Lauf statt „Weiter“:** verlöre den Verlauf der Session. Beides gibt
  es jetzt.
- **Externer Wächter-Prozess:** Die Recovery des Hubs kennt Sessions und
  Cursor schon. Verworfen.
- **Vorgänger aus dem Projekt lesen (State-Datei, Branch-Name):** Der Agent
  könnte Basis und Kriterien selbst setzen. Verworfen.

## Folgen

- Ohne Epic bestimmt der planende Agent die Einzelkriterien. Dagegen stehen
  `REQ` und die unabhängige Review; wer es enger will, schreibt ein Epic.
- Ein Lauf kann bis zu `(1 + maxRepairAttempts) × maxTurns` Züge kosten.
- Beendete Dark-Sessions werden bei jedem Neustart wieder geladen, damit sie
  „Weiter“ annehmen. Sie starten nichts.
- Eine abgelaufene Review-Session läuft neben ihrer Nachfolgerin aus. Ändert
  sie den Stand, wird nicht gemergt.
- Die Automations-Historie behält das Ergebnis des ersten Endes.
- Die Grenzen aus ADR-0129 §2 bleiben: keine Sandbox, Branch-Protection ist
  Pflicht. Belegt ist alles mit Attrappen; den echten Probelauf gibt Jan frei.

## Nachtrag 30.11.2026 — Push-Ablehnung und CI-Wackler (T91.17)

Gefunden bei der Vorbereitung des ersten echten Laufs: zwei Stellen, an denen
ein Lauf unnötig auf einen Menschen wartet oder in die falsche Richtung
repariert.

- **Push:** Scheitert `git push` und ist das Remote erreichbar (pre-push-Hook,
  Ablehnung), ist das Gate `merge` mit Nacharbeit heilbar; der Agent bekommt
  die Ausgabe als Datei. Ist das Remote nicht erreichbar, bleibt der Lauf wie
  bisher angehalten. Der Push darf 10 Minuten dauern, die Hooks laufen mit.
- **CI:** Je Push stößt der Connector rote Actions-Jobs einmal neu an
  (`gh run rerun --failed`), bevor er repariert. Solange GitHub noch die alten
  Job-Seiten zeigt, zählt deren Ergebnis nicht; das CI-Zeitlimit gilt weiter.
  Checks ohne Actions-Lauf werden nicht neu angestoßen. Ein echter Fehler
  kostet so einen CI-Durchlauf mehr; ein Wackler keinen Reparaturversuch.
- **Protokolle:** bis 1 Mio. Zeichen statt 20 000, damit frühe Fehler eines
  langen CI-Schritts nicht abgeschnitten werden. Sie liegen als Datei im
  Laufverzeichnis, nicht in Events (K5).

## Nachtrag 30.11.2026 — Basis weitergelaufen (T91.18)

`main` läuft weiter, während ein Lauf arbeitet, reviewt oder auf CI wartet. Passt
der Stand danach nicht mehr konfliktfrei auf die Basis, konnte der Lauf nur
anhalten; „Weiter“ lief in dieselbe Wand, und ein von Hand nachgezogener Branch
galt als „Stand weicht vom geprüften Stand ab“.

- **Erkannt wird der Konflikt an zwei Stellen:** vor der Review per
  `git merge-tree --write-tree` (Probelauf ohne Branch und Arbeitsbaum; meldet
  das git des Hosts die Option nicht, entfällt die Vorprüfung) und danach am PR
  (`mergeable: CONFLICTING`, in der CI-Wartezeit und unmittelbar vor der
  Merge-Freigabe). Nach der Freigabe bleibt alles beim Alten: kein Merge im
  Konflikt, keine Reparatur.
- **Repariert wird durch die Basis selbst:** ein Arbeitszug mit
  `git merge origin/<Basis>` (Merge-Commit, kein Rebase, kein Force-Push), danach
  Prüfung, Review und CI wie nach jeder Nacharbeit. Der Push bleibt
  Fast-Forward; der Versuch zählt gegen `maxRepairAttempts`.
- **Was „am Connector vorbei gemergt“ heißt, bleibt:** Eigene Commits sind die
  der ersten Elternlinie ohne Merge-Commits. Liegt einer davon auf der Basis,
  ist der Lauf rot. Die eingemischte Basis selbst ist kein Verstoß mehr.
- **Die Review prüft, was der PR auf die Basis bringt:** Range ab der aktuellen
  Basisspitze (drei Punkte), also nur die Änderungen des Laufs.
