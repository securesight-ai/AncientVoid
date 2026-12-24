# Performance-Runde: Journal, Änderungen-Ansicht, Dateibaum (23.12.2026)

**Funktionsprobe, keine Abnahme.** Die Load lag am Ende des Laufs bei 9,2 / 8,7 / 8,8 (Grenze für eine Abnahme: unter 2).
Keine K-Messlatte wird damit als erfüllt behauptet.

## Prüfstand

- AMD Ryzen 7 5800X (16 Threads), Entwicklungsrechner mit laufenden Sitzungen; Node v26.13.1
- Alt: `a92c8e00c` (nur Hub-Quellcode). Neu: derselbe Stand plus die noch nicht committete Änderung (BUG-0457, BUG-0460).
- Werkzeug: eigenes Skript (unten), `performance.now`, `process.cpuUsage`, `monitorEventLoopDelay`; alt und neu abwechselnd im selben Prozess.
- Daten: Kopie eines echten Journals (84 546 Zeilen), Worktree mit 199 Commits im Diff-Fenster. Kein Modell beteiligt.

## Ergebnis (Median, Wand-ms)

| Vorgang | n | alt | neu |
|---|---|---|---|
| Token-Bilanz, erster Abruf | 5 | 2294 | 329 |
| Token-Bilanz, Folgeabruf | 5 | (rechnet neu, 2294) | 1 |
| Ältere Seite, erster Abruf | 3 | 38 | 31 |
| Ältere Seite, Folgeabruf | 6 | 44 | 3 |
| Diff, erster Abruf | 1 | 11026 | 9123 |
| Diff, Folgeabruf | 3 | 10234 | 161 |
| Dateibaum, Folgeabruf | 3 | 89 | 78 |

Die Token-Bilanz lieferte in allen 5 Runden alt und neu dasselbe Ergebnis.

## Was das nicht sagt

- Der erste Diff-Abruf bleibt mit rund 9 s langsam; gewonnen ist vor allem der Folgeabruf.
- Die längste Blockade der Ereignisschleife ist neu teils höher: Diff erster Abruf 93 ms (alt 20), Dateibaum 38–47 ms (alt 14–17).
- Der Dateibaum ist praktisch unverändert.
- Weder Netz noch PWA sind gemessen. BUG-0456 (Flotte) und BUG-0461 (Kompression) deckt dieser Lauf nicht ab.
- Die ersten Diff-Abrufe sind Einzelwerte ohne Streuung.

## Rohzahlen

```text
Journal dd31a162-0e53-4ab4-9700-69eff6916ec0: 84546 Zeilen, höchste seq 84546, ältere Seite ab seq 67637
   gleiches Ergebnis: true (generated=710356, usageEvents=18, lastSeq=84546)
A1 Bilanz alt (Seiten à 1000)        n=5 Wand-ms 2287 2329 2223 2294 2317 | Median 2294 | min 2223 | max 2329 | CPU-ms 2883/2815/2612/2647/2784 | Loop-Max-ms 14/5/4/5/6
A2 Bilanz neu, erster Abruf          n=5 Wand-ms 306 329 322 384 420 | Median 329 | min 306 | max 420 | CPU-ms 358/384/340/415/449 | Loop-Max-ms 8/9/8/14/9
A3 Bilanz neu, Folgeabruf            n=5 Wand-ms 1 1 1 1 1 | Median 1 | min 1 | max 1 | CPU-ms 1/1/1/1/1 | Loop-Max-ms 0/0/0/0/0
A4 ältere Seite alt, erster Abruf    n=3 Wand-ms 37 38 48 | Median 38 | min 37 | max 48 | CPU-ms 43/46/54 | Loop-Max-ms 2/2/3
A5 ältere Seite neu, erster Abruf    n=3 Wand-ms 34 30 31 | Median 31 | min 30 | max 34 | CPU-ms 48/39/57 | Loop-Max-ms 3/3/2
A6 ältere Seite alt, Folgeabruf      n=6 Wand-ms 47 44 36 44 41 37 | Median 44 | min 36 | max 47 | CPU-ms 59/51/42/49/47/43 | Loop-Max-ms 2/2/2/2/2/2
A7 ältere Seite neu, Folgeabruf      n=6 Wand-ms 3 3 3 2 1 2 | Median 3 | min 1 | max 3 | CPU-ms 4/4/4/3/1/2 | Loop-Max-ms 2/0/0/0/0/0
Bilanz in allen 5 Runden gleich: true
B1 Diff alt, Aufruf 1                n=1 Wand-ms 11026 | Median 11026 | min 11026 | max 11026 | CPU-ms 4705 | Loop-Max-ms 20
B2 Diff neu, Aufruf 1                n=1 Wand-ms 9123 | Median 9123 | min 9123 | max 9123 | CPU-ms 4810 | Loop-Max-ms 93
B3 Diff alt, Folgeabruf              n=3 Wand-ms 10290 10234 10115 | Median 10234 | min 10115 | max 10290 | CPU-ms 4394/4212/4282 | Loop-Max-ms 19/21/22
B4 Diff neu, Folgeabruf              n=3 Wand-ms 143 163 161 | Median 161 | min 143 | max 163 | CPU-ms 57/85/69 | Loop-Max-ms 13/15/16
B5 Dateibaum alt                     n=1 Wand-ms 95 | Median 95 | min 95 | max 95 | CPU-ms 54 | Loop-Max-ms 17
B6 Dateibaum neu                     n=1 Wand-ms 75 | Median 75 | min 75 | max 75 | CPU-ms 42 | Loop-Max-ms 36
B7 Dateibaum alt                     n=3 Wand-ms 89 83 96 | Median 89 | min 83 | max 96 | CPU-ms 56/41/48 | Loop-Max-ms 14/14/16
B8 Dateibaum neu                     n=3 Wand-ms 74 78 87 | Median 78 | min 74 | max 87 | CPU-ms 49/40/48 | Loop-Max-ms 38/45/47
Diff-Fenster: 199 Commits · Load am Ende: 9.18 8.69 8.78
```

## Messskript

Aufruf: `node mess.ts <alt-code> <neu-code> <messordner> <session-id> <worktree> <basis-sha> <repo-wurzel>`

```ts
/**
 * Messlauf 23.12.2026, Performance-Runde: alter Stand (main a92c8e00c, nur Hub-Quellcode)
 * gegen den Arbeitsbaum — gepaart und abwechselnd im selben Prozess, gleiche Last für beide.
 *
 * Aufruf: node mess.ts <alt-code> <neu-code> <messordner> <session-id> <worktree> <basis-sha> <repo-wurzel>
 */
import { readFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";

const [altRoot, neuRoot, dir, sessionId, worktree, baseSha, repoRoot] = process.argv.slice(2);
if (!altRoot || !neuRoot || !dir || !sessionId || !worktree || !baseSha || !repoRoot) throw new Error("siehe Kopfkommentar");

interface Ev {
  seq: number;
}
interface OldStore {
  tail(id: string, afterSeq: number, limit?: number): Promise<Ev[]>;
}
interface NewStore extends OldStore {
  scan(id: string, afterSeq: number, batchSize?: number): AsyncIterable<Ev[]>;
}
interface Tally {
  add(events: Ev[]): void;
  result(): Record<string, unknown>;
}
interface DiffResult {
  commits?: unknown[];
}
interface TreeResult {
  total?: number;
}

/** Der Modulpfad steht erst zur Laufzeit fest (alter Stand oder Arbeitsbaum); geprüft wird, dass die genannte Funktion existiert. */
async function fn<T>(path: string, name: string): Promise<T> {
  const mod = (await import(path)) as Record<string, unknown>;
  const value = mod[name];
  if (typeof value !== "function") throw new Error(`${path} hat keine Funktion ${name}`);
  return value as T;
}
const src = (root: string, rel: string) => `${root}/apps/hub/src/${rel}`;

type Sample = { wall: number; cpu: number; loopMax: number };
const samples = new Map<string, Sample[]>();
async function timed(name: string, run: () => Promise<unknown>): Promise<void> {
  const loop = monitorEventLoopDelay({ resolution: 2 });
  loop.enable();
  const cpu = process.cpuUsage();
  const start = performance.now();
  await run();
  const wall = performance.now() - start;
  const used = process.cpuUsage(cpu);
  loop.disable();
  const list = samples.get(name) ?? [];
  list.push({ wall: Math.round(wall), cpu: Math.round((used.user + used.system) / 1000), loopMax: Math.round(loop.max / 1e6) });
  samples.set(name, list);
}
function report(): void {
  for (const [name, list] of samples) {
    const wall = list.map((s) => s.wall).sort((x, y) => x - y);
    const median = wall[Math.floor(wall.length / 2)];
    console.log(`${name.padEnd(36)} n=${list.length} Wand-ms ${list.map((s) => s.wall).join(" ")} | Median ${median} | min ${wall[0]} | max ${wall.at(-1)} | CPU-ms ${list.map((s) => s.cpu).join("/")} | Loop-Max-ms ${list.map((s) => s.loopMax).join("/")}`);
  }
  samples.clear();
}

// ---------- A: Journal (Token-Bilanz, ältere Nachrichten) ----------
const OldEventStore = await fn<new (dataDir: string) => OldStore>(src(altRoot, "features/sessions/infrastructure/eventstore.ts"), "EventStore");
const NewEventStore = await fn<new (dataDir: string) => NewStore>(src(neuRoot, "features/sessions/infrastructure/eventstore.ts"), "EventStore");
const oldTally = await fn<() => Tally>(src(altRoot, "features/sessions/domain/token-totals.ts"), "createTokenTally");
const newTally = await fn<() => Tally>(src(neuRoot, "features/sessions/domain/token-totals.ts"), "createTokenTally");

const lines = readFileSync(`${dir}/neu-daten/sessions/${sessionId}/events.jsonl`, "utf8").trimEnd().split("\n");
const maxSeq = Number((JSON.parse(lines.at(-1) ?? "{}") as Ev).seq);
const afterOld = Math.round(maxSeq * 0.8);
console.log(`Journal ${sessionId}: ${lines.length} Zeilen, höchste seq ${maxSeq}, ältere Seite ab seq ${afterOld}`);

let same = true;
let shown = false;
for (let round = 1; round <= 5; round++) {
  const oldStore = new OldEventStore(`${dir}/alt-daten`);
  const newStore = new NewEventStore(`${dir}/neu-daten`);
  let oldResult = "";
  await timed("A1 Bilanz alt (Seiten à 1000)", async () => {
    const tally = oldTally();
    let after = 0;
    for (;;) {
      const page = await oldStore.tail(sessionId, after, 1000);
      if (page.length === 0) break;
      tally.add(page);
      after = page[page.length - 1]!.seq;
      if (page.length < 1000) break;
    }
    oldResult = JSON.stringify({ ...tally.result(), lastSeq: after });
  });
  // Wie in SessionQueries: die Bilanz bleibt zwischen den Abrufen stehen, gezählt wird nur der Zuwachs.
  const tally = newTally();
  let after = 0;
  const countNew = async (): Promise<string> => {
    for await (const batch of newStore.scan(sessionId, after)) {
      tally.add(batch);
      after = Math.max(after, batch[batch.length - 1]!.seq);
    }
    return JSON.stringify({ ...tally.result(), lastSeq: after });
  };
  let first = "";
  await timed("A2 Bilanz neu, erster Abruf", async () => (first = await countNew()));
  let follow = "";
  await timed("A3 Bilanz neu, Folgeabruf", async () => (follow = await countNew()));
  same &&= oldResult === first && first === follow;
  if (!shown) {
    shown = true;
    const parsed = JSON.parse(oldResult) as Record<string, unknown>;
    console.log(`   gleiches Ergebnis: ${same} (generated=${String(parsed.generated)}, usageEvents=${String(parsed.usageEvents)}, lastSeq=${String(parsed.lastSeq)})`);
  }
}
for (let round = 1; round <= 3; round++) {
  const oldStore = new OldEventStore(`${dir}/alt-daten`);
  const newStore = new NewEventStore(`${dir}/neu-daten`);
  await timed("A4 ältere Seite alt, erster Abruf", async () => oldStore.tail(sessionId, afterOld, 60));
  await timed("A5 ältere Seite neu, erster Abruf", async () => newStore.tail(sessionId, afterOld, 60));
  for (let i = 1; i <= 2; i++) {
    await timed("A6 ältere Seite alt, Folgeabruf", async () => oldStore.tail(sessionId, afterOld, 60));
    await timed("A7 ältere Seite neu, Folgeabruf", async () => newStore.tail(sessionId, afterOld, 60));
  }
}
report();
console.log(`Bilanz in allen 5 Runden gleich: ${same}`);

// ---------- B: Git (Diff eines Worktrees, Dateibaum) ----------
const oldDiff = await fn<(path: string, base?: string) => Promise<DiffResult>>(src(altRoot, "features/sessions/infrastructure/session-diff.ts"), "getSessionDiff");
const newDiff = await fn<(path: string, base?: string) => Promise<DiffResult>>(src(neuRoot, "features/sessions/infrastructure/session-diff.ts"), "getSessionDiff");
const oldTree = await fn<(root: string, path: string, identity: object) => Promise<TreeResult | null>>(src(altRoot, "features/code/infrastructure/explorer-tree.ts"), "listTree");
const newTree = await fn<(root: string, path: string, identity: object) => Promise<TreeResult | null>>(src(neuRoot, "features/code/infrastructure/explorer-tree.ts"), "listTree");

await timed("B1 Diff alt, Aufruf 1", async () => oldDiff(worktree, baseSha));
await timed("B2 Diff neu, Aufruf 1", async () => newDiff(worktree, baseSha));
for (let i = 2; i <= 4; i++) {
  await timed("B3 Diff alt, Folgeabruf", async () => oldDiff(worktree, baseSha));
  await timed("B4 Diff neu, Folgeabruf", async () => newDiff(worktree, baseSha));
}
await timed("B5 Dateibaum alt", async () => oldTree(repoRoot, "epics", {}));
await timed("B6 Dateibaum neu", async () => newTree(repoRoot, "epics", {}));
for (let i = 2; i <= 4; i++) {
  await timed("B7 Dateibaum alt", async () => oldTree(repoRoot, "epics", {}));
  await timed("B8 Dateibaum neu", async () => newTree(repoRoot, "epics", {}));
}
report();
console.log(`Diff-Fenster: ${(await oldDiff(worktree, baseSha)).commits?.length ?? 0} Commits · Load am Ende: ${readFileSync("/proc/loadavg", "utf8").split(" ").slice(0, 3).join(" ")}`);
```
