# Architekturprüfung vom 16.12.2026

Nachprüfung der [Bewertung vom 15.12.](2026-12-15_architektur-bewertung.md)
auf main `1c7bbba85` mit der Methode aus [P112 §3.10](../epics/EPIC-P112-architektur-note-1.md).
Die beiden offenen Messfragen betrafen die Anzeigelatenz unter Ruhebedingungen
und die Zeit bis zur Bereitschaft nach einem harten Stopp.

| Frage | Befund |
|---|---|
| Q1 Trennung | `check:arch` prüft 1998 Module und 6680 Kanten ohne Regelverletzung, einschließlich der Grenze zwischen PWA und Hub. |
| Q2 Backend | N1–N5, N8 und N9 sind null. `check:core-migration -- --final` bestätigt den vollständigen Ausbau von packages/core. |
| Q3 Frontend | N13, N17 und der PWA-Anteil von N15 sind null. |
| Q4 Schichten | N6, N7, N11, N12, N14 und der Hub-Anteil von N15 sind null. N10 steht in der Statusausgabe auf pending. Das zuständige `check:di` bestätigt N10 = 0. |
| Q5 Durchsetzung | `check:arch-ratchet` bestätigt das Fehlen aller drei Baselines. N15 und N16 sind null. Die 18 Regeln der .dependency-cruiser.cjs sind auf error gesetzt. `check:architektur-note1` ist in verify und gate enthalten und lokal grün. |

`npm run check:architektur -- --status` meldet für N18 646 Dateien,
4423 Tests und 13646 Erwartungen. Diese Inventarzahlen sagen nichts
über die Ausführung der Tests aus. N19 und N20 sind null.
Die Prüfungen für Zeilenlimits, Feature-Zyklen und Shared-Allowlist bestehen.

| Kriterium | Messwert | Ziel |
|---|---|---|
| K1 Freigabe | p95 10 ms | ≤ 100 ms |
| K2 Darstellung | p95 25 ms, Maximum 30 ms, 18017 gültige Zuordnungen | p95 ≤ 50 ms, bei Ruhe kein Wert über 200 ms |
| K7 Wiederanlauf | recovery max 55 ms, ready p95 1041 ms | ≤ 500 ms und ≤ 2000 ms |
| K8 Durchsatz | 596 Ereignisse/s, kein Verlust | ≥ 500 Ereignisse/s, kein Verlust |

Die [Messreihen](messlauf/2026-12-16-p112-k2-k7.md) erfüllen auf diesem
Stand die Kriterien für Note 1. Das frühere K7-Überschreiten bleibt in
der historischen Reihe dokumentiert. Die neuen Werte gelten für den
beschriebenen Host mit beschreibbarem Compile-Cache. Die Note vergibt
der Eigentümer. Die vollständige lokale und gehostete Abschlussprüfung
nach §7 ist gesondert nachzuweisen.
