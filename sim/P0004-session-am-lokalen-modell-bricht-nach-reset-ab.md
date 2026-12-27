---
id: P0004
title: Session am lokalen Modell bricht nach Grafikprozessor-Reset ab
status: open
area: scripts
opened: 2026-12-26
updated: 2026-12-26
models: [av-evo/qwen4-35b]
adr: []
skills: []
superseded_by:
---

# P0004: Session am lokalen Modell bricht nach Grafikprozessor-Reset ab

**Suspected cause:** loom-serve verliert mitten in der Antwort die Rechnung (Kernel:
`ring gfx_0.0.0 timeout`, `GPU reset begin`) und beendet den Strom mit Status 200 **ohne**
`finish_reason`. Der Pool (`scripts/evo/server.mjs`) leitete so einen Strom als ganze
weiter: kein Status ≥ 500, keine gescheiterte Registrierung — das Modell blieb im Pool und
sagte für den nächsten Versuch nur noch „unavailable“. Aus einem Abbruch wurden vier
Meldungen und ein Zug mit `reason:"error"`.

## Attempts

Nachgetragen am 26.12.2026 aus dem Lauf — die Erwartungen standen vor den Messungen nur
im Kopf, nicht hier.

- V1 2026-12-26
  - **Context:** Hub `b8767b958`, pi 1.10.0, `av-evo/qwen4-35b`, Session `e231bacb…`;
    Hub-Events, Journal des Modellpools, Kernel-Journal.
  - **Change:** Nur lesen, drei Quellen an einer Zeitachse.
  - **Why:** „Lokale Modelle arbeiten nicht sauber“ — zuerst den Auslöser finden, nicht
    die Meldung.
  - **Hypothesis:** Der Adapter oder das Modell selbst versagt (Kontingent, Kontext,
    Start).
  - **Expected (before the test):** Ein Fehler beim Start oder ein voller Kontext.
  - **Result:** Weder noch. 18:11:30 Modell geladen („ready“, 48,1 GiB), 18:15:04 Prompt,
    18:16:02 Ring-Timeout, 18:16:04 `driver_failure … gpu.event_wait`, 18:16:06 erst
    jetzt `evo stop` — durch den zweiten Versuch von pi, nicht durch den Abbruch. In 14
    Tagen der einzige Reset (der 93. seit dem Boot).
  - **Decision:** übernommen.
  - **Evidence:** `bugs/bug-0476-evo-pool-strom-ohne-schluss.md`, Abschnitt „Logs“.

- V2 2026-12-26
  - **Context:** Pool mit Stellvertreter für loom-serve (`scripts/evo/server.test.mjs`);
    Antwortformat von loom-serve am Gerät gelesen (Strom und ohne Strom).
  - **Change:** Der Pool prüft jede Antwort mit Status 200 auf den Schluss, wirft das
    Modell raus und stellt dieselbe Anfrage einmal neu, wenn noch kein Stück weiterging.
  - **Why:** V1 — der Abbruch ist nicht bestellbar, die Reaktion des Pools ist es.
  - **Hypothesis:** Erkennt der Pool den Strom ohne Schluss, merkt der Mensch vom Reset
    nichts.
  - **Expected (before the test):** Antwort ohne Schluss → Journal `evo abort` und
    `evo stop`, zweiter Start, ganze Antwort beim Client; zweimal abgebrochen → 507 mit
    Grund; nach einem Stück nie eine Wiederholung; geht der Mensch, bleibt das Modell.
  - **Result:** Bestätigt. Drei Tests ohne Fix rot (Antwort kam ohne Schluss an, kein
    Neuladen), mit Fix 38 von 38 grün. Zwei Fehler auf dem Weg, beide vom Test gefangen:
    `shape()` schrieb die Modellkennung in den Anfragekörper (die Wiederholung traf kein
    Katalogmodell mehr), und der Vorwärmweg gab `busy` nicht frei.
  - **Decision:** übernommen (PR #1784, gemergt).
  - **Evidence:** `scripts/evo/server.mjs` (`relay`), `scripts/evo/server.test.mjs`.

- V3 2026-12-26
  - **Context:** wie V1; `classifyProviderError` in `packages/contracts`.
  - **Change:** Der Satz „Stream ended without …“ bekommt Titel und Hinweis.
  - **Why:** Auch nach V2 bleibt bei schon gelieferten Stücken eine Meldung — sie muss
    den Fall beim Namen nennen.
  - **Hypothesis:** Eine Regel mehr genügt; die Kategorie ändert kein Verhalten.
  - **Expected (before the test):** Aus „Fehler beim Provider“ wird „Antwort des Modells
    brach ab“.
  - **Result:** Teilbestätigt. Die Regel gilt, das Review fand zwei Lücken: pi-ai nennt
    denselben Fall in zehn Wortlauten (Regel erweitert), und die Kategorie `server` zählt
    nach ADR-0076 zur technischen Unterbrechung mit automatischer Fortsetzung (bis zu
    drei Anläufe) — eine Wirkung, die der PR-Text zuerst bestritt.
  - **Decision:** übernommen mit Nachbesserung (PR #1787).
  - **Evidence:** `packages/contracts/src/harness/provider-error.ts`, Review auf #1787.

- V5 2026-12-26
  - **Context:** Review auf #1784 (Kommentar, kein Blocker) mit Nachstellungen an einer
    Kopie der Pooldateien.
  - **Change:** Ursache erst nach `stop(worker)` lesen; `[DONE]` nur am Zeilenanfang als
    Schluss; die Wirkung des 900-s-Zeitlimits in Akte und Commit-Text genannt.
  - **Why:** Zwei Lücken aus V2: Die Treibermeldung kam bei loom-serve erst mit dem Ende
    (Journal sagte „loom-serve meldete: nichts“), und `[DONE]` im Text des Modells zählte
    als Schluss.
  - **Hypothesis:** Loom sagt die Ursache mit seinem Ende; steht sie erst nach dem Stopp
    fest, stimmt der Satz.
  - **Expected (before the test):** Stellvertreter, der die Meldung erst bei SIGTERM
    schreibt → Journal „… der Grafikprozessor-Treiber meldete einen Fehler“; Stück mit
    „data: [DONE]“ im Text ohne Schluss → `evo abort` und `evo stop`.
  - **Result:** Bestätigt. Beide Tests ohne die Nachbesserung rot, mit ihr 40 von 40 grün.
  - **Decision:** übernommen.
  - **Evidence:** `scripts/evo/server.test.mjs` („donetext“, „lateline“), Nachbesserungs-PR
    zu BUG-0476.

- V4 2026-12-26
  - **Context:** Evo mit echtem Grafikprozessor.
  - **Change:** Keine; offene Frage.
  - **Why:** V2 ist nur am Stellvertreter bewiesen.
  - **Hypothesis:** Nach einem Treiberfehler braucht der Kernel rund 10 s für den Reset;
    früher geladen, trifft das Modell das halb zurückgesetzte Gerät.
  - **Expected (before the test):** Beim nächsten echten Reset: `evo abort`, 15 s Wartezeit,
    Neuladen, ganze Antwort im Chat; keine vier Meldungen mehr.
  - **Result:** offen — nicht bestellbar, nur am nächsten echten Abbruch sichtbar.
  - **Decision:** offen.
  - **Evidence:** —
