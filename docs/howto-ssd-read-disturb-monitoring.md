# How-to: SSD Read Disturb Monitoring und Pflege

**Kontext:** Häufiges Lesen großer Dateien (z.B. Sprachmodelle) kann die Lesegeschwindigkeit auf SSDs deutlich reduzieren. Dies ist auf "Read Disturb" zurückzuführen — Lese-Vorgänge verschieben die Ladung benachbarter Speicherzellen, was mehrfache Lese- und Korrektur-Vorgänge erfordert.

**Referenz:** [`docs/2026-12-27_ssd-read-disturb-fund.md`](2026-12-27_ssd-read-disturb-fund.md) (Kais Erfahrung)

## Problem erkennen

### 1. Lesegeschwindigkeit testen

**Einfacher Test:**
```bash
# Datei lesen und Zeit messen
time cat /pfad/zu/grosser/datei.bin > /dev/null

# Oder mit hdparm (nur für Blockgeräte)
sudo hdparm -t /dev/sda

# Oder mit fio (präziser)
fio --name=readtest --rw=read --bs=1M --size=1G --filename=/pfad/zu/testfile --direct=1
```

**Vergleich:**
- Alte Datei (oft gelesen) vs. frische Kopie
- Wenn die frische Kopie deutlich schneller ist → Read Disturb vermutet

### 2. Lesemuster beobachten

**Dateien mit häufigem Zugriff finden:**
```bash
# Dateien nach Zugriffszzeit sortieren (relatime muss aktiviert sein)
find /pfad -type f -size +10G -printf '%A@ %p\n' | sort -rn | head -20

# Oder mit atime (wenn aktiviert)
ls -lu /pfad/zu/modellen/*.gguf
```

**Wichtig:** Viele Dateisysteme nutzen `relatime` (standard), was bedeutet:
- `atime` wird nur aktualisiert, wenn die Datei seit > 24h gelesen wurde ODER der `mtime` neuer ist als der `atime`
- Für präzises Monitoring: `mount -o remount,relatime,minas=0 /pfad` (nicht empfohlen für Produktivsysteme)

### 3. SMART-Werte prüfen

```bash
# SMART-Werte anzeigen (falls verfügbar)
sudo smartctl -a /dev/sda

# Relevante Werte:
# - Wear_Leveling_Count: Anzahl der Programm-/Lösch-Zyklen
# - Media_Wearout_Indicator: Restlebensdauer in %
# - Reallocated_Sector_Ct: Umgeleitete Sektoren
# - Current_Pending_Sector: Instabile Sektoren
```

**Hinweis:** SMART-Werte zeigen primär Write-Cycles, nicht Read Disturb. Aber sie geben einen Überblick über den allgemeinen Zustand.

## Lösung: Datei neu schreiben (Refresh)

### Manuell

```bash
# Atomar: erst temporäre Datei, dann umbenennen
cp /pfad/zu/modell.gguf /pfad/zu/modell.gguf.tmp
mv /pfad/zu/modell.gguf.tmp /pfad/zu/modell.gguf

# Oder mit rsync (für große Dateien sicherer)
rsync --remove-source-files /pfad/zu/modell.gguf /pfad/zu/modell.gguf.tmp
mv /pfad/zu/modell.gguf.tmp /pfad/zu/modell.gguf
```

**Vorteil:** Ladungen sind wieder "frisch", Lesegeschwindigkeit sollte wieder hoch sein.

### Automatisiert (mit Freigabe)

**Skript-Vorlage (`tools/dream/fixes/ssd-refresh.sh`):**
```bash
#!/bin/bash
# SSD-Refresh für große, häufig gelesene Dateien
# Wird vom Traumzyklus aufgerufen (nach Freigabe)

set -euo pipefail

DATEI="$1"
LOGDATEI="$2"

# Vorher messen
VORHER=$(fio --name=readtest --rw=read --bs=1M --size=1G --filename="$DATEI" --direct=1 --output-format=json | jq -r '.fio.files[0].read.bandwidth')

# Refresh
cp "$DATEI" "$DATEI.tmp"
mv "$DATEI.tmp" "$DATEI"

# Nachher messen
NACHHER=$(fio --name=readtest --rw=read --bs=1M --size=1G --filename="$DATEI" --direct=1 --output-format=json | jq -r '.fio.files[0].read.bandwidth')

# Protokoll
echo "$(date -Iseconds) Refresh: $DATEI Vorher: $VORHER MB/s Nachher: $NACHHER MB/s" >> "$LOGDATEI"

# EventStore-Eintrag (via hubctl)
hubctl event schreiben --typ ssd_refresh --datei "$DATEI" --vorher "$VORHER" --nachher "$NACHHER"
```

**Traumzyklus-Konfiguration:**
```yaml
# tools/dream/config.yaml
ssd_pflege:
  aktiviert: true
  kriterien:
    min_groesse_gb: 10
    min_lesungen_pro_woche: 50
    degradation_schwelle_prozent: 30
  refresh:
    takt_tage: 30
    zeitfenster: "04:00-06:00"
    prioritaet: nice_19_ionice_3
```

## Monitoring im Traumzyklus

### Prüfreihe "SSD-Pflege"

**Sammler:**
1. **Lesemuster:** `find` nach großen Dateien (> 10 GB) mit häufigem Zugriff
2. **Lesegeschwindigkeit:** Regelmäßiger Test mit `fio` auf repräsentativer Datei
3. **SMART-Werte:** `smartctl -a` (falls verfügbar)

**Alarme:**
- **Warnung:** Datei wird häufig gelesen (> 50 Mal/Woche)
- **Crit:** Lesegeschwindigkeit gesunken > 30% über 30 Tage
- **Info:** SMART-Werte nahe am Limit

**Vorschläge:**
- "Datei X neu schreiben für optimale Lesegeschwindigkeit"
- "SMART-Werte beobachten, SSD austauschen in X Monaten"

### Beispiel-Report

```markdown
## SSD-Pflege-Bericht — 27.12.2026

### Host: omarchy

**Datei:** `/home/kai/.cache/huggingface/models/deepseek-v4.1-flash.gguf`
- **Größe:** 132 GB
- **Letzter Zugriff:** vor 2 Stunden
- **Lesungen (geschätzt):** ~80 Mal/Woche
- **Lesegeschwindigkeit:** 2,3 GB/s (vor 30 Tagen: 5,8 GB/s)
- **Degrada­tion:** 60% ⚠️

**Empfehlung:** Datei neu schreiben (Refresh) für optimale Lesegeschwindigkeit.

**Freigabe erforderlich:** Ja (Refresh-Aktion)

---

**Datei:** `/var/lib/ollama/models/llama-3.2.gguf`
- **Größe:** 8,5 GB
- **Lesungen:** ~10 Mal/Woche
- **Lesegeschwindigkeit:** 5,6 GB/s (stabil)
- **Status:** ✅ OK
```

## Implementation in AncientVoid

### Contract-Erweiterung

```typescript
// packages/contracts/src/netz/ssd.ts
export interface SSDPflegeReport {
  readonly host: string;
  readonly dateien: SSDDatei[];
  readonly smart?: SMARTWerte;
}

export interface SSDDatei {
  readonly pfad: string;
  readonly groesseBytes: number;
  readonly letzteLesevorgaenge: number; // geschätzt
  readonly lesungProWoche: number;
  readonly lesegeschwindigkeitMBs: number;
  readonly lesegeschwindigkeitVor30TagenMBs: number;
  readonly degradationProzent: number;
  readonly letzterRefresh: string | null; // ISO 8601
}

export interface SMARTWerte {
  readonly wearLevelingCount: number;
  readonly mediaWearoutIndicator: number; // Prozent
  readonly reallocatedSectorCount: number;
  readonly currentPendingSector: number;
}
```

### Sammler

```typescript
// apps/hub/src/features/netz/infrastructure/ssd-sammler.ts
export async function sammleSSDPflege(host: string): Promise<SSDPflegeReport> {
  // 1. Große Dateien finden
  const dateien = await findeGrosseDateien(host, 10 * 1024 * 1024 * 1024); // > 10 GB
  
  // 2. Lesemuster analysieren
  for (const datei of dateien) {
    const lesungen = await zaehleLesevorgaenge(host, datei.pfad);
    const geschwindigkeit = await missLesegeschwindigkeit(host, datei.pfad);
    // ...
  }
  
  // 3. SMART-Werte (falls verfügbar)
  const smart = await leseSMARTWerte(host);
  
  return { host, dateien, smart };
}
```

### Prüfreihe im Traumzyklus

```typescript
// apps/hub/src/features/netz/application/dream.ts
export async function pruefeSSDPflege(host: string): Promise<PruefErgebnis> {
  const report = await sammleSSDPflege(host);
  const alarme: NetzAlarm[] = [];
  
  for (const datei of report.dateien) {
    // Häufiges Lesen?
    if (datei.lesungProWoche > 50) {
      alarme.push({
        kind: 'ssd_haeufiges_lesen',
        level: 'warn',
        subject: datei.pfad,
        since: new Date().toISOString(),
      });
    }
    
    // Degradation?
    if (datei.degradationProzent > 30) {
      alarme.push({
        kind: 'ssd_degradation',
        level: 'crit',
        subject: datei.pfad,
        since: new Date().toISOString(),
      });
    }
  }
  
  return { alarme, vorschlaege: erzeugeVorschlaege(report) };
}
```

## Best Practices

1. **Regelmäßig testen:** Lesegeschwindigkeit alle 30 Tage messen
2. **Dokumentieren:** Welche Dateien auf welcher SSD, Lesemuster, Wartungsintervall
3. **Beobachten:** Kais SSD im Auge behalten, Daten sammeln
4. **Refresh einplanen:** Alle 30-60 Tage bei häufig genutzten Modellen
5. **Keine Panik:** Read Disturb ist kein akutes Problem, aber die Lesegeschwindigkeit leidet

## Offene Fragen

1. **Wie stark belastet Read Disturb die SSD langfristig?** Unklar — vermutlich sehr viel später als durch Write-Cycles
2. **Gibt es SSDs, die besser damit umgehen?** Vermutlich Enterprise-SSDs mit besserem Wear-Leveling
3. **Kann man Read Disturb verhindern?** Nein, aber man kann es ausgleichen (Refresh)

## Siehe auch

- [`docs/2026-12-27_ssd-read-disturb-fund.md`](2026-12-27_ssd-read-disturb-fund.md) — Kais Erfahrung
- [EPIC-P110](../epics/EPIC-P110-netz-cockpit-traumzyklus.md) — Traumzyklus mit SSD-Pflege
- [ADR-0154](adr/0154-netz-zustand-schwellen-soll-ist-ruhe.md) — Netz-Zustand, Schwellen, Soll/Ist