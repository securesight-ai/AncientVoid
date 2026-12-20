import type { FastifyInstance } from "fastify";
import { SkillSuggestionDismiss, skillSuggestionDismissPath, skillSuggestionsPath } from "@ancientvoid/contracts";
import { z } from "zod";
import type { SkillsApi } from "../application/api.ts";

export interface SkillSuggestionRouteDeps {
  skills: Pick<SkillsApi, "suggestionsFor" | "dismissSuggestion">;
  projectRoots: readonly string[];
  isProjectPathAllowed(project: string, roots: readonly string[]): Promise<boolean>;
}

/** EPIC-P114 T114.8: Vorschläge je Projekt lesen, einen ablehnen (Policy: settings.manage — Menschenfläche). */
export function registerSkillSuggestionRoutes(app: FastifyInstance, deps: SkillSuggestionRouteDeps): void {
  // Dieselbe Absperrung wie /api/skills: kein Client liest Pfade außerhalb der konfigurierten Wurzeln.
  const outside = async (project: string) => !(await deps.isProjectPathAllowed(project, deps.projectRoots));

  app.get(skillSuggestionsPath, async (req, reply) => {
    const q = z.object({ project: z.string().min(1) }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "project query param required" });
    if (await outside(q.data.project)) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    return deps.skills.suggestionsFor(q.data.project);
  });

  app.post(skillSuggestionDismissPath, async (req, reply) => {
    const parsed = SkillSuggestionDismiss.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid skill suggestion dismissal", issues: parsed.error.issues.map((issue) => issue.message) });
    if (await outside(parsed.data.project)) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    if (!(await deps.skills.dismissSuggestion(parsed.data.project, parsed.data.id))) return reply.code(501).send({ error: "settings not configured" });
    return { dismissed: true };
  });
}
