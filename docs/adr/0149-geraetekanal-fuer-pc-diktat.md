# ADR-0149 — Gerätekanal für das PC-Diktat

**Status:** akzeptiert (2026-12-08) · **Betrifft:** AncientVoid P108, VoidWarden P18, K5/K7/K9

## Entscheidung

Die authentifizierte PC-PWA meldet ihre flüchtige Präsenz unter ihrer
`clientId` sowie Formfaktor, Sichtbarkeit und letzte Aktivität. Der Hub bindet
die Registrierung an die beim Authentifizieren ermittelte Geräte- und
Kontozugehörigkeit. Andere Clients können diese Angaben weder als
Zugehörigkeitsbeweis vorgeben noch fremde Geräte sehen. Server-Nachrichten
adressieren genau die registrierte Verbindung. Wiederverwendbare Tokens
gehören in den Authorization-Header. Der Kanal verfällt bei Verbindungsverlust
oder Hub-Neustart.

Der Companion verwendet seinen dedizierten Kiosk-Geltungsbereich. Eine
Anforderung ist auf das eigene Konto begrenzt und je Gerät auf sechs pro Minute
gedrosselt. Der Hub wählt die zuletzt aktive geeignete PC-PWA. Ein Vorgang
verknüpft anforderndes Gerät, Zielverbindung und `requestId`. Start und Stopp
enthalten weder Audio noch Diktattext. Der Kiosk erhält 202 bei Zustellung oder
409 mit einem maschinenlesbaren Grund. „Hört am PC“ folgt erst auf die
bestätigte Aufnahme in der PWA. Nach 15 Sekunden ohne Rückmeldung meldet der
Kiosk einen Timeout. Ein Reconnect spielt alte Aufnahmeanforderungen nicht nach.

Die sichtbare PC-PWA verwendet den bestehenden Aufnahmepfad. Sie beginnt
ferngesteuert nur mit erteilter Mikrofonberechtigung. Der zweite Tipp adressiert
die laufende Aufnahme. Das geeignete fokussierte Feld dieser PC-PWA ist das
einzige Einfügeziel. Fehlt es oder wechselt der Fokus während der Aufnahme,
legt die PWA den Text in die Zwischenablage dieses PCs. Die PWA meldet den
tatsächlichen Ausgang und verschickt keinen Prompt. Die bestehende PC-Geste
bleibt für manuelles Starten und Stoppen verfügbar.

Die Nachrichten bleiben unter 4 KB, gelangen weder in den EventStore noch
ins Diktatprotokoll und werden nicht aus Agent-Ereignissen erzeugt. Die PWA
beendet eine ferngesteuerte Aufnahme bei Verlust des Kanals oder lässt sie
vor Ort sichtbar stoppen. Diktattext bleibt auf dem bestehenden STT-Weg.

## Abnahme

Policy- und Zwei-Client-Tests belegen, dass Zielkonten getrennt bleiben und
dass ein Hintergrund-Tab oder fehlendes Mikrofonrecht den passenden Grund
zurückgibt. Ein Browser-Test prüft Einfügen ohne Senden sowie den bereits
beschlossenen Zwischenablage-Rückfall.
