import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { basename, resolve } from "node:path";
import { z } from "zod";
import {
  MockupError, decideMockup, isProjectPathAllowed, listMockupWorktrees, listMockups, mockupCsp, readMockup, renderMockupHtml, resolveMockupFile, searchComponents
} from "@ancientvoid/core";
import type { RouteContext } from "../../../route-context.ts";

/**
 * EPIC-P99 (ADR-0144): Mockup-Werkstatt. Lesen ist `read`; die Entscheidung ist die einzige
 * Schreibstelle und per Policy (`settings.manage`) Menschen vorbehalten. Zielwahl wie
 * `/api/release-notes` (`session=`/`project=`), Pfade nur innerhalb der `projectRoots`.
 */
export function registerMockupsRoutes(app: FastifyInstance, ctx: RouteContext): void {
  const { deps, projectRoots } = ctx;

  async function target(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const q = req.query as { session?: string; project?: string };
    if (q.session) {
      const root = deps.session.get(q.session) ? deps.session.workdirOf(q.session) : undefined;
      if (!root) {
        await reply.code(404).send({ error: "unknown session" });
        return null;
      }
      return root;
    }
    if (q.project) {
      if (!(await isProjectPathAllowed(q.project, projectRoots))) {
        await reply.code(422).send({ error: "project path is outside the configured projectRoots" });
        return null;
      }
      return resolve(q.project);
    }
    await reply.code(400).send({ error: "session or project query param required" });
    return null;
  }

  async function fail(reply: FastifyReply, err: unknown): Promise<void> {
    if (err instanceof MockupError) {
      await reply.code(err.code === "not_found" ? 404 : err.code === "conflict" ? 409 : 422).send({ error: err.message });
      return;
    }
    throw err;
  }

  app.get("/api/mockups", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    return { sets: await listMockups(root) };
  });

  /** Stände eines Projekts mit Entwürfen (Haupt-Checkout + Git-Worktrees) — Entwürfe vor dem Merge ansehen. */
  app.get("/api/mockups/worktrees", async (req, reply) => {
    const { project } = req.query as { project?: string };
    if (!project) return reply.code(400).send({ error: "project query param required" });
    if (!(await isProjectPathAllowed(project, projectRoots))) {
      return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    }
    const worktrees = [];
    for (const w of await listMockupWorktrees(project)) {
      if (!w.main && !(await isProjectPathAllowed(w.path, projectRoots))) continue;
      const session = w.main ? undefined : deps.session.get(basename(w.path));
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
    return searchComponents(root, { text: parsed.data.text, ...(parsed.data.framework ? { framework: parsed.data.framework } : {}) }, { ...(parsed.data.framework ? { framework: parsed.data.framework } : {}), chosen: (parsed.data.chosen ?? "").split(",").filter(Boolean).slice(0, 200) });
  });

  app.get<{ Params: { id: string } }>("/api/mockups/:id", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    try {
      const d = await readMockup(root, req.params.id);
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
      const single = await resolveMockupFile(root, req.params.id).then(() => true, () => false);
      const detail = single ? null : await readMockup(root, req.params.id);
      const interactive = detail?.plan?.interactive === true;
      const r = await renderMockupHtml(root, single ? req.params.id : `${req.params.id}/${rel}`, interactive);
      void reply
        .header("content-type", "text/html; charset=utf-8")
        .header("content-security-policy", mockupCsp(interactive))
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
      const plan = await decideMockup(root, req.params.id, { variants: input.data.variants, ...(input.data.reason ? { reason: input.data.reason } : {}) });
      return { decision: plan.decision };
    } catch (err) {
      await fail(reply, err);
    }
  });
}
