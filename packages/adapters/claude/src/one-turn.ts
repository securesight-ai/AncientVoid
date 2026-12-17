import { Buffer } from "node:buffer";
import type { SessionSpec, WorkerProcess } from "@ancientvoid/contracts";
import { ClaudeSessionArgs } from "./config.ts";
import type { SessionMeta } from "./config.ts";

/**
 * EPIC-P117 T117.5 / ADR-0155 §2 — der Einmalzug am Neustart-Pfad, gemessen an Claude Code 2.1.351
 * (2026-12-17): `--resume <id> --model B` läuft auf B — und die CLI merkt sich das Modell der letzten Zug.
 * Ein Fortsetzen ohne `--model` liefe weiter auf B. Deshalb gilt hier: der Einmalzug startet nur, wenn die
 * dauerhafte Wahl bekannt ist (der nächste normale Start übergibt sie ausdrücklich), und er wird nie still
 * ein normaler Zug.
 */

/** Der Prompt des Einmalzugs ist ein Argument des Prozesses (One-Shot-Print-Mode — unter dem tmux-Runner
 * sieht ein stdin-Kanal nie EOF, der Prozess würde sonst nicht mit dem Zug enden). Linux begrenzt ein
 * einzelnes Argument auf 128 KiB (MAX_ARG_STRLEN); andere Systeme haben andere Grenzen. */
const ONE_TURN_PROMPT_MAX_BYTES = 100_000;

/** Wie lange ein Prompt nach dem Zugende des Einmal-Prozesses auf dessen Exit wartet, bevor er abweist. */
const ONE_TURN_EXIT_WAIT_MS = 5_000;

/** Nach dem Exit eines Prozesses ohne Eingabekanal (Einmal-Prozess, übernommener One-Shot) hält der
 * Adapter den nächsten Spawn so lange zurück. Grund ist eine Heuristik des Hubs, keine CLI-Eigenschaft:
 * `trackTurn` (apps/hub/src/features/sessions/application/session-turn.ts) wertet den Exit eines
 * Zug-Prozesses `TURN_END_SETTLE_MS` (250 ms) lang nach und beendet dann eine noch `working` stehende
 * Session — ein in dieser Zeit gestarteter *persistenter* Streaming-Prozess zählt dort nicht als Zug und
 * würde vorzeitig beendet (gemessen am Hub-Test turn-choice-claude.integration.test.ts). Der Wert liegt
 * über der Hub-Konstante; ändert sie sich, muss er mitziehen. */
const EXIT_SETTLE_MS = 400;

/** Antwort von `steer(prompt)`, solange der Einmalzug läuft oder sein Prozess noch nicht beendet ist. */
export const EINMALZUG_LAEUFT = "Der Einmalzug nimmt keine Eingabe an und läuft noch — bis zu seinem Zugende warten; kein zweiter Prozess auf dieselbe native Session (ADR-0074).";

/** Nach dem Exit eines Prozesses ohne Eingabekanal: bis dahin spawnt der Adapter nichts. */
export function exitSettleAt(): number {
  return Date.now() + EXIT_SETTLE_MS;
}

/** Hält einen Spawn zurück, bis die Exit-Heuristik des Hubs für den letzten Prozess abgelaufen ist (einmalig). */
export async function settleSpawn(meta: SessionMeta | undefined): Promise<void> {
  const until = meta?.nextSpawnAt;
  if (meta === undefined || until === undefined) return;
  meta.nextSpawnAt = undefined;
  const wait = until - Date.now();
  if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
}

interface OneTurn {
  turnModel: string;
}

/** Der Einmalzug aus `SessionSpec.args` — null = kein Einmalzug. Wirft, wenn die internen Argumente
 * unvollständig oder ungültig sind: eine Modellwahl wird nie still fallengelassen. */
export function oneTurnRequest(raw: unknown): OneTurn | null {
  if (!raw || typeof raw !== "object" || !("turnModel" in raw || "oneTurn" in raw)) return null;
  const parsed = ClaudeSessionArgs.safeParse(raw);
  const data = parsed.success ? parsed.data : undefined;
  if (!data || data.oneTurn !== true || data.turnModel === undefined) {
    throw new Error("claude: Die Einmalwahl braucht „args.turnModel“ (Modell-ID ohne Steuerzeichen, höchstens 200 Zeichen) und „args.oneTurn: true“ zusammen — nichts wurde gestartet.");
  }
  return { turnModel: data.turnModel };
}

/** Alles, was der Einmalzug braucht, damit der nächste normale Zug wieder auf der dauerhaften Wahl läuft — wirft vor jedem Spawn. */
export function assertOneTurn(request: OneTurn, spec: Pick<SessionSpec, "model">, resumeSessionId: string | undefined, text: string): void {
  if (!spec.model?.trim()) {
    throw new Error("claude: Die Einmalwahl braucht ein dauerhaft gewähltes Modell — die CLI merkt sich das Modell der letzten Zug, ohne Wahl liefe der nächste normale Zug auf dem Einmal-Modell weiter. Bitte zuerst ein Modell dauerhaft wählen.");
  }
  if (!resumeSessionId) throw new Error("claude: Die Einmalwahl setzt eine fortzusetzende native Session voraus — ohne Session-ID läuft nichts, was genau ein Zug lang auf einem anderen Modell liefe.");
  if (!text.trim()) throw new Error("claude: Die Einmalwahl braucht einen Prompt.");
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > ONE_TURN_PROMPT_MAX_BYTES) {
    throw new Error(`claude: Der Prompt ist für die Einmalwahl zu groß (${bytes} Bytes, höchstens ${ONE_TURN_PROMPT_MAX_BYTES}) — der Einmal-Prozess nimmt ihn nur als Argument entgegen. Als normalen Prompt senden.`);
  }
}

/** Wartet höchstens `ONE_TURN_EXIT_WAIT_MS` auf den Exit — true, wenn der Prozess beendet ist. */
export async function goneWithin(proc: WorkerProcess): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ONE_TURN_EXIT_WAIT_MS);
    timer.unref();
  });
  try {
    return (await Promise.race([proc.exited().then(() => true), timeout])) === true;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
