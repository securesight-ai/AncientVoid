# Architekturanalyse AncientVoid — 2026-12-03

Eingefrorene Analyse (Stand `origin/main` `cb89eeed`). Folgedokument:
[Architekturredesign](2026-12-03_architekturredesign.md).

**Ergebnis:** Gemessen an der Qualitätsanforderung unten ist die Architektur
**mangelhaft (Note 5)**. Frontend und Backend sind getrennt und die Pakete
sauber geschichtet, aber **innerhalb der Features gibt es keine Schichten** —
weder als Ordner noch als Regel. Das Fundament trägt; die Mängel sind
behebbar, ohne neu anzufangen.

## Maßstab: die Qualitätsanforderung

| | Anforderung |
|---|---|
| Q1 | Frontend und Backend sind getrennt. |
| Q2 | Das Backend ist in Features geschnitten. |
| Q3 | Das Frontend ist in Features geschnitten. |
| Q4 | Jedes Feature hat vier Schichten: presentation, application, domain, infrastructure. |
| Q5 | Schichtverletzungen sind durch Linting und Pakete technisch ausgeschlossen. |

## Ist-Bild

```mermaid
flowchart TB
  subgraph FE["Frontend · apps/pwa"]
    PF["43 Features<br/>26 davon in einem Zyklus"] --> API["shared/api.ts<br/>1852 Z. · 112 Importeure"]
  end
  subgraph BE["Backend"]
    HUB["apps/hub · 52 Routen-Dateien<br/>RouteDeps mit 48 Feldern"] --> CORE["packages/core · 50 Module<br/>export * in einen Namensraum"]
    CORE --> SM["SessionManager<br/>4131 Z. in 3 Dateien · I/O + Logik"]
  end
  CON["packages/contracts<br/>DTOs + Adapter-SPI"]
  PLG["adapters · workers · loops"]
  API -- "HTTP / WS" --> HUB
  FE -.-> CON
  BE -.-> CON
  PLG -.-> CON
  CORE --> PLG
```

Der Schnitt ist heute **erst Technik, dann Fach**: Pakete (`contracts`, `core`,
`hub`) bilden grobe Schichten, darin liegen Fachmodule. Ein Feature ist dadurch
über drei Pakete verteilt (38 von 50 core-Modulen haben ein Gegenstück in
`hub` und `contracts`). Die Anforderung verlangt das Umgekehrte: erst Fach,
dann Schicht.

## Bewertung gegen die Anforderung

| | Stand | Beleg | Erfüllt |
|---|---|---|---|
| Q1 | Getrennt | PWA spricht nur HTTP/WS; Regel `pwa-no-hub-internals`; 83 PWA-Dateien nutzen `contracts` | **ja** |
| Q2 | Fachmodule vorhanden, aber verteilt | 50 core-Module ohne Zyklen; jedes Feature liegt in `contracts` + `core` + `hub` | teilweise |
| Q3 | Features vorhanden, aber verknäult | 43 Features, **26 in einem Zyklus**, 19 gegenseitige Importpaare; Infrastruktur (`windows`, `shell`, `workspace`) liegt als Feature daneben; über 30 globale `CustomEvent`-Namen als Bus ohne Typen | teilweise |
| Q4 | Keine Schichten | **0 Ordner** mit Schichtnamen; core: 86 von 294 Dateien machen I/O direkt, darunter alle großen Fachdateien; PWA: 91 von 131 Komponenten-Dateien importieren die API direkt, 15 nutzen `localStorage`/`WebSocket` direkt; hub: 13 von 52 Routen-Dateien rufen `fs`/`child_process` | **nein** |
| Q5 | Nicht ausgeschlossen | Es gibt **keine einzige Schichtregel**. Die 9 Regeln in `.dependency-cruiser.cjs` prüfen Paketgrenzen und haben Lücken (siehe unten). Kein Feedback im Editor, `check:arch` fehlt im `pre-push`-Hook | **nein** |

Note: Q4 und Q5 sind der Kern der Anforderung und beide nicht erfüllt → **5**.
Gegen die eigene Entscheidung ADR-0020 (ohne Schichten je Feature) läge die
Note bei 3–.

## Wo die fehlenden Schichten am meisten kosten

- **`SessionManager`** ([session-manager-runtime.ts](../packages/core/src/modules/sessions/session-manager-runtime.ts),
  [-workspace.ts](../packages/core/src/modules/sessions/session-manager-workspace.ts),
  [-lifecycle.ts](../packages/core/src/modules/sessions/session-manager-lifecycle.ts)):
  4131 Zeilen, 84 öffentliche und 74 private Methoden, 14
  Konstruktor-Parameter in fester Reihenfolge, Abhängigkeit zu 13 von 50
  Modulen. Das Audit-Räumen (EPIC-P82) hat die Klasse in eine
  **Vererbungskette** über drei Dateien zerlegt (`SessionManager` →
  `SessionManagerWorkspace` → `SessionManagerRuntime`): ein Datei-, kein
  Verantwortungsschnitt. Orchestrierung, Regeln und Dateizugriffe bleiben in
  einem Objekt.
- **`SessionTail`** ([SessionTail.tsx](../apps/pwa/src/features/session/SessionTail.tsx)):
  3226 Zeilen, 63 `useState`, 36 `useEffect`, 77 Importe. Meistgeänderte
  Datei der PWA (67 Commits, knapp vor `api.ts` mit 66).
- **`RouteDeps`** ([route-context.ts](../apps/hub/src/route-context.ts)): 48
  Felder, davon 45 optional; alle Routen-Plugins bekommen alles. Fehlende
  Teile fallen zur Laufzeit auf (501), nicht beim Kompilieren.
- **`@ancientvoid/core`** exportiert 51 Module per `export *`: Die
  Modulgrenze gilt nur innerhalb von core.
- **`main.ts`** des Hubs: 917 Zeilen Verdrahtung ohne Struktur.

## Lücken der heutigen Prüfung

1. `no-circular` sieht Zyklen nur zwischen Dateien; ADR-0020 verspricht
   „keine Zyklen zwischen Modulen“. Der PWA-Zyklus fällt durch diese Lücke.
2. `tsPreCompilationDeps: false` ignoriert Typ-Importe.
3. Keine Regel für PWA-Features, keine Dateigrößen-Grenze.
4. Nur in CI (`verify`), nicht im Editor und nicht vor dem Push.
5. Tests importieren tief (core: 141 von 181 Testdateien, hub: 108 von 111)
   und zementieren damit die heutige Dateistruktur.

## Was trägt und bleibt

- `contracts` als gemeinsame Sprache, steht allein (geprüft).
- Adapter, Loops, Worker sehen nur `contracts` (geprüft) — echte Plugins.
- EventStore mit K5/K7-Disziplin, Recovery aus JSONL.
- `dependency-cruiser` ist eingerichtet und Pflicht-Check in CI: Das Werkzeug
  für Q5 ist schon da, es fehlen die Regeln.

## Werkzeug-Hinweis

Pylance (Pyright) prüft in Python Typen und Importe, kennt aber keine
Schichten. Das Python-Werkzeug für Schichtregeln ist `import-linter` (oder
`tach`). In TypeScript entspricht dem `dependency-cruiser` (CI) plus
`eslint-plugin-boundaries` (Meldung direkt im Editor).

## Methode und Grenzen

`depcruise` über `apps` und `packages` (0 Verstöße, 934 Module, 2734
Abhängigkeiten); eigener Modulgraph über Importe inkl. Typ-Importe
(Tarjan-SCC); Zeilen und Änderungshäufigkeit aus `git`; I/O und API-Zugriffe
per Import-Suche (`node:fs`, `node:child_process`, `node:sqlite`, `shared/api`).
Nicht untersucht: Laufzeit, Testqualität, Sicherheit, CSS, i18n-Texte.
