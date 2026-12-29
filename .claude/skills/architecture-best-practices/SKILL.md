---
name: architecture-best-practices
description: AncientVoid-Pipeline, Modultiefe, Testing-Standard.
---

# Skill: architecture-best-practices

Querschnitts-Regeln: [`AGENTS.md`](../../../AGENTS.md). AncientVoid-Verträge:
[`.claude/skills/_shared/ancientvoid-protected-invariants.md`](../_shared/ancientvoid-protected-invariants.md).
Advisory dazu: [`ponytail-review`](../ponytail-review/SKILL.md).

## Zweck

Nachschlagen, wie dieser Stack gebaut sein soll — und welche Muster schon
bezahlt sind. Kein Workflow; eine Referenz, die andere Skills anwenden.

## Wann benutzen (Trigger)

- Architektur, Schichten, Adapter-Grenzen, Anti-Pattern, „wo gehört das hin?",
  Testing-Standard.

**Nicht:** Epic planen (`epic-creation`); Diff-Advisory (`ponytail-review`).

## Hard Rules

- ✅ Contracts first: alles Geteilte liegt in `@ancientvoid/contracts`.
- ✅ Adapter sehen nur `AdapterContext` — keine Hub-Internas.
- ✅ Bug-Fix-Test muss ohne Fix scheitern.
- ✅ EventStore-Pipeline nicht in einer Funktion mit Adapter-Logik mischen.
- ❌ Hard-coded Session-/Event-Limits außerhalb der Contracts-Konstanten
  (`MAX_EVENT_PAYLOAD_BYTES` etc.).
- ✅ Struktur nach [ADR-0146](../../../docs/adr/0146-feature-schichten-architektur.md)
  und Zielstruktur [EPIC-P112](../../../epics/done/EPIC-P112-architektur-note-1.md) §3.4:
  Code nach Feature in
  `apps/hub|pwa/src/features/<f>/{domain,application,infrastructure,presentation}/`;
  Hub oben nur `main.ts`/`index.ts`/`composition/`/`features/`/`shared/`;
  öffentlich nur `index.ts` / application-API; Verdrahtung nur in
  `composition/` bzw. `app/`. `shared/` nur Allowlist — nie neue Dateien
  dort, nie Allowlist/Grenzregeln lockern. How-to:
  [`docs/howto-feature-anlegen.md`](../../../docs/howto-feature-anlegen.md).
  `check:arch` / `check:di` / `check:feature-cycles` / `check:architektur`
  müssen grün bleiben.
- ✅ PWA-Navigation nur aus dem Katalog `apps/pwa/src/app/shell/areas.ts` (EPIC-P103):
  Leiste, Dock und Mehr-Sheet lesen dieselbe Liste; ein neues Ziel bekommt dort einen Eintrag,
  keinen eigenen Menüpunkt in einer Komponente.
- ✅ PWA-Navigation nur aus dem Katalog `apps/pwa/src/app/shell/areas.ts` (EPIC-P103):
  Leiste, Dock und Mehr-Sheet lesen dieselbe Liste; ein neues Ziel bekommt dort einen Eintrag,
  keinen eigenen Menüpunkt in einer Komponente.
- ❌ Dateien über `max-lines` wachsen lassen (400 `.ts` / 300 `.tsx`;
  Composition ≤ 150, `main.ts` ≤ 200): vorher nach Schicht/Verantwortung teilen.
- ✅ Hub-`presentation/` übersetzt nur: keine Klasse außer Fehlerklassen, kein
  Modulzustand (N22), kein neues I/O (N23). Abläufe in `application/`, Regeln
  in `domain/`. `application/` liest keine Prozessumgebung; sie kommt als
  Abhängigkeit aus `composition/` (N21). Das globale `fetch` wird nicht als Wert
  gereicht (`cfg.fetch ?? fetch`): Netzfunktion ist Pflicht der Konfiguration,
  gebunden in `composition/` (N26).
- ✅ PWA: an den Nähten (`app/`, `presentation/`) keine Typ-Umgehung `as never`
  / `as unknown` — Ports tragen genaue Typen (N24). `presentation/` ruft den
  HTTP-Client nicht selbst, sondern Hooks der `application/`, die Laden,
  Speichern, busy/error, Polling und Abbruch tragen — kein `await`/`.then(` in
  der Komponente, keine Durchreich-Fassade (N25, sinkt nie).

## Phasen/Prozess

### AncientVoid-Pipeline

```text
Adapter.start(spec, ctx) → ctx.emit(EmittedEvent)
  → EventStore (seq/ts/sessionId zuweisen, K5 erzwingen, JSONL+Snapshot)
  → WS/SSE-Transport (apps/hub)
  → PWA-Projektion (apps/pwa)
```

Jede Stufe hat einen Vertrag. Ein Adapter, der EventStore-Internas kennt,
oder ein Server-Handler, der Adapter-Details interpretiert, ist das
Anti-Pattern.

### Good Practice (mindestens)

1. Adapter kommuniziert ausschließlich über `AdapterContext`
   (`AGENTS.md` Regel 2).
2. Große Inhalte gehen via `ctx.blob()` raus, Event-Payload bleibt ein Anker
   (K5, `AGENTS.md` Regel 3).
3. Jede neue State-Quelle hat einen Recovery-Pfad (K7, `AGENTS.md` Regel 4).
4. Unbekannte Provider-Events werden als `system`-Event sichtbar gemacht,
   nie still gedroppt (`AGENTS.md` Regel 6, "Fail loud").

### Anti-Pattern (mindestens)

1. Adapter importiert `@ancientvoid/core` oder `@ancientvoid/hub` direkt.
2. Adapter spawnt `child_process` direkt statt `ctx.spawnWorker`.
3. `capabilities()`, die mehr verspricht als der Code hält (Ehrlichkeitsklausel,
   README Adapter-Status-Matrix).
4. Contract-Änderung (`packages/contracts/src/*`) ohne ADR in `docs/adr/`.

### Feature-Schichten (Kurz)

| Schicht | Verantwortung |
|---|---|
| domain | reine Regeln — kein I/O, keine Uhr |
| application | Use Cases + Ports (`ports.ts`) |
| infrastructure | Port-Implementierungen |
| presentation | HTTP/WS/CLI (nur Übersetzung) bzw. UI-Komponenten (rufen Hooks der application auf) |
| Composition | bindet Ports; Features importieren sich nicht |

Zwischen Features keine Importe. Frontend: Routen + Callbacks aus `app/`.
Backend: Port beim Verbraucher, Bindung in `composition/<f>.ts`.
`create<F>Feature(deps)` — ein Parameter, Pflichtfelder; keine
Nachinjektion. Messlatte N1–N26 und Note 1:
[`EPIC-P112`](../../../epics/done/EPIC-P112-architektur-note-1.md).
Erklärung: [`docs/architecture.md`](../../../docs/architecture.md).

### Modultiefe — wann eine Naht ihren Platz verdient

| Begriff | Bedeutung |
|---|---|
| **Schnittstelle** | Signatur **plus** Invarianten, Reihenfolge, Fehlerfälle, Konfiguration. |
| **Tiefe** | Verhalten je Einheit gelernter Schnittstelle. |
| **Naht (Seam)** | Ort, an dem Verhalten austauschbar wird. |
| **Adapter** | Was an einer Naht steckt (Rolle, nicht Inhalt). |

**Drei Prüfungen:** (1) Löschtest — verschwindet die Komplexität, war es ein
Durchreicher. (2) Zwei echte Varianten vor einer Naht (`dummy` und
`local-llm` hinter `Adapter`). (3) Test und Aufrufer kreuzen dieselbe Naht
(`adapter-testkit` prüft `AdapterContext`). Rückbau: [`ponytail-review`](../ponytail-review/SKILL.md).

### Testing

Rezept und Dateilagen: [`write-tests`](../write-tests/SKILL.md).
- vitest (forks pool), Contract-Tests via `@ancientvoid/adapter-testkit`.
- Neuer Bug: Test zuerst, rot ohne Fix, grün mit Fix.
- **Ein Test, der beim ersten Lauf sofort grün ist, hat nichts bewiesen.**
  Entweder prüft er die falsche Stelle, oder der Bug ist nicht reproduziert.
- Timing-abhängige Tests (z. B. Event-Zählung nach fester Wartezeit) sind ein
  bekanntes Fragilitätsmuster in diesem Repo — Wartezeit großzügig bemessen
  oder auf ein deterministisches Signal warten statt auf `setTimeout`.

## Output-Format

Bei einer Architekturfrage:

```text
Schicht: <wo es hingehört>
Vertrag: <Invariant oder „keiner">
Good: <bestehendes Muster im Repo, mit Pfad>
Avoid: <Anti-Pattern, das die Frage riskiert>
```

## Protected Invariants (AncientVoid)

Siehe [`_shared/ancientvoid-protected-invariants.md`](../_shared/ancientvoid-protected-invariants.md).

## Determinismus-Checkliste

- [ ] Beispiel zeigt einen echten Pfad (`features/…` oder `packages/`), kein erfundenes Muster.
- [ ] Mindestens ein Repo-Pfad zitiert.
- [ ] Kein Vorschlag für neuen `shared/`-Eintrag oder `eslint-disable` an Grenzregeln.

## Verweise

- [`gates`](../gates/SKILL.md) · [`docs/architecture.md`](../../../docs/architecture.md) · [`docs/howto-feature-anlegen.md`](../../../docs/howto-feature-anlegen.md) · [`docs/adapters.md`](../../../docs/adapters.md)
