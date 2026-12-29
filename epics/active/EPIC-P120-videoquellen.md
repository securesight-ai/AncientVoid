# EPIC-P120 — TikTok und Instagram in der Videoanalyse

**Status:** Planungsentwurf · **Tracker:** [#1495](https://github.com/securesight-ai/AncientVoid/issues/1495) · **Phase:** P120 · **Dauer:** 2–3 Karten nach Anbieterprüfung
**Abhängigkeit:** Start nach grünen Exit-Kriterien von [P119 §7](EPIC-P119-session-oberflaeche-platz-reiter-browser.md#7-definition-of-done). Grundlage ist [P10.5](EPIC-P10.5-media-video-analysis.md).

Vorprüfung am 20.12.2026. Von vier offenen PRs berührt #1489 die Einstellungen. Die Sessionliste lieferte HTTP 401. Vor Umsetzung Startcheck wiederholen.

## 1. Ziel

Ein Link zu einem TikTok-Video oder Instagram-Reel soll zur selben Ansicht mit Transkript, Zeitmarken und Schlüsselbildern führen wie eine eigene Datei. Vor dem Start sieht man, welches Konto und welche Verarbeitung der Hub verwendet.

## 2. Scope

Je Anbieter zuerst nachweisen, welche eigenen oder freigegebenen Videos sich über erlaubte Schnittstellen tatsächlich abrufen lassen. Einstellungen bieten Verbinden, Status, erneute Freigabe und Trennen. Keine Passworteingabe im Hub, kein Cookie-Import, keine Umgehung von Zugriffsbeschränkungen. Für ungeeignete Links bleibt der lokale Dateiimport erreichbar.

## 3. Design-Details

Der Contract unterscheidet Anbieter, Video-ID, Verbindungsstatus und Abrufberechtigung. Der Hub nimmt nur bekannte Linkformen an, prüft Weiterleitungen und begrenzt Laufzeit und Dateigröße. Pro Anbieter getrennte Zugangsdaten über den Vermittler. Die PWA erhält nur Status und Kontobezeichnung. Der Hub bindet die Autorisierung an das anfordernde Gerät und verwirft abgelaufene oder wiederverwendete Rückrufe. Nach erfolgreichem Abruf übernimmt die bestehende Medienpipeline. Eine Kontoanbindung erteilt keine Cloud-Freigabe.

## 4. Aufgaben

- [ ] T120.1 Für beide Anbieter jeweils Abruf, erforderliche Freigaben und Grenzen anhand eines eigenen Testvideos belegen. Reine Metadaten genügen nicht. Fehlende Berechtigungen dokumentieren (PRD §8.5).
- [ ] T120.2 ADR und Contracts für Verknüpfung, Widerruf, Status nach Neustart und Fehler festlegen (K5, K7).
- [ ] T120.3 Kontoaktionen in Einstellungen und Quellenerkennung im Analyseformular umsetzen. Offline Status mit Stand zeigen (K10).
- [ ] T120.4 Abruf und Übergabe an P10.5 mit anonymisierten Fixtures je Anbieter prüfen (K5, K7).

## 5. Acceptance Criteria

- AC-P120-1 Je Anbieter zeigt ein E2E-Fall Verbinden, Link, Analyse, Ergebnis in der Session und Trennen. YouTube und Datei bleiben separat grün.
- AC-P120-2 (PM120-1) Wenn ein Anbieter nur Metadaten freigibt, dann muss die PWA den Grund und Dateiimport zeigen. Ein Routentest belegt, dass kein leerer Auftrag entsteht.
- AC-P120-3 (PM120-2) Wenn eine Freigabe erlischt, dann muss der Hub den Abruf stoppen und eine neue Verbindung anbieten. Neustarttest mit widerrufener Freigabe und Prüfung der Logs auf Geheimnisse (K7).
- AC-P120-4 (PM120-3) Wenn ein Link auf ein unzulässiges Ziel führt, dann muss der Hub vor dem nächsten Abruf abbrechen. Integrationstest mit kontrollierter Weiterleitung.
- AC-P120-5 (PM120-4) Wenn das Gerät offline ist, dann muss die PWA den letzten Stand mit Zeitstempel anzeigen und Kontoänderungen sperren. Playwright mit unterbrochener Verbindung (K10).

## 6. Premortem

1. **PM120-1** Eine Anmeldung gelingt, aber der Anbieter liefert kein Video. Abruf separat vor der Freischaltung nachweisen.
2. **PM120-2** Ein Widerruf lässt veraltete Berechtigungen zurück. Vor jedem Abruf prüfen und sensible Daten aus Ereignissen fernhalten.
3. **PM120-3** Kurzlinks leiten auf fremde Ziele um. Jeden Schritt vor dem Abruf validieren.
4. **PM120-4** Alte Kontodaten wirken wie ein aktueller Status. Offlinezustand und Alter sichtbar kennzeichnen.

## 7. Definition of Done

Beide Anbieter mit echtem Abruf belegt, alle ACs und Repo-Gates grün. Offene Anbieterfreigaben bleiben als Blocker sichtbar. Eine ausstehende Geräteabnahme geht nach P000.
