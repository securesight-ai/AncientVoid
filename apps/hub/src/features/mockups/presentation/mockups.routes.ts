import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { basename, resolve } from "node:path";
import { z } from "zod";
import type { MockupsApi } from "../application/api.ts";

/**
 * EPIC-P99 (ADR-0144): Mockup-Werkstatt. Lesen ist `read`; die Entscheidung ist die einzige
 * Schreibstelle und per Policy (`settings.manage`) Menschen vorbehalten. Zielwahl wie
 * `/api/release-notes` (`session=`/`project=`), Pfade nur innerhalb der `projectRoots`.
 */
/** T106.67: schmales Deps statt RouteContext (P112 N5). */
export interface MockupsRouteDeps {
  sessions: {
    get(id: string): { id: string; title?: string | null } | undefined;
    workdirOf(id: string): string | undefined;
  };
  projectRoots: readonly string[];
}

export function registerMockupsRoutes(app: FastifyInstance, ctx: MockupsRouteDeps, mockups: MockupsApi): void {
  const { sessions, projectRoots } = ctx;

  async function target(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const q = req.query as { session?: string; project?: string };
    if (q.session) {
      const root = sessions.get(q.session) ? sessions.workdirOf(q.session) : undefined;
      if (!root) {
        await reply.code(404).send({ error: "unknown session" });
        return null;
      }
      return root;
    }
    if (q.project) {
      if (!(await mockups.isProjectPathAllowed(q.project, projectRoots))) {
        await reply.code(422).send({ error: "project path is outside the configured projectRoots" });
        return null;
      }
      return resolve(q.project);
    }
    await reply.code(400).send({ error: "session or project query param required" });
    return null;
  }

  async function fail(reply: FastifyReply, err: unknown): Promise<void> {
    const known = mockups.errorOf(err);
    if (known) {
      await reply.code(known.code === "not_found" ? 404 : known.code === "conflict" ? 409 : 422).send({ error: known.message });
      return;
    }
    throw err;
  }

  app.get("/api/mockups", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    return { sets: await mockups.list(root) };
  });

  /** Stände eines Projekts mit Entwürfen (Haupt-Checkout + Git-Worktrees) — Entwürfe vor dem Merge ansehen. */
  app.get("/api/mockups/worktrees", async (req, reply) => {
    const { project } = req.query as { project?: string };
    if (!project) return reply.code(400).send({ error: "project query param required" });
    if (!(await mockups.isProjectPathAllowed(project, projectRoots))) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    const worktrees = [];
    for (const w of await mockups.worktrees(project)) {
      if (!w.main && !(await mockups.isProjectPathAllowed(w.path, projectRoots))) continue;
      const session = w.main ? undefined : sessions.get(basename(w.path));
      worktrees.push({ ...w, session: session ? { id: session.id, title: session.title ?? null } : null });
    }
    return { worktrees };
  });

  /** ADR-0145: Komponenten suchen (lesend). Ausfälle einzelner Quellen stehen in `sources[]`, nie als Fehlerseite. */
  app.get("/api/mockups/components", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    const { text, framework, chosen } = req.query as { text?: string; framework?: string; chosen?: string };
    const parsed = z.object({ text: z.string().max(200).default(""), framework: z.string().max(40).optional(), chosen: z.string().max(5000).optional() }).safeParse({ text, framework, chosen });
    if (!parsed.success) return reply.code(422).send({ error: "invalid query" });
    return mockups.searchComponents(root, { text: parsed.data.text, ...(parsed.data.framework ? { framework: parsed.data.framework } : {}) }, { ...(parsed.data.framework ? { framework: parsed.data.framework } : {}), chosen: (parsed.data.chosen ?? "").split(",").filter(Boolean).slice(0, 200) });
  });

  app.get<{ Params: { id: string } }>("/api/mockups/:id", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    try {
      const d = await mockups.read(root, req.params.id);
      return { summary: d.summary, plan: d.plan, report: d.report };
    } catch (err) {
      await fail(reply, err);
    }
  });

  /** Ein Screen als selbstenthaltende HTML-Datei (Kit/Bilder eingebettet, CSP ohne Netz). */
  app.get<{ Params: { id: string }; Querystring: { path?: string } }>("/api/mockups/:id/render", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    const rel = req.query.path ?? "";
    try {
      // Einzeldatei (Bestand ohne Plan): die Kennung ist selbst eine Datei unter docs/mockups/.
      const single = await mockups.resolveFile(root, req.params.id).then(() => true, () => false);
      const detail = single ? null : await mockups.read(root, req.params.id);
      const interactive = detail?.plan?.interactive === true;
      const r = await mockups.render(root, single ? req.params.id : `${req.params.id}/${rel}`, interactive);
      void reply
        .header("content-type", "text/html; charset=utf-8")
        .header("content-security-policy", mockups.csp(interactive))
        .header("x-content-type-options", "nosniff")
        .header("cache-control", "no-store")
        .header("x-mockup-unresolved", String(r.unresolved.length));
      if (r.unresolved.length > 0) void reply.header("x-mockup-unresolved-list", encodeURIComponent(r.unresolved.slice(0, 10).join("|")).slice(0, 1500));
      return reply.send(r.html);
    } catch (err) {
      await fail(reply, err);
    }
  });

  const Decision = z.object({ variants: z.record(z.string().min(1).max(40), z.string().min(1).max(20)).refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 60, "mindestens eine Wahl"), reason: z.string().max(1000).optional() });
  app.post<{ Params: { id: string } }>("/api/mockups/:id/decision", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    const input = Decision.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: "Eingabe ungültig", issues: input.error.issues.slice(0, 5).map((i) => i.message) });
    try {
      const plan = await mockups.decide(root, req.params.id, { variants: input.data.variants, ...(input.data.reason ? { reason: input.data.reason } : {}) });
      return { decision: plan.decision };
    } catch (err) {
      await fail(reply, err);
    }
  });
}
