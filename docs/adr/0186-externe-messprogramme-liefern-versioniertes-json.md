# ADR-0186 — Externe Messprogramme liefern versioniertes JSON, der Hub liest nur

**Status:** vorgeschlagen — Auftrag am 29.12.2026 („setze alle 5 Punkte um“); die Annahme liegt beim
Menschen · **Belege:** [P0065](../../sim/P0065-externe-messprogramme-wie-powermeter-haben.md) ·
**Ergänzt:** [ADR-0117](0117-host-monitoring.md) (Host-Metriken), [ADR-0023](0023-honest-metrics.md)
(`null` ≠ 0), [ADR-0146](0146-feature-schichten-architektur.md) (Schichten) ·
**Abgrenzung:** [EPIC-P44](../../epics/active/EPIC-P44-plugin-panels-themes.md) (Plugin-Panels, gesperrt)

## Kontext

Vorschlag von Kai: externe Module getrennt halten und an AncientVoid anbinden. Die Features
`inference`, `aimetrics`, `hostmetrics` und `netz` importieren sich nicht gegenseitig, hängen aber
an Datenbank, Freigaben, Meldungen und Flotte des Hubs; die Pforte in `inference` steuert Sessions.
Sie als Module samt Oberfläche herauszulösen braucht einen Plugin-Weg, den es nicht gibt.

## Entscheidung

1. Die Trennlinie liegt bei den **Daten**. Ein externes Programm misst selbst und gibt auf stdout
   `ancientvoid.messwerte/1` aus. Der Hub kennt das Format, nie das Programm.
2. Werkzeugwissen liegt in einer Brücke außerhalb des Hubs (`scripts/messquellen/`).
3. Der Hub liest nur. Aufruf als Argumentliste ohne Shell aus der Hub-Konfiguration, mit
   Zeitgrenze, ohne den Sammeltakt aufzuhalten.
4. Externe Werte zählen in **keiner** Summe (`powerDomain` immer `null`): AncientVoid addiert
   gemessene Bauteile, andere Programme rechnen auf die Steckdose hoch.
5. Ohne Eintrag oder bei Ausfall läuft alles Übrige weiter; der Ausfall steht in `errors`.
6. Ein neues Format bekommt eine neue Versionsnummer; unbekannte Ausgabe ist ein sichtbarer Fehler.

Nicht Teil dieser Entscheidung: Engine-Anbindungen (dafür [ADR-0184](0184-inferenz-adapter-registry-offene-art-sonde-stromweg.md))
und eigene Oberflächen fremder Module (EPIC-P44).

## Folgen

Ein neues Messprogramm braucht eine Brücke und einen Konfigurationseintrag, keine Änderung an Hub,
Vertrag oder Seite. Die Werte erscheinen als Zeilen mit Verlauf, nicht als eigene Ansicht. Sie
hängen am eigenen Host, auch wenn das Programm andere Geräte misst.
