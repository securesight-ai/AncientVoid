# Architektur-Bewertung AncientVoid nach dem Backend-Umzug (P106) — 2026-12-11

**Art:** referenz · Maßstab und Fragen Q1–Q5 wie in der [Neubewertung vom 04.12.](2026-12-04_architektur-neubewertung.md)
und der [Analyse vom 03.12.](2026-12-03_architekturanalyse.md). Geprüft ist main `e8364f4f` (nach #1070/#1071).
Gemessen wurde mit `find`/`grep`/`wc` und den Prüfskripten des Repos; die Zahlen unten sind reproduzierbar.
Eine Note vergibt dieses Dokument **nicht**: Kai hat main `8b7fdc27` mit Note 3 bewertet, die Note für diesen
Stand ist sein Urteil. Die Einschätzung am Ende ist meine und als solche gekennzeichnet.

## Bewertung gegen die Anforderung

| | Anforderung | Stand | Erfüllt |
|---|---|---|---|
| Q1 | Frontend und Backend getrennt | Unverändert: PWA spricht nur HTTP und WS. | **ja** |
| Q2 | Backend in Features | `packages/core` ist gelöscht (04.12.: 47.867 Z.). 54 Hub-Features; 61.451 von 62.694 Feature-Zeilen (98 %) liegen in Schichtordnern; nur 3 Features bestehen noch aus `presentation/` allein. | **ja**, mit Vorbehalt unten |
| Q3 | Frontend in Features | Nicht Teil von P106. 132 von 336 PWA-Dateien in `features/` liegen in Schichtordnern (39 %); Kai zählte 69 % ohne Schicht auf Zeilenbasis. | **nein** (P112 Stufe C) |
| Q4 | Vier Schichten je Feature | 18 von 54 Hub-Features haben alle vier Schichtordner. Die Sessions-Kette ist nur umbenannt: `SessionsService` erbt über fünf Klassen (`SessionLifecycleHalt` → `…Steer` → `…Open` → `SessionWorkspaceBase` → `SessionRuntime`). 34 `application/`-Dateien importieren `node:`-I/O. | **nein** (P112 Stufe B) |
| Q5 | Verstöße technisch ausgeschlossen | Schichtregeln greifen in `check:arch` (pre-push, CI). Die Baseline hält **455** bekannte Verstöße, die `max-lines`-Ausnahmeliste 90 Dateien. Die neuen Prüfungen aus P112 (`application-ohne-io`, `keine-vererbung`, …) fehlen noch. | **teilweise** |

## Bilanz gegenüber dem 04.12.

| Messgröße | 04.12. | 11.12. | Richtung |
|---|---|---|---|
| `packages/core` | 47.867 Z., 37 Features greifen darauf zu | gelöscht, kein `@ancientvoid/core`-Import mehr | besser |
| `composition/legacy.ts` | 956 Z. (`wireLegacy` in einer Funktion) | gelöscht; Boot in fünf Stufen (`boot-*.ts` je ≤ 111 Z.) und `hub.ts` (31 Z.) | besser |
| `route-context.ts` (`RouteDeps`, `RouteContext`) | 258 Z., ~40 Routen-Dateien hängen daran | gelöscht; 0 Importe | besser |
| `app.ts` | 393 Z. (Fastify, Hooks, alle Routen) | 7 Z. Einstieg; Fabrik in `composition/app*.ts` (je ≤ 135 Z.) | besser |
| `main.ts` | 29 Z. | 30 Z. | gleich |
| Größte Composition-Datei | `legacy.ts` 956 | `sessions.ts` 141 (Limit 150) | besser |
| DB und Migrationen | in `core/platform`, globale Liste | `composition/db.ts` + je Feature `infrastructure/migrations.ts`; 44 globale Ids unverändert | besser |
| Config | eine Datei in `core` | `composition/config.ts` (75 Z.) + Teilschemata je Feature; Schema und `parse({})` byte-gleich zur alten | besser |
| Hub-Features mit allen vier Schichten | 1 von 46 | 18 von 54 | besser |
| Sessions-Vererbungskette | 3 Dateien | 5 Klassen in 5 Dateien | **schlechter/gleich** |
| Baseline `check:arch` | 455 | 455 | gleich |

## Was P106 erreicht hat und was nicht

**Erreicht:** Der Umzug aus `packages/core` ist vollständig, und mit ihm fallen die drei Sammelstellen, die Kai
bemängelt hat (`legacy.ts`, `route-context.ts`, `core/platform`). Jede Route deklariert ihre eigenen schmalen Deps
(Agent B, #1047–#1066). Verhalten blieb gleich: `route-inventory`, `db-schema`, `referenz-*.md` unverändert,
Hub-Tests grün, ein echter Hub-Start mit Wegwerf-Konfig läuft und beendet sich sauber.

**Nicht erreicht, bewusst nicht Teil von P106:**
- Die Sessions-Kette ist weiter Vererbung; Use Cases davor ändern daran nichts (P112 T112.44–52).
- 34 `application/`-Dateien machen I/O direkt (P112 `application-ohne-io`).
- `platform/` (10 Dateien) und `modules/session-diff.ts` existieren noch (P112 T112.10/11).
- Das Frontend hat nur die Hülle (P112 Stufe C).

**Entwurfsfragen, die Kai entscheiden muss:**
1. **Boot in Stufen.** `bootPlatform → bootSessions → bootServices → bootApp → bootLifecycle` reichen ihre Ergebnisse
   als benannte Typen (`Platform`, `SessionStack`, `Services`) weiter. Das ist kein Kontext für Features, aber es sind
   drei Bündel mit 20 bis 25 Feldern. Zählt das als Sammelobjekt, ist die Alternative, mehr in Feature-Verdrahtungen zu ziehen.
2. **`AppWiring`/`HubAppDeps`.** Die App-Fabrik hat weiter eine breite Eingabe (`HubAppDeps`, zwei Hälften unter
   `composition/`), und `deriveWiring` reicht geteilte Instanzen an drei Routen-Gruppen. Beides liegt in `composition/`.
3. **`src/app.ts` bleibt als 7-Zeilen-Einstieg** (rund 100 Importe in Tests, Skripten, Companion und `index.ts`); die D3-Regel
   dafür besteht weiter.

## Meine Einschätzung (nicht die Note)

P106 ist inhaltlich fertig; die Note hängt an Q3 und Q4. Ohne P112 Stufe B und C ändert sich nach meiner Messung an
Q4 und Q5 nichts Wesentliches. Ich würde erwarten, dass Kai wegen der entfallenen Sammelstellen eine Stufe besser
bewertet als 3, die 1 aber erst nach P112 sieht.

## Methode und Grenzen

- Zeilen- und Dateizahlen mit `find`/`wc`; „Schichtordner“ heißt Pfad enthält `/domain/`, `/application/`,
  `/infrastructure/` oder `/presentation/`. Das sagt nichts darüber, ob der Inhalt in der richtigen Schicht liegt.
- „34 `application/`-Dateien mit `node:`-I/O“ zählt Importe von `node:fs`, `child_process`, `net`, `http(s)`, `os`, `dns`,
  `worker_threads`, `sqlite`; Kais Zahl 38 stammt aus einer anderen Zählung (andere Modulliste). Beide zeigen dasselbe Muster.
- Die PWA-Zahlen sind Dateien, nicht Zeilen; Kais 69 % sind Zeilen.
- Keine Laufzeit-Abnahme gegen Echtdaten: Gemessen wurde nicht gegen eine produktive `hub.config.json` oder Datenbank.
- Messwerte K1/K2/K7/K8: [2026-12-11-p106-schlussmessung.md](messlauf/2026-12-11-p106-schlussmessung.md).
