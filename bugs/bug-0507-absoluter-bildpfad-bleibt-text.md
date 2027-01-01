---
id: BUG-0507
slug: absoluter-bildpfad-bleibt-text
status: open
severity: S3
area: pwa
instance: dev
commit: "d0c9bbd5b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1836"
epic: ""
created: 2026-12-27
reporter: Kai (Nutzer)
---

# BUG-0507 — Ein Bild in der Antwort bleibt Text, wenn der Agent den absoluten Pfad nennt

## Gesehen

Eine Antwort enthielt sechs Bilder als `![Titel](/…/<projekt>/bilder/1.png)`. Alle Dateien lagen im
Arbeitsordner der Session. Im Chat standen nur die sechs Titel als Text: kein Bild, kein Link, kein
Hinweis.

## Erwartet

Liegt die Datei im Arbeitsordner der Session, erscheint das Bild, egal ob der Pfad relativ oder
absolut geschrieben ist. Liegt sie außerhalb, sagt der Chat das, statt nur den Titel zu zeigen.

## Repro

Voraussetzung: Hub läuft, eine Session mit Arbeitsordner `<projekt>`, darin `bilder/a.png`.

1. Den Agenten mit `![A](bilder/a.png)` antworten lassen: Das Bild erscheint.
2. Den Agenten mit `![A](<projekt>/bilder/a.png)` und dem vollen absoluten Pfad antworten lassen.
3. Antwort in der PWA ansehen.

**Ergebnis nach Schritt 3:** Es steht nur „A“ da.

**Häufigkeit:** immer.

Vom Nutzer in der PWA gesehen, danach mit `sessionFileTarget` nachgestellt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Zugriff über Tailscale |
| Commit | `d0c9bbd5b` (main; die Pfadregel ist im laufenden Stand gleich) |
| Node-Version | 26.13.1 |
| Adapter | claude (Markdown ist adapterunabhängig) |
| Repro-Weg | PWA |

## Logs

```text
absoluter Pfad im Arbeitsordner -> null
relativer Pfad                  -> bilder/a.png
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/shared/markdown.test.ts` | grün, der absolute Pfad im Arbeitsordner fehlt |

Ohne Fix müssten rot sein:

- Ein absoluter Pfad innerhalb des Arbeitsordners wird zum relativen Ziel und damit zum Bild.
- Ein absoluter Pfad außerhalb zeigt Titel und Hinweis, nicht nur den Titel.
- Weiter `null`: Pfade mit `..` und Ordner, die nur gleich beginnen (`<projekt>-kopie/a.png`).

## Eingrenzung

- `apps/pwa/src/shared/ui/markdown.ts`, `isInternalHref` und `sessionFileTarget`: Jeder Pfad mit
  führendem `/` wird abgelehnt, ohne Vergleich mit dem Arbeitsordner.
- `apps/pwa/src/shared/ui/Markdown.tsx`, `bildNode`: Ohne Ziel bleibt nur `<span>` mit dem Titel.

Die Grenze „nur Dateien der eigenen Session“ aus BUG-0443 bleibt richtig. Es fehlt nur die Umrechnung
eines absoluten Pfads, der innerhalb dieser Grenze liegt.

Verwandt: BUG-0443 (Bild in der Antwort), BUG-0485 (angesehenes Bild außerhalb des Projekts).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen
