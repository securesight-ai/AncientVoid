/** Geräte-Speicher für Skill-/Workflow-Auswahl (T101.26). */

export interface SelectedSkill {
  kind: "skill" | "agent";
  name: string;
}

function storageKey(project: string): string {
  return `ancientvoid.skill.${project}`;
}

function loadSelectedSkill(project: string): SelectedSkill | null {
  try {
    const raw = localStorage.getItem(storageKey(project));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SelectedSkill;
    if (parsed.kind === "skill" || parsed.kind === "agent") return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveSelectedSkill(project: string, selection: SelectedSkill | null): void {
  if (selection) localStorage.setItem(storageKey(project), JSON.stringify(selection));
  else localStorage.removeItem(storageKey(project));
}

/** BUG-0078: gemerkte Auswahl nur wenn der Adapter die Art unterstützt. */
export function rememberedSkill(
  project: string,
  features: { skills?: boolean; agents?: boolean } | undefined,
): SelectedSkill | null {
  const selection = loadSelectedSkill(project);
  if (!selection) return null;
  return selection.kind === "skill" ? (features?.skills ? selection : null) : features?.agents ? selection : null;
}

function workflowKey(project: string): string {
  return `ancientvoid.workflow.${project}`;
}

export function loadSelectedWorkflow(project: string): string | null {
  return localStorage.getItem(workflowKey(project));
}

export function saveSelectedWorkflow(project: string, name: string | null): void {
  if (name) localStorage.setItem(workflowKey(project), name);
  else localStorage.removeItem(workflowKey(project));
}
