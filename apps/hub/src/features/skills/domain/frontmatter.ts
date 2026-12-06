/**
 * EPIC-P106 T106.25: reines Frontmatter-Lesen (domain-Schicht, keine Dateisystem-Zugriffe).
 * Aus `packages/core/src/modules/skills/skills.ts` — die Textanalyse blieb unangetastet.
 */
/**
 * Minimal, line-based frontmatter reader — not a full YAML parser. Almost
 * every real file in this repo's own `.claude/skills/<name>/SKILL.md` and
 * `.claude/agents/*.md` uses single-line `key: value` frontmatter for
 * `name`/`description`; a real YAML dependency would be solving a problem
 * that doesn't exist yet. The one real exception found (bug-report/SKILL.md)
 * uses a folded block scalar (`description: >-`) with indented continuation
 * lines, so that one shape is handled explicitly below rather than adding a
 * full YAML parser for a single file.
 */
function unquote(value: string): string {
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
    return value.slice(1, -1);
  }
  return value;
}

export function parseFrontmatter(content: string): { name?: string; description?: string; extends?: string[] } | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const block = match[1]!;
  const lines = block.split(/\r?\n/);
  const result: { name?: string; description?: string; extends?: string[] } = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const nameMatch = line.match(/^name:\s*(.*)$/);
    if (nameMatch) result.name = unquote(nameMatch[1]!.trim());
    const extendsMatch = line.match(/^extends:\s*(.*)$/);
    if (extendsMatch) {
      const names = extendsMatch[1]!.split(",").map((part) => unquote(part.trim())).filter((part) => part.length > 0);
      if (names.length > 0) result.extends = names;
    }
    const descMatch = line.match(/^description:\s*(.*)$/);
    if (!descMatch) continue;
    const rest = descMatch[1]!.trim();
    const blockScalar = rest.match(/^([|>])([+-]?)$/);
    if (!blockScalar) {
      result.description = unquote(rest);
      continue;
    }
    // Folded (">") joins continuation lines with spaces; literal ("|")
    // keeps line breaks. Continuation lines are everything indented
    // beneath this key, until a non-indented (or blank-then-dedent) line.
    const folded = blockScalar[1] === ">";
    const continuationLines: string[] = [];
    let j = i + 1;
    while (j < lines.length && (lines[j] === "" || /^\s+\S/.test(lines[j]!))) {
      continuationLines.push(lines[j]!.trim());
      j++;
    }
    result.description = folded ? continuationLines.join(" ").trim() : continuationLines.join("\n").trim();
    i = j - 1;
  }
  return result;
}
