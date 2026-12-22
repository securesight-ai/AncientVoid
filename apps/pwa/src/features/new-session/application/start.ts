import type { LoopSpec } from "@ancientvoid/contracts";
import type { CreateSessionBody, NewSessionClient, NewSessionProject, NewSessionSelectedSkill } from "./ports.ts";

/** BUG-0096: Die Merkung ist die stärkste Quelle für den Start-Adapter —
 * die Adapterliste kann beim Mount noch leer sein (async Abruf), und der
 * alte Fallback („dummy“/erster Eintrag) blieb dann für immer stehen, weil
 * der Nachlade-Effekt einen gültig erscheinenden Wert nie korrigierte. */
export function initialAdapter(last: { adapter?: string } | undefined, adapters: readonly { id: string }[]): string {
  return last?.adapter ?? adapters[0]?.id ?? "dummy";
}

/** BUG-0311: Anlegen und Nachladen laufen über denselben (host-gebundenen)
 * API-Stub — ein neues Projekt landet auf dem gewählten Host, nicht
 * versehentlich auf dem heimischen, und Liste wie Pfad kommen von dort. */
export async function createProjectOnHost(
  api: Pick<NewSessionClient, "createProject" | "projects">,
  name: string,
): Promise<{ projects: NewSessionProject[]; project: string } | null> {
  const res = await api.createProject(name);
  if (!res.created && !res.project) return null;
  const list = await api.projects();
  return { projects: list.projects, project: res.project.path };
}

/**
 * Modell, Skill und Modus, die der Harness neben dem Projekt braucht. Ein Loop bekommt nichts davon:
 * Er bestimmt Adapter, Modell und Modus selbst — der Zustand des verdeckten Adapters (sein vorbefülltes
 * Default-Modell) lehnt der Hub sonst ab (BUG-0327).
 */
export function harnessExtras(
  loop: LoopSpec | null,
  pick: { modelChoice: boolean; model: string; skill: NewSessionSelectedSkill | null; mode: string; effort: string },
): Pick<CreateSessionBody, "model" | "args"> {
  if (loop) return {};
  return {
    ...(pick.modelChoice && pick.model.trim() ? { model: pick.model.trim() } : {}),
    ...(pick.skill || pick.mode || pick.effort
      ? { args: { ...(pick.skill ? { [pick.skill.kind]: pick.skill.name } : {}), ...(pick.mode ? { permissionMode: pick.mode } : {}), ...(pick.effort ? { effort: pick.effort } : {}) } }
      : {}),
  };
}
