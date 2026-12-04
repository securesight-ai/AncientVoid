# EPIC-P101: offene Punkte nach der Neubewertung vom 4. Dezember 2026

Quelle: Neubewertung des Integrationsbranchs `integration/p101-sauber` (`6d8304c7`, Slices #743–#754),
Vergleich mit `docs/2026-12-03_architekturanalyse.md`. Dies ist die Arbeitsliste daraus.

**Gesamturteil:** 4 (ausreichend, vorher mangelhaft). Regeln fast alle gebaut und wirksam, umgezogen ist
aber vor allem die Hülle: 71 % des Frontend-Codes und rund 80 % des Backend-Codes liegen weiter ohne Schichten.

Zählung Regeln: 8 erfüllt, 10 teilweise, 6 offen. Alle 34 Aufgaben in der Epic-Datei sind noch offen
(Belege setzt der Hub erst nach dem Merge nach main).

Legende Zuständigkeit: **Owner** = Repo-Owner/Code-Owner (Agenten dürfen `.github/`, CODEOWNERS,
Allowlist nicht ändern), **Agent** = Agent, Review durch Code-Owner, **Mensch** = Freigabe/Entscheidung.

## A. Vor dem Merge nach main (in dieser Reihenfolge)

- [ ] **A1 (Owner)** `verify` in `.github/workflows/ci.yml` um `check:arch-ratchet`, `check:feature-cycles`,
  `check:max-lines`, `check:di`, `check:shared-allowlist` erweitern. Ohne das prüft nur der lokale Rechner;
  die Regeln sind bis dahin nicht verbindlich. (Pflicht-Check `verify`: heute nur `check:arch` + lint.)
- [ ] **A2 (Owner)** Personen in CODEOWNERS eintragen und Branch-Schutz „Require review from Code Owners“
  einschalten. Sonst bleibt Stufe 3 des Genehmigungswegs (Code-Owner-Review) Papier.
- [ ] **A3 (Mensch)** `.shared-allowlist.json` committen (logging, session, ui, i18n; adr „0146“, ohne
  Agent-Trailer), danach Review durch Code-Owner. Ausnahmen heute: Allowlist leer, 337 Altverstöße
  eingefroren (`api.ts` allein 129).
- [ ] **A4 (Agent)** Neue Regel `presentation-ohne-io`: kein `node:fs`, kein `child_process` in `presentation/`.
  33 von 98 presentation-Dateien im Hub tun das; sie kommen in die Baseline, damit die Lücke nicht wächst.
- [ ] **A5 (Agent)** ESLint-Grenzregeln auf `apps/pwa` ausdehnen (heute von ESLint ausgenommen,
  keine Editor-Rückmeldung im Frontend; `node:*` in `domain` fängt nur `check:arch`).

## B. Umbau nachholen

- [ ] **B1 (Agent)** Sessions-Backend fertig zerlegen (T101.19–T101.22 nachholen):
  Vererbungskette Runtime → Workspace → Lifecycle abbauen (4317 Z. in 3 Dateien, gewachsen), die fünf
  `enable*`-Methoden im SessionManager als Bindung nach `composition/sessions.ts`, Use Cases je Gruppe
  statt davorgesetzt. `core/sessions` 5897 → 7189 Z. gewachsen.
- [ ] **B2 (Agent)** `RouteDeps` abbauen (49 Felder, 48 → 49 gewachsen): jedes Feature bekommt nur seine Ports.
- [ ] **B3 (Agent)** `composition/legacy.ts` (956 Z., ausgenommen) schrumpfen; Ziel D7: ≤ 150 Z. je Datei,
  `main.ts` ≤ 200, ohne Ausnahmeliste.
- [ ] **B4 (Agent)** Slices 9–11 (T101.28–T101.32; liegen auf `ralph/EPIC-P101` auf omarchy):
  Fachlogik aus `packages/core` (47.867 Z., 79,9 % des Backend-Fachcodes, 37 Features greifen darauf zu)
  in `features/*/{domain,application,infrastructure}`; `platform/` und `packages/core` auflösen (Phase 5);
  `export *` in core (47) abbauen.
- [ ] **B5 (Agent)** Backend: von 46 Features haben 44 nur `presentation/`; vollständig geschichtet ist nur
  `vault` (477 Z. = 0,8 % in domain/application/infrastructure, 11.558 Z. = 19,3 % in presentation).
- [ ] **B6 (Agent)** Frontend: 35 von 40 Features ohne Schichten (28.235 Z., 71 %). Fertig sind composer,
  session, settings, vault; `overview` ohne `infrastructure`.
- [ ] **B7 (Agent)** `pwa/shared/` abbauen: 5.988 Z. außerhalb der erlaubten Ausnahmen
  (logging, session, ui, i18n = 6.813 Z.) ins nutzende Feature, u. a. `api.ts` (1566 Z., 121 Importeure).
- [ ] **B8 (Agent)** Komponenten mit direktem API-Zugriff: 85 von 152 über Hooks/application führen.
- [ ] **B9 (Agent)** Feature-Importe zwischen Features: 43 Altverstöße der Baseline (davon 16 aus `session`)
  und 33 Kanten im Frontend abbauen; Baseline auf null.

## C. Prüfkette schließen

Heute fängt nur der lokale `npm run gate` alles; die CI nur `check:arch` und ESLint-D5–D7.

- [ ] **C1** Baseline und Sperrklinke: `check:arch-ratchet` und `check:max-lines` vergleichen gegen main;
  solange main keine Baseline hat, greifen sie erst nach dem Merge → nach dem Merge nachprüfen, dass sie
  tatsächlich rot werden, wenn die Zahl steigt (430 Verstöße, 94 Größenausnahmen).
- [ ] **C2** `presentation`-Regel `presentation-ohne-io` (A4) auch in `check:arch` und im pre-push.
- [ ] **C3** Der pre-push-Hook lässt sich lokal umgehen: Verbindlichkeit nur über A1/A2 (CI + Code-Owner).
- [ ] **C4** Review durch Code-Owner steht in keiner Station außer CI/Branch-Schutz → mit A2 erledigt.

## D. Nicht untersucht (nachholen)

- [ ] **D1** Slices 9–11 und Testhub auf omarchy (waren von der Bewertung aus nicht erreichbar).
- [ ] **D2** Laufzeitverhalten und E2E nach dem Umbau (Playwright mobile/tablet/desktop).
- [ ] **D3** PRs #742/#755 (Dark-Läufe, nicht Architektur): Review läuft getrennt bei Kai.

## Bilanz zum Vergleich (3. → 4. Dezember)

| Messgröße | 3. Dez. | 4. Dez. | Richtung |
|---|---|---|---|
| Frontend-Features in einem Zyklus | 26 | 0 | besser |
| Kanten zwischen Frontend-Features | 100 (19 gegenseitig) | 33 (keine gegenseitig) | besser |
| globale `CustomEvent`-Namen | 31 | 3 | besser |
| Komponenten mit direktem API-Zugriff | 91 von 131 | 85 von 152 | besser |
| Schichtregeln im Prüfwerkzeug | 0 | 9 | besser |
| `SessionTail.tsx` | 3226 Z. | 180 Z. | besser |
| `main.ts` | 917 Z. | 29 Z. | besser |
| `pwa/shared/api.ts` | 1852 Z., 112 Importeure | 1566 Z., 121 Importeure | gemischt |
| `pwa/shared` gesamt | 12.655 Z. | 12.801 Z. (5.988 außerhalb Ausnahmen) | schlechter |
| SessionManager-Kette | 4131 Z. | 4317 Z. | schlechter |
| `RouteDeps` | 48 Felder | 49 Felder | schlechter |
| `export *` in core | 51 | 47 | kaum |
