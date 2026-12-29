# 0189: AncientStudio als interne App
- **Status:** angenommen (2026-12-29, Auftrag: „AncientStudio integration sollte in main“)
- **Date:** 2026-12-29
- **Evidence:** [P0067](../../sim/P0067-studio.md)

P115 und P125, K10. Nur Hubs mit ANCIENTVOID_STUDIO=1 zeigen die eingebaute App an. Die PWA hält die reservierte Kennung außerhalb der gespeicherten Geräteliste. Die API unter /api/apps/studio verwendet apps.read und apps.start für Menschen. Fester Benutzersocket, keine externen Ziele oder Weitergabe der Geräteanmeldung. Die App rendert Text und Medien, kein fremdes HTML. Die P115-Regeln für fremde Einbettungen bleiben erhalten.

Regie-Erweiterung 29.12.2026. Nur versionierte Render und feste JSON-Aktionen über denselben Geräteweg. Projektinhalt bis 24 KiB, kein Eventpayload. Speicherung und Konfliktprüfung im lokalen Panel. Ohne bestätigten Abgleich keine Freigabe verwaister Aufträge.

Regie 011 ergänzt POST montage für gespeicherte Revisionen, GET schnitt/:rev mit positiver Dezimal-ID und POST inventar für einen lokalen Prüflauf. Dieselben Geräteberechtigungen wie beim Timingfilm.
