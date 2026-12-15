import type { AdapterContext } from "@ancientvoid/contracts";
import { normalizeClaudeLine } from "./normalize.ts";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** How much of the transcript becomes the hub's history — the tail, not
 * the whole file: the phone needs "where do I stand", not every tool
 * output of three weeks ago. */
const TRANSCRIPT_IMPORT_LIMIT = 200;

/**
 * The continued conversation's transcript, mapped into the hub's tail
 * (Nutzerwunsch 2026-09-28: never ask the agent for its history first).
 * A missing/unreadable transcript never blocks the continuation — it
 * shows a visible note instead.
 */
export async function importTranscript(ctx: AdapterContext, project: string, resumeSessionId: string, claudeDir?: string): Promise<void> {
  const dir = claudeDir ?? join(homedir(), ".claude");
  // Claude Code munges the cwd the same way the discovery learned the
  // hard way (BUG-0035): every non-alphanumeric character becomes `-`.
  // The transcript lives where the run happened — the project, not the
  // hub's worktree copy; the workdir is the fallback.
  const candidates = [project, ctx.workdir].map((p) => join(dir, "projects", p.replace(/[^a-zA-Z0-9]/g, "-"), `${resumeSessionId}.jsonl`));
  const file = candidates.find((p) => existsSync(p));
  if (!file) {
    ctx.emit({ type: "system", summary: `claude: kein Transkript zu ${resumeSessionId.slice(0, 8)} gefunden — Verlauf bleibt beim Anbieter`, payload: { kind: "claude.transcript_missing", tried: candidates } });
    return;
  }
  try {
    const lines = (await readFile(file, "utf8")).split("\n").filter((l) => l.trim().length > 0);
    const events = lines.flatMap((line) => {
      try {
        return normalizeClaudeLine(JSON.parse(line) as Record<string, unknown>);
      } catch {
        return [];
      }
    });
    // ADR-0040: attachment notes carry no conversation — they must not use up the window.
    const shown = events.filter((e) => e.payload?.subtype !== "attachment");
    const cut = shown.length > TRANSCRIPT_IMPORT_LIMIT ? shown.slice(-TRANSCRIPT_IMPORT_LIMIT) : shown;
    ctx.emit({
      type: "system",
      summary: `claude: Verlauf aus Transkript übernommen (${cut.length} von ${shown.length} Events, ${resumeSessionId.slice(0, 8)})`,
      payload: { kind: "claude.transcript_imported", session: resumeSessionId, imported: cut.length, total: shown.length },
    });
    for (const e of cut) ctx.emit(e);
  } catch (err) {
    ctx.emit({ type: "system", summary: "claude: Transkript nicht lesbar — Verlauf bleibt beim Anbieter", payload: { kind: "claude.transcript_unreadable", error: err instanceof Error ? err.message : String(err) } });
  }
}
