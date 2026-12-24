# ADR-0163 — Sitzungsstand: PR-Zustand je Sitzungszweig als additives Feld der Session-Liste

Status: vorgeschlagen (EPIC-P123 T123.3, 24.12.2026; Abnahme ist das Menschen-Gate am Epic-Ende) · Bezug:
[EPIC-P123](../../epics/EPIC-P123-sitzungsstand-auf-einen-blick.md) Entscheidung 3, ADR-0160 (Arbeitsstand:
Vorbild der Hintergrundmessung), ADR-0056 (GitLab über `glab`), ADR-0094 (GitHub als zweiter Forge),
ADR-0146 (Featureschichten), PRD §9 (K5, K7, K8, K10).

## Kontext

Die Liste `GET /api/sessions` sagt nichts darüber, ob die Arbeit einer Session schon am Forge ansteht: ob
ein PR offen ist, gemergt oder ohne Merge geschlossen wurde. „Wartet auf dich“ stimmte deshalb nicht
(EPIC-P123). Der Hub kennt beide Forges schon lesend (`glab` im Feature `forge`, `gh` in der
Issue-Bridge), aber nur auf Abruf und nur für GitLab.

Der Nutzer entschied (Entscheidung 3): Der Host kommt aus der Arbeitskopie der Session, nichts wird je
Projekt konfiguriert. Je Host ein Leser hinter einem Hafen. Der offene PR gilt, sonst der neueste. Nur
lesen, kurz gepuffert, Fehler sichtbar.

## Entscheidung

1. **Vertrag additiv.** `PullRequestState` in `@ancientvoid/contracts`
   (`packages/contracts/src/sessions/pull-request-state.ts`), Feld `pullRequest` an jeder Zeile von
   `GET /api/sessions` und an `GET /api/sessions/:id`. Kein bestehendes Feld ändert Bedeutung.
   `outcome`: `open` (ein offener PR), `merged` (kein offener, der neueste ist gemergt), `closed`
   (kein offener, der neueste ohne Merge geschlossen),    `none` (der Forge hat geantwortet: nie ein PR), `unknown`. Dazu `number`, `title` (reiner Text, höchstens 200 Zeichen — Daten, nie Auszeichnung,
   PRD §8.5), `error` (`rate-limited`, `timeout`, `offline`, `no-credentials`, `unsupported-host`,
   `failed`), `ci` (`pending` läuft oder wartet, `green` bestanden, `red` fehlgeschlagen; `null` ohne
   PR oder ohne Checks — ein Wert, kein Listenfeld, darum K5-unbedenklich) und `measuredAt`.
   `PULL_REQUEST_NOT_MEASURED` steht an einer Session, bis die erste
   Messung eintrifft: `unknown` ohne Fehlergrund.
2. **Hafen im Feature `forge`.** `BranchPrReader.read({ projectPath, branch })` liefert die
   PR-Kandidaten am Zweig (Nummer, Titel, offen, gemergt, `updatedAt`, CI `pending | green | red |
   null`) und wirft `ForgeReadError` mit seiner Klasse. Zwei Leser in `infrastructure/`: GitHub über
   `gh pr list --repo … --head … --state all --limit 20 --json …` als reine argv-Übergabe mit Zeitlimit,
   das Token aus `forge.github.tokenFile` (erste Zeile) als `GH_TOKEN`, sonst das angemeldete `gh` des
   Betriebsnutzers; GitLab über den bestehenden glab-Weg (`resolveProject`, MRs am Quellzweig,
   `fetchPipelines`) mit dem Läufer des Forge-Dienstes. `ForgeServiceApi.cached` nimmt additiv eine
   Zeit zu leben je Aufruf.
3. **Zuordnung über die Arbeitskopie.** `ForgeGit.remoteUrl` und `parseRemoteUrl` nennen den Host:
   `github.com` → GitHub; `gitlab.com` oder der in `forge.gitlab.host` konfigurierte Host → GitLab;
   alles andere — auch kein Remote, eine unlesbare Remote oder ein abgeschalteter Forge-Dienst — heißt
   `unknown` mit `unsupported-host` („Forge nicht angebunden“). Die Wahl (`selectPullRequest`) ist eine
   reine Funktion: der offene PR (bei mehreren der neueste), sonst der neueste, leer → `none`.
4. **Fehlerklassen sichtbar.** Drossel → `rate-limited`; Zeitlimit und Abbruch → `timeout`; Netz →
   `offline`; Zugang abgelehnt oder Werkzeug fehlt → `no-credentials`; sonst `failed`. Der letzte gute
   Wert bleibt und trägt die Klasse; ohne früheren Wert heißt die Lage `unknown` mit der Klasse. Die CI
   steht im Vertrag (`ci`): Das Etikett von T123.5 trennt „CI rot“ von „PR offen“ (EPIC-P123, Rang 6
   und 8), und die Faktenzeile nennt den CI-Zustand.
5. **Gepuffert und im Hintergrund.** Je Zweig (Taste aus Host, Projekt und Zweig) höchstens ein Abruf
   in 60 s über den Puffer des Forge-Dienstes. `SessionSampler` (aus `SessionWorkStates` von ADR-0160
   verallgemeinert; Feature `sessions`) misst im Hintergrund: je Session alle 60 s, höchstens zwei
   gleichzeitig, nie wartend. Die Liste liest nur (`get`, `refresh`).
6. **Nur gemessen, was einen PR haben kann.** Nicht archiviert, auf einem Zweig (kein losgelöster
   Kopf), und eigene Commits (`workState.ahead > 0`) oder ein eigener Zweig (nicht der Hauptzweig).
   Alles andere bleibt `unknown` ohne Fehlergrund — nie `none`.
7. **Kein Zustand (K7), kein Schreiben.** Der PR-Zustand wird nicht gespeichert und nicht ins Journal
   geschrieben; der Hub ruft den Forge nur lesend auf.

## Folgen

- PWA und hubctl lesen das Feld, ohne dass sich ein bestehendes Feld ändert. Die Ableitung des
  Etiketts (T123.5) baut darauf.
- Kosten: je Zweig alle 60 s höchstens ein `gh`- oder `glab`-Aufruf (GitLab: einer je MR für die
  Pipelines, höchstens 20), gestutzt auf zwei gleichzeitige Messungen. Ein langsamer Forge verzögert nur
  seine eigene Messung; seine Aufrufe enden nach 15 s.
- Zugangsdaten: GitHub braucht `forge.github.tokenFile` oder ein angemeldetes `gh` auf dem Rechner des
  Hubs, GitLab das konfigurierte `glab`. Fehlt beides, bleibt `unknown` mit `no-credentials`.
- Grenze: Ein neuer GitLab-Host außerhalb von `gitlab.com` braucht den Eintrag `forge.gitlab.host`
  (die `glab`-Umgebung kennt nur einen Host). GitHub Enterprise ist nicht angebunden.
- Tests: `packages/contracts/test/sessions/pull-request-state.test.ts`,
  `apps/hub/test/features/forge/pull-requests.test.ts`, `apps/hub/test/features/forge/pr-readers.test.ts`,
  `apps/hub/test/composition/pull-requests.test.ts`,
  `apps/hub/test/features/sessions/pull-request.routes.test.ts`,
  `apps/hub/test/features/sessions/session-sampler.test.ts`.
