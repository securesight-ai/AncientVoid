/**
 * EPIC-P106 T106.25: Empfehlung, welcher Skill/Agent/Workflow zu einem Prompt passt
 * (domain-Schicht: reine Text- und Ranglogik, nur Verträge aus @ancientvoid/contracts).
 * Aus `packages/core/src/modules/skills/skills.ts`; die Verfahren sind unverändert.
 */
import type { PromptRecommendation, SkillOrAgent } from "@ancientvoid/contracts";

const STOP = new Set(
  "und oder der die das ein eine fuer mit auf ist sind nicht wenn dann nach vor dem des zum zur von als auch nur dass sich wir ich du es im zu am an so wie bei aus ueber unter den einen einem einer bitte noch schon kann soll sollte wird werden dieser diese dieses aber the and for with this that from into your you are was were has have been not but eintrag projekt ziel scope constraints erfolgskriterium aufgabe".split(
    " ",
  ),
);

function fold(value: string): string {
  return value.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss");
}

function tokens(value: string): string[] {
  return fold(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOP.has(token));
}

function slugify(value: string): string {
  const slug = fold(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "vorschlag";
}

function layerRank(item: SkillOrAgent): number {
  return item.layer === "base" ? 1 : 0;
}

function kindRank(kind: SkillOrAgent["kind"]): number {
  if (kind === "skill") return 0;
  if (kind === "agent") return 1;
  return 2;
}

/** Only an explicit request creates something new — a one-off prompt is not
 * a skill (user feedback 2026-09-23: drafts were just the prompt again). */
function asksForArtifact(text: string): boolean {
  const folded = fold(text);
  return (
    /\b(skill|agent|workflow|arbeitsablauf)\b/.test(folded) &&
    /\b(lege|leg|anlegen|erstelle|erstell|erstellen|baue|bau|bauen|schreibe|schreib|beschreibe|definiere|neuen?|create|add|make)\b/.test(folded)
  );
}

function proposeKind(text: string): SkillOrAgent["kind"] {
  const folded = fold(text);
  if (/\bworkflow\b|\barbeitsablauf\b|\bablauf\b/.test(folded)) return "workflow";
  if (/\bagent\b/.test(folded) && !/\bskill\b/.test(folded)) return "agent";
  return "skill";
}

function oneLine(value: string, max: number): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

/** Words that ask for the artifact, not what it is about. */
const REQUEST_WORDS = new Set(
  "lege leg anlegen erstelle erstell erstellen baue bau bauen schreibe schreib beschreibe definiere neuen neue skill agent workflow arbeitsablauf create add make".split(" "),
);

function nameTokens(source: string): string[] {
  return tokens(source).filter((token) => !REQUEST_WORDS.has(token)).slice(0, 4);
}

function uniqueName(source: string, items: readonly SkillOrAgent[]): string {
  let name = slugify(nameTokens(source).join(" "));
  const taken = new Set(items.map((item) => item.name));
  if (taken.has(name)) {
    let n = 2;
    while (taken.has(`${name}-${n}`)) n += 1;
    name = `${name}-${n}`;
  }
  return name;
}

function promptDelta(text: string): string {
  const ziel = text.match(/Ziel:?\s*([\s\S]*?)(?:\n\s*\n|\nScope\b|$)/i);
  return oneLine((ziel?.[1] ?? text.split("\n")[0] ?? text).trim(), 400);
}

function extendBase(base: SkillOrAgent, text: string, items: readonly SkillOrAgent[]): PromptRecommendation {
  const delta = promptDelta(text);
  const name = uniqueName(delta, items);
  const description = oneLine(delta, 180);
  const quoted = description.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return {
    mode: "create",
    kind: "skill",
    name,
    description,
    reason: `Erweitert den Base-Skill ${base.name}. Nur die Abweichung wird im Projekt angelegt.`,
    draft: `---\nname: ${name}\ndescription: "${quoted}"\nextends: ${base.name}\n---\n\n# Skill: ${name}\n\nErweitert \`${base.name}\`. Die gemeinsame Form bleibt im Base-Skill. Hier steht nur die Abweichung.\n\n## Abweichung\n\n${delta}\n`,
  };
}

function draftFor(kind: SkillOrAgent["kind"], name: string, description: string, text: string): string {
  const title = kind === "skill" ? "Skill" : kind === "agent" ? "Agent" : "Workflow";
  const quoted = description.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `---\nname: ${name}\ndescription: "${quoted}"\n---\n\n# ${title}: ${name}\n\nVorschlag aus einem verbesserten Prompt. Vor dem ersten Lauf anpassen.\n\n${text.trim()}\n`;
}

/**
 * Picks an existing skill, agent, or workflow whose name or description
 * shares words with the prompt. Otherwise proposes a new file. No model
 * call — the enhance step already spent the quota.
 */
/**
 * A recommendation only when it makes sense: an existing skill, agent or
 * workflow with clear evidence (its name in the prompt, or at least two
 * distinct words from name and description), or a new one when the prompt
 * explicitly asks for it. Otherwise null — no draft built from the prompt.
 */
export function recommendForPrompt(text: string, items: readonly SkillOrAgent[]): PromptRecommendation | null {
  const folded = fold(text);
  const textTokens = tokens(text);
  const rows = items.map((item) => {
    const name = fold(item.name);
    const nameParts = tokens(item.name.replaceAll("-", " "));
    const described = new Set(tokens(`${item.name} ${item.description}`));
    const hits: string[] = [];
    let score = 0;
    const named = name.length >= 3 && new RegExp(`(^|[^a-z0-9])${name.replace(/[^a-z0-9]/g, "[^a-z0-9]?")}([^a-z0-9]|$)`).test(folded);
    if (named) {
      score += 5;
      hits.push(item.name);
    }
    let nameHit = false;
    for (const part of nameParts) {
      if (textTokens.includes(part)) {
        score += 3;
        hits.push(part);
        nameHit = true;
      }
    }
    for (const token of textTokens) {
      if (described.has(token) && !nameParts.includes(token)) {
        score += 1;
        hits.push(token);
      }
    }
    // Long enhanced prompts share stray words with any description. Without
    // the name: three distinct shared words, or two that cover at least
    // half of a short description.
    const descriptionWords = [...described].filter((token) => !nameParts.includes(token));
    const covered = descriptionWords.filter((token) => textTokens.includes(token)).length;
    const coverage = descriptionWords.length > 0 ? covered / descriptionWords.length : 0;
    return { item, score, hits: [...new Set(hits)], named, nameHit, coverage };
  });
  const byScore = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    b.score - a.score ||
    layerRank(a.item) - layerRank(b.item) ||
    kindRank(a.item.kind) - kindRank(b.item.kind) ||
    a.item.name.localeCompare(b.item.name);
  const ranked = rows
    .filter((row) => row.named || row.hits.length >= 3 || (row.hits.length >= 2 && row.coverage >= 0.5))
    .sort(byScore);
  const asks = asksForArtifact(text);

  const best = ranked[0];
  if (asks) {
    // EPIC-P68: a request to create something that already exists in the
    // project gets the existing entry to adapt — not a near-duplicate. The
    // bar is lower than for "use it": a shared name part or two shared words.
    const kind = proposeKind(text);
    const similar = rows
      .filter((row) => row.item.layer !== "base" && (row.named || row.nameHit || row.hits.length >= 2))
      .sort((a, b) => Number(b.item.kind === kind) - Number(a.item.kind === kind) || byScore(a, b))[0];
    if (similar) {
      const shown = similar.hits.slice(0, 3).join(", ");
      return {
        mode: "update",
        kind: similar.item.kind,
        name: similar.item.name,
        description: similar.item.description,
        reason: `Gibt es schon${shown ? ` (trifft ${shown})` : ""}. Anpassen statt neu anlegen.`,
        draft: null,
      };
    }
  }

  if (best && best.item.layer !== "base") {
    const shown = best.hits.slice(0, 3).join(", ");
    return {
      mode: "match",
      kind: best.item.kind,
      name: best.item.name,
      description: best.item.description,
      reason: shown ? `Trifft ${shown}.` : "Passt zum Prompt.",
      draft: null,
    };
  }

  if (best && !asks) {
    const shown = best.hits.slice(0, 3).join(", ");
    return {
      mode: "match",
      kind: best.item.kind,
      name: best.item.name,
      description: best.item.description,
      reason: `Basis-Skill, trifft ${shown}.`,
      draft: null,
      layer: "base",
    };
  }

  if (!asks) return null;
  const kind = proposeKind(text);
  const task = items.find((item) => item.layer === "base" && item.kind === "skill" && item.name === "task");
  if (task && kind === "skill") return extendBase(task, text, items);
  const ziel = text.match(/Ziel:\s*(.+)/i);
  const source = (ziel?.[1] ?? text).split("\n")[0] ?? text;
  const name = uniqueName(source, items);
  const description = oneLine(ziel?.[1] ?? text, 180);
  return {
    mode: "create",
    kind,
    name,
    description,
    reason: "Der Prompt bittet darum, das anzulegen.",
    draft: draftFor(kind, name, description, text),
  };
}
