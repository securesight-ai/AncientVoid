import type { SkillOrAgent } from "@ancientvoid/contracts";
import type { SkillVerdict } from "../domain/skill-verdict.ts";
import { catalogLines, parseVerdict } from "../domain/skill-verdict.ts";
import { localOneShot, type LocalRewriteModel, type RewriteTask } from "./enhance.ts";

/**
 * EPIC-P68 (ADR-0089 §4): the local model may decide the skill
 * recommendation — only the local one, never a paid adapter, and only from
 * the catalog. An invented name, a busy model or a garbled answer → null,
 * and the deterministic heuristic decides alone.
 * EPIC-P112 T112.140: der Modell-Lauf (Use Case über `LocalRewriteModel`);
 * Auswertung in domain/skill-verdict.ts.
 */
const JUDGE_INSTRUCTION = `You decide whether a coding-agent prompt should use, adapt or create a skill/agent/workflow of this project. Answer with ONE JSON object only: {"action": "none"|"use"|"update"|"create", "name": "<catalog name>", "reason": "<max 12 words, German>"}.
- use: an entry in the catalog clearly fits the task as it is.
- update: an entry covers the topic but needs adjusting for this task — prefer this over create.
- create: only when the prompt explicitly asks for a new skill/agent/workflow and nothing in the catalog covers the topic.
- none: a one-off task; no entry fits. This is the usual answer.
"name" must be copied exactly from the catalog (empty for none/create). Never invent names.`;

export async function judgeRecommendation(local: LocalRewriteModel, text: string, items: readonly SkillOrAgent[]): Promise<SkillVerdict | null> {
  if (items.length === 0) return null;
  const task: RewriteTask = {
    instruction: JUDGE_INSTRUCTION,
    context: `Catalog:\n${catalogLines(items)}`,
    user: text.slice(0, 6000),
  };
  try {
    return parseVerdict(await localOneShot({ ...local, timeoutMs: local.timeoutMs ?? 20_000 }, task), items);
  } catch {
    return null;
  }
}
