# SSD Read Disturb Fund — Kais Erfahrung mit DeepSeek v4.1 Flash

**Datum:** 27.12.2026  
**Quelle:** Kai (Nutzer)  
**Kontext:** Lokales Sprachmodell (DeepSeek v4.1 Flash 1214) auf SSD-basierter Infrastruktur

## Problem

Kais lokale DeepSeek-Instanz wurde deutlich langsamer:
- **Vorher:** ~1500 t/s Prefill, 30-40 t/s Decode
- **Nach längerem Betrieb:** Deutlich spürbar langsamer, lange Texte (70.000 Tokens) brauchten 70-137 Sekunden statt 40-45 Sekunden

## Diagnose

Kai hat den entscheidenden Test gemacht: **dieselbe Datei frisch kopieren und die Lesegeschwindigkeit vergleichen**

- **Alte Datei:** 2,3 GB/s
- **Frische Kopie auf derselben SSD:** 5,8 GB/s

**Ursache:** Read Disturb (Lese-Störung)

## Was ist Read Disturb?

Bei TLC-Speicher (3 Bit pro Zelle) passiert Folgendes:

1. **Zellenstruktur:** Jede Zelle speichert eine von acht fein abgestuften Ladungen
2. **Lese-Vorgang:** Um eine Zeile zu lesen, legt die SSD an alle anderen Zeilen desselben Blocks Spannung an
3. **Ladungs-Verschiebung:** Jedes Lesen verschiebt die Ladung der Nachbarn minimal
4. **Korrektur-Lesevorgänge:** Irgendwann sind die Stufen nicht mehr sauber unterscheidbar → SSD liest mehrfach mit angepassten Spannungen und korrigiert
5. **Aufräumen:** Bei sehr häufigem Lesen kopiert die SSD Daten intern um und bremst dabei alles andere

## Warum traf es Kais Setup so schnell?

- **Modellgröße:** ~132 GB (DeepSeek v4.1 Flash)
- **Lese-Volumen:** 33-44 GB pro langem Text
- **Wiederholung:** ~300 lange Texte seit 16.12. → jede Datei etwa 80-100 mal komplett gelesen
- **Block-Lesungen:** Mehrere tausend Seiten pro Block, jede gelesene Seite stört die übrigen
- **Schwellenwert:** Studien sehen die Grenze bei gleichmäßigem Lesen um 400.000-560.000 Lesevorgängen

## Lösung

**Modelldateien einmal neu auf die SSD schreiben** (einfach kopieren/löschen + neu laden)

**Ergebnis:**
- Vorher: 70-137 Sekunden für 70.000 Tokens
- Nachher: 40-45 Sekunden für 70.000 Tokens
- **~3x schneller**

## Bekannte Fälle

- **Samsung 840 EVO:** Bekanntester Fall, dort allerdings durch Alterung statt durch Lesen
- **KLEVV-SSD:** Alte Dateien lasen mit 22-49 MB/s, nach dem Kopieren mit über 2.000 MB/s
- **Test mit 15 modernen SSDs:** Beim reinen Lesen brach das Tempo z.B. für 33 Sekunden um 79% ein

## Implikationen für AncientVoid

### 1. Dream-Cycle-Erweiterung

Der Traumzyklus sollte **SSD-Lesemuster beobachten** und bei folgenden Kriterien warnen:

- **Datei wird häufig gelesen:** > 50 vollständige Lesevorgänge pro Woche
- **Lesegeschwindigkeit sinkt:** Messbare Dekgradation über Zeit
- **Große Dateien:** > 10 GB (Modell-Dateien, Datensätze)

**Maßnahmen:**
- Alarm: "Datei X wird häufig gelesen, Lesegeschwindigkeit könnte sinken"
- Vorschlag: "Datei neu schreiben (Refresh) für optimale Lesegeschwindigkeit"
- Automatisierung (mit Freigabe): Gelegentliches Neuschreiben großer, häufig gelesener Dateien

### 2. Modell-Verwaltung

Für lokale Sprachmodelle:

- **Beobachtung:** Wie oft wird ein Modell geladen? Wie oft komplett gelesen?
- **Wartung:** Regelmäßiger Refresh (z.B. alle 30 Tage) bei häufig genutzten Modellen
- **Dokumentation:** Welches Modell auf welcher SSD, Lesemuster, Wartungsintervall

### 3. Hardware-Beobachtung

- **SMART-Werte:** `Wear_Leveling_Count`, `Media_Wearout_Indicator`
- **Lesegeschwindigkeits-Monitoring:** Regelmäßige Tests (z.B. `hdparm -t` oder `fio`)
- **Vergleich:** Alte vs. neue Dateien auf derselben SSD

## Offene Fragen

1. **Wie stark belastet das die SSD?** Kai: "Keine Ahnung, ich werde es beobachten, aber bestimmt auch ein Faktor."
2. **Wann wird eine SSD defekt durch Read Disturb?** Unklar — vermutlich sehr viel später als durch Write-Cycles
3. **Gibt es SSDs, die besser damit umgehen?** Vermutlich Enterprise-SSDs mit besserem Wear-Leveling

## Nächste Schritte

1. **In Epic P110 aufnehmen:** Dream-Cycle-Erweiterung für SSD-Beobachtung
2. **Monitoring implementieren:** Lesegeschwindigkeit-Tests in den Traumzyklus
3. **Dokumentation:** Wie man Read Disturb erkennt und was zu tun ist
4. **Beobachtung:** Kais SSD im Auge behalten, Daten sammeln

## Quellen

- Kai's Erfahrung mit DeepSeek v4.1 Flash 1214
- Moorhuhn Benchmark (Mitte Dezember 2026)
- Test: Alte Datei vs. frische Kopie auf derselben SSD
- Samsung 840 EVO Fall (bekanntes Read-Disturb-Problem)
- Test mit 15 modernen SSDs (Lesegeschwindigkeits-Einbruch)

---

**Anhang:** Kais Original-Beitrag im Chat (27.12.2026)