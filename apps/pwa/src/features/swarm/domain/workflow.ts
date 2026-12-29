import type { SwarmPlan } from "@ancientvoid/contracts";

export const phases = ["plan", "work", "review", "delivery"] as const;
type Phase = typeof phases[number];
export type Target = { adapter: string; model: string };
export type Step = { phase: Phase; skill: string; text: string; target?: Target };
export interface Workflow {
  base: Target;
  name?: string;
  phases: Partial<Record<Phase, Target>>;
  skills: Partial<Record<string, Target>>;
  steps: Step[];
}

export function assignment(flow: Workflow, step: Step) {
  const skill = step.skill.trim();
  if (step.target) return { target: step.target, source: "task" } as const;
  if (skill && Object.hasOwn(flow.skills, skill) && flow.skills[skill]) return { target: flow.skills[skill], source: "skill" } as const;
  const phase = flow.phases[step.phase];
  return phase ? { target: phase, source: "phase" } as const : { target: flow.base, source: "workflow" } as const;
}

export function compileWorkflow(flow: Workflow): SwarmPlan {
  const tasks: SwarmPlan["tasks"] = [];
  let previous: string[] = [];
  for (const phase of phases) {
    const current: string[] = [];
    for (const step of flow.steps.filter(s => s.phase === phase)) {
      const { adapter, model } = assignment(flow, step).target;
      const id = "T" + (tasks.length + 1);
      const skill = step.skill.trim();
      const text = step.text.trim();
      const title = text.slice(0, 200);
      const prompt = flow.name ? `Workflow: ${flow.name}\n\n${text}` : text;
      tasks.push({ id, phase, ...(skill && { skill }), title, prompt, adapter, model: model.trim() || null, dependsOn: previous });
      current.push(id);
    }
    if (current.length) previous = current;
  }
  return { tasks };
}
