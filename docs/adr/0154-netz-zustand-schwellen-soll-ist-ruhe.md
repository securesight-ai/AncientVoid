# ADR-0154 — Netz-Zustand: Schwellen, Soll/Ist, Ruhe

Status: vorgeschlagen (EPIC-P110 T110.2, 16.12.2026; Abnahme ist das Menschen-Gate am Ende des Epics) · Bezug: [EPIC-P110](../../epics/EPIC-P110-netz-cockpit-traumzyklus.md) §3.1 und AC-P110-8, ADR-0117 (Host-Metriken), ADR-0023 (ehrliche Zahlen), ADR-0146 (Feature-Schichten).

## Kontext

P81 misst alle Hosts, bewertet aber nichts. Vier Dateisysteme waren über 87 % voll, zwei Backup-Ketten seit Monaten still kaputt — sichtbar wurde das erst durch eine Inventur von Hand. Es fehlt die Bewertung: Schwellen, die Erwartung „was soll sein“, und die Angabe, wie lange ein Zustand schon besteht.

Zwei Stellen könnten bewerten: der Hub und der Vault-Stack (Prometheus, Alertmanager). Bewerten beide, alarmiert jede Regel zweit, oder eine Seite alarmiert, während die andere etwas anderes zeigt (AC-P110-8). Alertmanager kennt „seit wann“ nur als Wartedauer (`for:`), nicht als Zeitpunkt; ein Soll (Dienste, Backups, Datenorte) kennt es gar nicht.

## Entscheidung

### 1. Eine Regelquelle: der Hub

Der Hub bewertet den Zustand der Hosts, in `apps/hub/src/features/netz/domain/` als reine Funktionen. Die Schwellen stehen einmal in `NETZ_SCHWELLEN`; sie sind Daten, keine verzweigten Programme, und eine Soll-Liste mit Werten je Einhängepunkt (EPIC-P110 §3.1) kann sie ersetzen, ohne eine Regel zu ändern.

Prometheus und Grafana bleiben Zeitreihen-Archiv. Für jede Größe, die der Hub bewertet, gibt es dort keine Alarmregel; Alertmanager alarmiert nur, was der Hub nicht kennt (z. B. Loki-Logmuster). Das Abschalten der bisherigen Regeln gehört zu T110.5 und wird im Vault-Stack belegt.

| Regel (`kind`) | Kriterium | Stufe | „seit wann“ | Alertmanager |
|---|---|---|---|---|
| `disk_used` | Belegung eines Einhängepunkts ≥ 80 % | warn | Anfang des Schlusslaufs über 80 % im Verlauf | keine Regel |
| `disk_used` | Belegung ≥ 90 % | crit | Anfang des Schlusslaufs über 90 % im Verlauf | keine Regel |
| `swap_used` | Swap ≥ 80 % | crit | Anfang des Schlusslaufs über 80 % im Verlauf | keine Regel |
| `backup_stale` | jetzt − letzter Erfolg > 2 × Takt | crit | letzter Erfolg + 2 × Takt | keine Regel |

- Die Schwelle ist eingeschlossen: 80 % sind warn, 90 % sind crit.
- NAS-Volume1 (RAID `[1/1]`) bekommt das eigene Kriterium `raid_degraded` (crit) zusammen mit dem RAID-Sammler (T110.3); bis dahin zählt dort nur die Belegung.
- Soll/Ist der Dienste (ein Soll-Dienst fehlt oder weicht ab) kommt mit T110.3 und T110.6 als Alarm dazu; „seit wann“ ist dort der erste Durchgang, in dem der Dienst fehlt.

### 2. Soll/Ist über eine Soll-Liste

- **Soll** sind Daten, nie Code. Die Soll-Liste nennt die Hosts des Netzes und die Backups mit Takt, später Dienste und Datenorte. Ab T110.6 ist sie `datenorte.yaml`, erzeugt aus dem Vault-SSOT `20_systems/network/SSOT-Netz.md`, mit Stand im Repo. Bis dahin liegt ein Platzhalter im Paket: `features/netz/infrastructure/soll.platzhalter.json` mit den vier Hosts und ohne Backups.
- **Ist** sind die Messpunkte der Sammler: Belegung und Swap aus den hostmetrics-Punkten (T110.1, ADR-0117), Stempel aus dem Backup-Sammler (T110.4).
- Die Schwellen gelten für jeden gemessenen Host. Erwartungen aus der Soll-Liste (der Takt eines Backups, später die Dienste) gelten nur, wo die Liste einen Eintrag hat: ohne Eintrag gibt es keine Erwartung und keinen Soll/Ist-Alarm, der Ist-Wert steht aber im Bericht. Weicht Ist von Soll ab, ist das ein Alarm: bei Diensten ab T110.3, als Konfig-Drift in M3.
- Ein Host des Solls ohne Messwert steht mit „noch kein Messwert“ im Bericht. So fehlt niemand still.

### 3. Ruhe: kein Alarm ohne „seit wann“

- Jeder Alarm trägt `since`, den Zeitpunkt, an dem der Zustand ununterbrochen begann. Der Vertrag macht `since` zum Pflichtfeld (`NetzAlarm`, `packages/contracts/src/netz/netz.ts`).
- Bei Werten aus dem Verlauf (ADR-0117) ist `since` der älteste Punkt des Schlusslaufs über der Schwelle: in Viertelstunden bis sieben Tage zurück, darüber in Drei-Stunden-Schritten bis 90 Tage. Der laufende Messwert schließt den Lauf; ohne Verlauf ist er der Anfang.
- Ohne Zeitanker gibt es keinen Alarm, nur einen nicht gemeldeten Wert: ein Backup ohne Stempel (`lastOk: null`), ein Host ohne Messwert. Beides steht im Bericht, wird aber nicht rot, denn rot wäre eine Behauptung ohne Beleg (ADR-0023).
- Ein Punkt unter der Schwelle beendet den Lauf. Eine Hysterese gibt es nicht.
- Meldungen gehen nur bei `crit` als Push; der Tagesbericht ist eine Datei (EPIC-P110 §3.4).
- `netz` fragt keinen Host ab und schreibt keinen Zustand. Es liest, was die Sammler in ihrem Takt aufgenommen haben, und rechnet auf Anfrage (REST, kein Event-Strom). Nach einem Neustart ist der Bericht aus Verlauf und Stempeln wieder berechnet; K7 ist nicht berührt.
- Auswerten kostet, deshalb mit gebundener Arbeit: Verläufe liest der Bericht nur für Werte über der Schwelle, rückwärts vom laufenden Messwert, und hört beim ersten Punkt unter der Schwelle auf. Das ältere Fenster (90 Tage) liest er erst, wenn der Lauf am Rand der Woche beginnt, und je Fensterrand nur einmal.
- Der Bericht wird höchstens alle 30 s neu berechnet; dazwischen gilt der letzte Stand, und `generatedAt` nennt ihn. Ein Pollen der Oberfläche zahlt das Auswerten nicht je Abruf.

### 4. Bericht

`GET /api/netz/state` liefert `NetzStateReport` (Policy `read`) mit `generatedAt` und `hosts[]` (höchstens 64, in der Reihenfolge der Soll-Liste, gemessene Hosts ohne Soll danach sortiert).

Je Host: `id`, `label`, `error` (Meldung des Messdienstes oder „noch kein Messwert“; `null` heißt, der Host antwortet), `level` (Ampel: höchste Alarmstufe, sonst `ok`), `disks[]` mit `mount` und `usedPercent`, `swapUsedPercent` (`null`: kein Swap), `backups[]` mit `id` und `lastOk`, `alarms[]` mit `kind`, `level`, `subject` und `since`, `warumd` (additiv, T110.8: der Pfad der Vault-Notiz, die sagt, warum es diesen Host gibt — der „Warum“-Link der Seite; ohne Eintrag `null`).

Die Listen sind begrenzt (`NETZ_GRENZEN`): `disks` und `backups` je 32, `alarms` 64 je Host, `hosts` 64 je Bericht. Was darüber hinausgeht, verschwindet nicht still: `truncated` zählt je Host die fehlenden Einträge und im Bericht die fehlenden Hosts. Die Ampel eines Hosts kennt auch seine abgeschnittenen Alarme.

`fehlendeQuellen` im Bericht nennt die Ist-Quellen, die der Hub nicht lesen kann: `messwerte` (kein Messdienst), `peers` (der Messdienst kennt eigene und SSH-Hosts; Peers führt der nicht öffentliche Reader von hostmetrics zusammen), `stempel` (keine Stempel-Quelle bis T110.4). Fehlt eine Quelle, ist der Bericht unvollständig, nicht beruhigend: Ein Backup ohne Stempel zeigt `lastOk: null`, nicht „läuft“.

Zeitstempel sind ISO 8601 in UTC. Für die vier Hosts des Solls bleibt die Antwort unter 4 KB; das misst ein Test. Erweiterungen sind additive Felder mit Standardwert, die ein älterer Bericht ohne sie ergänzt bekommt (`truncated: 0`, `fehlendeQuellen: []`): Die Listen `services[]`, `agents[]`, `dataStores[]` und `dream` aus EPIC-P110 §3.1 kommen so dazu; bestehende Felder ändern sich nicht.

## Verworfene Wege

- **Regeln im Alertmanager, der Hub zeigt nur:** zwei Regelwerke, doppelte Alarme oder zwei Wahrheiten; dazu kein „seit wann“ als Zeitpunkt und kein Soll.
- **Alarm ohne `since` zulassen:** Die Oberfläche zeigte rot ohne Dauer, und ein fehlender Stempel würde von „unbekannt“ zu „kaputt“. Das widerspricht ADR-0023.
- **Selbst messen im Feature:** ein zweites Messsystem neben hostmetrics, gegen „Out“ im Epic. `netz` bleibt die Bewertung.
- **Alarme als Events in den Session-Strom:** flutet fremde Sessions und bricht K5.
- **Hysterese vom ersten Tag an:** ohne Messung des Flatterns wäre die Zahl geraten. Sie folgt, wenn der Verlauf sie zeigt.

## Konsequenzen

- Änderungen an `NetzStateReport` brauchen ein ADR; additive Felder sind erlaubt.
- Die Kosten des Auswerten hängen an der Zahl der Alarme, nicht an der Zahl der Hosts: Ein langer Zustand kostet je Fensterrand (Viertelstunde) eine 90-Tage-Abfrage, jeder Bericht eine Wochen-Abfrage je Alarm.
- „Seit wann“ ist so genau wie die Verlaufsstufe: eine Viertelstunde in den ersten sieben Tagen, drei Stunden danach. Ein Zustand, der länger als 90 Tage besteht, trägt den ältesten Verlaufspunkt als `since`.
- Dieser Schritt bewertet nur eigene und per SSH gemessene Hosts: der hostmetrics-Reader, der Peers zusammenführt, ist nicht öffentlich. Das Ändern der Alertmanager-Regeln (T110.5), der Stempel-Sammler (T110.4), das Soll aus dem Vault-SSOT (T110.6), die PWA-Seite (T110.8) und die E2E-Spec (T110.9) folgen.
- **Die Seite (T110.8, ADR-0147):** `#/netz` liest den Zustand alle 15 s; Dienste und Datenorte liest sie nur, solange ihr Reiter offen ist (30 s und 60 s, die Klasse der Datenorte ist Teil der Abfrage). Der Host-Filter bleibt über die Reiter und ein Neuladen (gerätelokal). Was der Bericht nicht lesen konnte, steht oben; ein Host ohne Abzug bleibt in jeder Liste mit seiner Meldung.
- Der Status bleibt „vorgeschlagen“, bis der Nutzer ihn am Ende des Epics annimmt.
