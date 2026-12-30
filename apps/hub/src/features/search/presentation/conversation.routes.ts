import type { FastifyInstance } from "fastify";
import { TranscriptQueryLimits } from "@ancientvoid/contracts";
import { z } from "zod";
import { isProjectPathAllowed } from "../application/project-policy.ts";
import type { SearchRouteDeps } from "./route-deps.ts";

const When = z.iso.datetime({ offset: true }).transform((at) => new Date(at).toISOString());
const Query = z.object({
  q: z.string().trim().max(TranscriptQueryLimits.maxChars).default(""),
  project: z.string().min(1).max(4096),
  from: When.optional(),
  to: When.optional(),
});

/** Gesprächssuche des Chats (ADR-0191). Beide Routen lesen nur. */
export function registerConversationRoutes(app: FastifyInstance, ctx: Pick<SearchRouteDeps, "deps" | "projectRoots" | "io">): void {
  const { deps, projectRoots, io } = ctx;
  const parse = async (raw: unknown): Promise<{ query: z.infer<typeof Query> } | { code: 400 | 422 | 501; error: string }> => {
    const parsed = Query.safeParse(raw);
    if (!parsed.success) return { code: 400, error: "project required, q up to 400 characters, from/to as ISO time" };
    if (!(await isProjectPathAllowed(parsed.data.project, projectRoots, io))) return { code: 422, error: "project path is outside the configured projectRoots" };
    if (!deps.search?.conversations) return { code: 501, error: "conversation search is not wired on this hub" };
    return { query: parsed.data };
  };

  app.get("/api/search/conversations", async (req, reply) => {
    const parsed = await parse(req.query);
    if ("error" in parsed) return reply.code(parsed.code).send({ error: parsed.error });
    const { q, project, from, to } = parsed.query;
    return deps.search!.conversations!.search(project, { q, from: from ?? null, to: to ?? null });
  });

  app.get("/api/search/conversations/meaning", async (req, reply) => {
    const parsed = await parse(req.query);
    if ("error" in parsed) return reply.code(parsed.code).send({ error: parsed.error });
    // Wer weitertippt, bricht die Anfrage ab. Dann soll auch das Modell aufhören.
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    return deps.search!.conversations!.byMeaning(parsed.query.project, parsed.query.q, gone.signal);
  });
}
