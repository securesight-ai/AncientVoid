# ADR-0130 — Ergebnisse im Chat: Der Hub erkennt, was ein Zug erzeugt hat

- Status: angenommen für [P92](../../epics/EPIC-P92-ergebnisse-im-chat.md) T92.1
- Bezug: [ADR-0022](0022-attachments.md) (Anhänge), [ADR-0058](0058-projekt-explorer-dateizugriff.md)
  (Datei-Betrachter), [ADR-0057](0057-session-arbeitsort.md) (direkter Arbeitsort), AC-P92-1 … AC-P92-7,
  K2/K5/K7/K8

## Kontext

Ein Agent sollte dem Menschen Dateien liefern können, die im Chat anklickbar
sind — ansehen, herunterladen. Der Ist-Befund vom 29.11.2026 (Epic §3.1):

- Agenten haben keinen Weg in den Hub: `POST /api/attachments` ist die einzige
  Tür, Policy `attachments.upload` = Agent `deny`, und kein Adapter reicht ein
  Hub-Token an den Harness. Das Rezept in der Doku lief nur mit dem
  Geräte-Token eines Menschen.
- Der Chat machte nur `http(s)`/`mailto` klickbar; ein relativer Pfad zur
  eigenen Datei blieb Text.
- Was ein Agent **schreibt**, hatte keine Karte außerhalb der Zug-Faltung.
- Anhänge hatten einen zweiten, schwächeren Betrachter (nur Auslesetext, kein
  Download, kein PDF) als Dateien des Arbeitsordners.
- Der Arbeitsordner ist vergänglich (P14), der Anhang-Speicher dauerhaft.

## Entscheidung

1. **Der Hub erkennt Ergebnisse selbst, am Zugende.** Nach
   `session.turn_end` durchsucht er den Arbeitsordner der Session in einem
   Zeitfenster (Zugbeginn bis Zugende) und journalisiert `session.artifacts`
   — ein `system`-Ereignis mit höchstens `ARTIFACTS_MAX = 12` Verweisen
   (`ArtifactRef`: Name, relativer Pfad, MIME-Typ, Größe, Familie, Herkunft,
   Hash, optional `attachmentId`), dazu `omitted` und `reason`. Vom Harness
   und vom Agenten wird nichts verlangt; das gilt für jede Adapter-Familie.
2. **Drei Quellen, eine Reihenfolge.** `written` (Schreib-Werkzeuge des
   Zugs), `found` (Dateien mit `mtime` im Zugfenster, Git scheidet „neu" von
   „geändert"), `named` (Antworttext: relativer Markdown-Link oder Pfad in
   Backticks, der im Arbeitsordner existiert). Filter: neu, kein
   Programmtext (`isCodePath`), kein Zwischenprodukt, nicht schon gezeigt
   (Hash gegen frühere Ergebnisse der Session aus dem Journal). `named`
   hebt die Filter auf — ein benanntes Skript darf Ergebnis sein.
3. **Nur Verweise reisen (K5).** Bytes liefert die bestehende Rohroute
   (`/api/code/raw`, ADR-0058) beziehungsweise — nach dem Sichern — der
   Anhang-Speicher. Die Anhang-Route zieht bei den Garantien nach (Range/
   206, ETag, nosniff, CSP-Sandbox, `download=1`); ein Betrachter für beide
   Fundorte (`FileViewer` mit Anhang-Ziel), `AttachmentViewer` entfällt.
4. **Dauerhaft wird, was benannt wurde.** `named`-Ergebnisse sichert der Hub
   nach dem Ereignis in den Anhang-Speicher (`AttachmentStore.save`, sha256,
   dedupliziert) und journalisiert `session.artifact_saved { path,
   attachmentId }`. Alles andere bleibt live im Arbeitsordner und zeigt
   „Arbeitsordner entfernt", wenn er weg ist. Menschen sichern per Knopf
   (`POST /api/sessions/:id/artifacts`), Agenten stellen dafür einen Antrag
   (Policy `artifacts.save`: Agent `approve`). `attachments.upload` bleibt
   für Agenten `deny`.
5. **Grenzen.** Snapshots bis `MAX_ATTACHMENT_BYTES` (25 MB); keine
   Schlüsseldateien (`.env*`, `*.pem`, `*.key`, `id_rsa*`, `*.p12`,
   `*.kdbx`, `credentials*`, `secrets*`); kein automatisches OCR für
   Ergebnisse; Zeitbudget für die Suche (Startwert 1.500 ms, nach Messlauf
   T92.3 geschärft), danach `reason` statt stiller Kürzung.
6. **`AttachmentRecord`** bekommt additive Felder `origin` und `source`
   (Session, Pfad) — Herkunft für Anzeige und eine spätere Retention.

## Begründung

- **Warum der Hub und nicht der Agent?** Nur der Hub beendet jeden Zug
  zuverlässig, kennt den Arbeitsordner und darf journalisieren. Ein
  Agenten-Weg bräuchte ein Token — und das hätte entweder Rechte des
  Menschen (heutiges Rezept) oder eine neue Agentenfläche im Hub.
- **Warum nicht einfach Upload freigeben?** Dann füllt jeder Agent den
  Hub-Speicher und kann Geheimnisse dort parken. Die Erkennung ist
  read-only, gebunden auf die eigene Session, und das Sichern ist ein
  ausdrücklicher Schritt.
- **Warum Snapshots nur für Benannte?** Builds und Caches erzeugen Dutzende
  Dateien je Zug; eine Retention für Anhänge gibt es nicht. Die Benennung
  ist ein Markdown-Link — für jedes Modell eine Zeile, für den Hub ein
  Signal von Absicht.
- **Warum ein Ereignis und kein Abruf beim Öffnen?** K7: Der Zustand steht
  im Journal, ist nach Neustart und auf jedem Gerät gleich, reist über die
  Fleet-Strecke und trägt Zeitstempel (K10).

## Folgen

- Das zod-Event-Schema bleibt unverändert (`payload` ist offen); neu ist die
  Bedeutung — deshalb der Vertrag in `@ancientvoid/contracts`
  (`attachments/artifact.ts`).
- Ein leeres Ergebnis wird nicht journalisiert; das Zugende wartet nicht auf
  die Suche (sie läuft danach, asynchron, mit Kontrolle abgeben).
- `hash` auf dem Verweis ist Identität: „schon gezeigt" und „bereits
  gesichert" lesen daraus, ohne die Datei erneut zu öffnen.
- Der direkte Arbeitsort (ADR-0057) lebt mit der Unschärfe „mtime im
  Fenster" ohne Git; dokumentiert, nicht verborgen.
- Messpflicht: Laufzeit der Suche im größten realen Repo bei 20 Sessions
  (K8) vor dem Freigeben des Standardwegs.
