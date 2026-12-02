# ADR-0145 — Komponentenquellen für Entwürfe: ein Vertrag, Transporte dahinter

Status: angenommen (Nutzerauftrag 02.12.2026, Entscheidung 4: „so, wie es für uns am besten funktioniert und in Zukunft
modular erweiterbar und skalierbar ist“) · Bezug: EPIC-P99 T99.15, ADR-0144.

## Kontext

Entwürfe sollen auf vorhandene Bausteine zurückgreifen können (Projekt-Designsystem, shadcn-kompatible Registries,
später weitere Kataloge). Ein MCP-Client im Hub wäre ein Transport, kein Ziel: er bringt Sitzungszustand,
Fremdprozesse und Schlüsselverwaltung mit, bevor auch nur eine Quelle ihn braucht.

## Entscheidung

1. **Vertrag zuerst.** `ComponentSource` (`packages/contracts/src/mockups/components.ts`): `id`, `kind`,
   `capabilities()`, `search`, `describe`, optional `install`. Ein einheitlicher `ComponentDescriptor` (Name, Quelle,
   Version, Framework, Abhängigkeiten, Lizenz, Vorschau-Verweis; `looseObject`, nichts wird still verworfen).
2. **Ehrlichkeitsklausel.** `capabilities()` sagt, was die Quelle wirklich kann; `install: true` nur, wenn `install`
   Dateien liefert. Fehlende Lizenz bleibt als fehlend sichtbar.
3. **Quellen v1:** `local` (Bausteine aus `docs/mockups/_kit/wire.css` und optional `docs/mockups/components.json`),
   `shadcn-registry` (offenes Registry-Format direkt per HTTP/JSON, Namensräume wie in `components.json`).
   **Kein MCP-Client in v1.** Kommt eine zweite Quelle, die ihn braucht, wird er ein weiterer Transport hinter
   demselben Vertrag (`kind: "mcp"`), ohne den Vertrag zu ändern.
4. **Ranking über den Quellen** (`rankComponents`): Textnähe, Framework, bereits gewählte Komponenten, Stichwörter aus
   Richtung/Briefing. Eigenbau, deterministisch, ohne Modell.
5. **Ausfall degradiert sichtbar:** jede Quelle hat ein Zeitlimit; scheitert sie, steht Grund und Quelle in der Antwort
   (`sources[]`), ein Zwischenspeicher-Treffer trägt `cachedAt`, die lokale Quelle antwortet immer. Kein Test hängt
   von einem Fremddienst (Fixtures, eingespeistes `fetch`).
6. **Netz-Sicherheit:** Registry-URLs nur `https:`, nicht `localhost`, keine privaten/Loopback-/Link-Local-IP-Literale,
   Antwortgröße und Zeit begrenzt. Bekannte Grenze: Namen, die erst per DNS auf private Adressen zeigen, fängt v1
   nicht ab; Registry-Einträge kommen aus einer Projektdatei, die ein Mensch pflegt.
7. **Ort der Adapter:** v1 als getrennte Dateien in `packages/core/src/modules/mockups/components/`, die nur
   `@ancientvoid/contracts` importieren (außer `local` für das Dateilesen). Auslagerung in eigene Pakete bleibt
   mechanisch, sobald ein dritter Adapter existiert (YAGNI).
8. **Lesend:** `GET /api/mockups/components` ist `read`; nichts wird in Projekte geschrieben.

## Folgen

- Neue Quellen sind Plug-ins; Contract-Suite (`componentSourceContract`) gilt für jede.
- Die Suche zeigt Quelle und Ausfallgrund, nie ein leeres „nichts gefunden“ bei Netzfehler.
- Pläne halten gewählte Komponenten in `design-plan.json#components[]` mit Quelle und Version fest.
