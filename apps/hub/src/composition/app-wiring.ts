/**
 * Composition: abgeleitete Werte der App-Fabrik — geteilte Instanzen, die mehrere Routen brauchen (aus app.ts gelöst, EPIC-P106 T106.67).
 */
import type { LiveDeps } from "./app-deps.ts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { wireCommands } from "./commands.ts";
import { wireHarness } from "./harness.ts";
import { wireSkills } from "./skills.ts";
import { callerLabelOf } from "../shared/session/auth.ts";
import { createWebAuthnRoutes } from "../features/identity/presentation/webauthn.ts";
import { responseFingerprint } from "../features/identity/infrastructure/fingerprint.ts";
import { sessionContextFrom } from "../shared/session/index.ts";
import { wireAttachCmd } from "./attach-cmd.ts";
import { wireObservability } from "./observability.ts";
import { bindSessionsFeature } from "./sessions.ts";
import { projectTarget as resolveProjectTarget, wireWorkspace } from "./workspace.ts";
import { wireKnowledge } from "./knowledge.ts";
import { wireFleet } from "./fleet.ts";
import { wireVoiceCapture } from "./voice-capture.ts";
import { wireWorkStates } from "./work-states.ts";
import { wirePullRequests } from "./pull-requests.ts";
import { forgeGit } from "./forge.ts";

export async function deriveWiring(app: FastifyInstance, deps: LiveDeps) {
  const { projectRoots, projectIgnore } = deps;
  const { mainSync: mainSyncDep, ...depsWithoutMainSync } = deps;
  const workspace = wireWorkspace({ mainSync: mainSyncDep ?? null });
  if (projectRoots.length > 0) {
    // BUG-0009: misconfigured root must warn once, not silently empty the list.
    const { warnings } = await workspace.api.discoverProjects(projectRoots, projectIgnore);
    for (const w of warnings) app.log.warn(w);
  }
  const fleet = wireFleet({ db: deps.db, tokens: deps.tokens, api: deps.fleet });
  const { hostId } = deps;
  // EPIC-P106 T106.19: knowledge aus wireKnowledge (Tests injizieren weiter direkt).
  const knowledge =
    deps.knowledge ??
    (deps.settings && deps.approvals && deps.operations
      ? wireKnowledge({ settings: deps.settings, approvals: deps.approvals, operations: deps.operations }).api
      : undefined);
  const routeDeps = { ...depsWithoutMainSync, ...(knowledge ? { knowledge } : {}), probeRunner: wireHarness(deps.probeRunner ? { probeRunner: deps.probeRunner } : undefined).probeRunner, projectRoots, trust: deps.trust ?? deps.diagnostics.trust, fleet: fleet.api, commands: wireCommands(deps.inferenzPforte), skills: wireSkills(projectRoots, { sessions: deps.session, settings: deps.settings ?? null }), collectHealth: (input: Parameters<ReturnType<typeof wireObservability>["collectHealth"]>[0]) => wireObservability().collectHealth(input) };
  const sessionsFeature = bindSessionsFeature(deps.session);
  const sessions = deps.session;
  // EPIC-P123 T123.2: Arbeitsstand aus Git; Tests geben einen Leser vor, dann misst nichts.
  const workStates = deps.workStates ?? wireWorkStates({ sessions, workspace });
  // EPIC-P123 T123.3: PR-Zustand am Zweig, aus der Arbeitskopie und dem Forge gelesen.
  const pullRequests =
    deps.pullRequests ??
    wirePullRequests({
      sessions,
      forge: deps.forge,
      git: forgeGit(),
      workStates,
      workspace,
      ...(deps.forgeGitlabHost ? { gitlabHost: deps.forgeGitlabHost } : {}),
      ...(deps.forgeTokens?.githubTokenFile ? { githubTokenFile: deps.forgeTokens.githubTokenFile } : {}),
    });
  const callerLabel = callerLabelOf(deps.sessionAuth);
  const sessionCtx = sessionContextFrom(sessions);
  const { startedAt, loops } = deps;
  // EPIC-P19: Loop- und Factory-Routen teilen die Instanz aus HubAppDeps.
  const webauthnRoutes = deps.webauthn ? createWebAuthnRoutes(deps.webauthn.store, deps.webauthn.config, responseFingerprint) : null;
  const withAttachCmd = wireAttachCmd({ sessionCtx, hostId, workerRunnerKind: deps.workerRunnerKind });
  const isProjectPathAllowed = workspace.api.isProjectPathAllowed;
  // P112 T112.10: Zielwahl (session=/project=) einmal gebunden für git-graph, vcs und entire.
  const projectTarget = (req: FastifyRequest, reply: FastifyReply) => resolveProjectTarget({ projectRoots, sessions }, req, reply, isProjectPathAllowed);
  // T3.8: gleichzeitige ensureIndexed()-Aufrufe je Projekt zusammenlegen — ein Erstindex kann Minuten dauern;
  // ohne das startete jede schnelle Folgesuche ihr eigenes `qmd embed`.
  const indexingInFlight = new Map<string, Promise<void>>();
  const { skills } = routeDeps;
  // EPIC-P119 T119.6 (ADR-0156): der Browser-Arbeitsplatz folgt den Befehlen der Code-Routen (Ports in ihrer Ausgabe).
  const browserDienst = deps.browser;
  const actionFollow =
    browserDienst && typeof browserDienst.followActions === "function"
      ? { followActions: (runs: { list(sessionId: string): readonly { status: string; output: string }[] }) => browserDienst.followActions(runs) }
      : {};
  // T112.14: Kanal bereitstellen (Routen folgen in P108); knip braucht die Tür am Boot-Pfad.
  const voiceCapture = wireVoiceCapture();
  return { workStates, pullRequests, routeDeps, workspace, fleet, hostId, projectRoots, projectIgnore, sessions, sessionsFeature, callerLabel, sessionCtx, startedAt, loops, webauthnRoutes, withAttachCmd, isProjectPathAllowed, projectTarget, indexingInFlight, knowledge, skills, voiceCapture, actionFollow };
}

export type AppWiring = Awaited<ReturnType<typeof deriveWiring>>;
