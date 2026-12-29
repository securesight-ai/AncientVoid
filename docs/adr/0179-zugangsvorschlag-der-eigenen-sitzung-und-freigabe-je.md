# 0179: Zugangsvorschlag der eigenen Sitzung und Freigabe je Paketbefund

- **Status:** vorgeschlagen
- **Date:** 2026-12-29
- **Evidence:** [P0043](../../sim/P0043-sitzungssteuerung-beansprucht-platz-und-nachtmeldungen.md)

## Anlass

Der Reporter einer Sitzung erhielt bei der globalen Vorschlagsroute 403. Für einen Vorschlag
braucht er weder Zugriff auf fremde Karten noch eine Freigabeberechtigung. Bei Paketmeldungen
haben der Start der Prüfung und das Veröffentlichen eines Befunds unterschiedliche Folgen.

## Entscheidung

Der Reporter darf einen Zugangswunsch per POST an `/api/sessions/:sessionId/access-proposal`
melden (Ergänzung zu ADR-0164 und ADR-0166, P124). Die geprüfte Sitzung kommt allein aus dem Pfad.
Die Antwort beschränkt sich auf Zustand und Neuanlage. Fleet bleibt ausgeschlossen.
Die Eingabe von Werten bleibt beim Vermittler. Die Grenze für Systemregeln aus ADR-0170 bleibt bestehen.

Die Paketprüfung im Traumzyklus (P110) erfordert eine ausdrückliche Aktivierung pro Hub.
Die Lockfile-Prüfung benötigt keinen externen Dienst. OSV erhält bei Auswahl öffentliche
npm-Paketnamen und Versionen. Das optionale Modell bekommt bis zu 50 Befundtitel.
Die Glocke stellt jeden Titel separat zur Entscheidung. Erst ein Ja eines Menschen über
`settings.manage` veröffentlicht genau diesen Titel. Modellantworten bleiben im Hub.
Der Vermittlerzugang ist eine eigenständige Berechtigung und erzwingt die Entscheidung in der Glocke nicht.

## Folgen

Der atomare Stand in `paket-check.json` enthält Datum, Einstellungen, Befunde und Entscheidungen.
Altstände ohne Quellenwahl starten deaktiviert. Vor dem POST wird der Versand reserviert.
Bei unklarem Ausgang nach Timeout oder Neustart ist manuelle Kontrolle auf GitHub nötig.
Ein explizites Nein bleibt gespeichert, solange der Befund fortbesteht.
