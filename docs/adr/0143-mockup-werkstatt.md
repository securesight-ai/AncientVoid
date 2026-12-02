# ADR-0143 — Mockup-Werkstatt: Entwurfs-Sätze als Dateien, Ansicht in echter Gerätebreite

Status: angenommen (Nutzerauftrag 02.12.2026, „arbeite alles sauber ab“) · Bezug: EPIC-P99, ADR-0058
(Datei-Betrachter, Sandbox), ADR-0130 (Ergebnisse im Chat), ADR-0142 (Ziele aus Dokumenten).

## Kontext

Mockups entstehen heute ad hoc als Einzel-HTML oder Bild unter `docs/mockups/`. Es gibt keine Struktur,
keine Prüfung und keine Ansicht in der PWA; am Handy ist ein Entwurf nur als Bild sichtbar, nie in seiner
echten Breite. Gewünscht ist ein Workflow aus Skills, der zügig Wireframes erzeugt, und eine Seite, die sie
auf Handy, Tablet und PC responsiv zeigt.

## Entscheidung

1. **Ein Satz ist ein Ordner** `docs/mockups/<id>/` mit `design-plan.json` (Schema v1,
   `packages/contracts/src/mockups`), `DESIGN.md`, `DIRECTION.md`, `screens/*.html`, `verify/*.json`. Git ist die
   Quelle der Wahrheit (K7); der Hub hält keinen eigenen Zustand. Bestehende Einzeldateien bleiben und
   erscheinen als `single`.
2. **Screens sind selbstenthaltene HTML-Dateien** (nur `_kit/` darf eingebunden werden): kein Build-Schritt
   (AGENTS.md), diff-bar. Fassungen `lo` (Wireframe) und `hi`, dazu Varianten.
3. **Lose Schemaversion.** `DesignPlan` ist ein `looseObject`: unbekannte Felder gehen nicht verloren,
   `unknownPlanFields` zeigt sie (Regel 6). `planProblems` prüft Verweise (Flow, Entscheidung, doppelte IDs).
4. **Hub liest nur.** `GET /api/mockups…` (Policy `read`); einziger Schreibweg ist die Entscheidung
   (`approve`), die `design-plan.json` ändert. Pfade nur innerhalb der `projectRoots`; Flucht und Symlinks → 404.
5. **Sicherheit.** Der Entwurf ist nicht vertrauenswürdiges, vom Agenten erzeugtes HTML (PRD §8.5): Auslieferung mit
   CSP ohne Netz, `sandbox` ohne `allow-same-origin`, Skripte nur bei `interactive: true`, `nosniff`.
6. **Echte Breite.** Das Iframe bekommt die CSS-Breite des Geräts; nur die Anzeige wird skaliert, damit
   Medienabfragen des Entwurfs die Gerätebreite auswerten.
7. **Ereignisse nur als Verweise** (`mockup.updated { id, path, hash }`, ≤ 4 KB, K5).
8. **Komponentenquellen** (shadcn-Registry u. a.) bekommen einen eigenen Vertrag in einer Folge-ADR (T99.15);
   dieses Schema trägt dafür nur `components[]`.

9. **Offline (K10)**: Liste, Plan und Ansicht sind im Service-Worker-Cache (`/api/mockups…`, nur GET); die Seite zeigt
   „Stand von …“. Die Entscheidung (POST) wird nie gepuffert.
10. **Fleet nicht in v1**: `/api/mockups` steht nicht in `FLEET_ROUTABLE`; die Seite arbeitet mit den Projekten dieses
    Hubs. Eine Aufnahme ist ein eigener Schritt (lesen ginge, `settings.manage` ist für Flotte ohnehin `deny`).
11. **Teilen** heißt: derselbe Hub, dieselbe Anmeldung — die Seite nennt die Adresse, es gibt keinen öffentlichen Link.

## Folgen

- Eine Seite, ein Format, eine Prüfung für alle Entwürfe; der Bestand bleibt unberührt.
- Schemaänderungen brauchen eine neue `schema`-Nummer und eine ADR (Regel 1).
- Skripte im Entwurf sind nur im Prototyp-Modus möglich und bleiben ohne Zugriff auf PWA, Token und Netz.
