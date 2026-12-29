# ADR-0188 — Ein Hub-Update zieht die gekoppelte Flotte mit

**Status:** angenommen (2026-12-29, Auftrag des Eigentümers: „Das sollte der default sein und nur bei Problemen den
Nutzer informieren und freigaben zum fixen einholen“)

## Kontext

Der Rollout hob nur den eigenen Hub. Die gekoppelten Hubs folgten von Hand oder gar nicht: Am 29.12.2026 stand einer
seit dem 16.12. still, ohne dass es jemand bemerkte. Flotten-Funktionen brauchen beide Seiten auf demselben Stand.

## Entscheidung

Nach jedem Rollout des eigenen Hubs aktualisiert der Agent ohne Rückfrage alle gekoppelten Hubs (`hubctl fleet peers`)
auf denselben Stand von `origin/main`: Datenbank sichern, `scripts/fleet-deploy.sh`, dann belegen.

Er hält an, informiert und holt eine Freigabe ein, wenn ein Hub nicht erreichbar ist oder schon vorher nicht lief, das
Update oder die Gesundheitsprüfung scheitert, das Ziel nicht von `fleet-deploy.sh` bedient wird (Windows), ein Schritt
Root braucht, laufende Arbeit abbrechen würde oder jemand anderes dort gerade ausrollt.

## Folgen

- Dienste neben dem Hub, deren Neustart Antworten abbricht (Evo-Pool und Brücke), gehören nicht zum Default.
- Der Ablauf steht im Skill `hub-neustart-live`; er ist noch kein Teil eines Skripts.
