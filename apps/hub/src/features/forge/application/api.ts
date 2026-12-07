/**
 * EPIC-P106 T106.49 (D2): öffentliche Fläche der Forge-Fläche. Die presentation-Schicht erreicht
 * die GitLab-Verfahren (Reader, Journal, Feedback-Rahmen) und den Dienst nur über diese Tür;
 * `infrastructure/` (der glab-Prozess) ist innen und wird in der Fabrik an den Hafen gereicht.
 */
export { GitLabApiError, type GlabRunner } from "./gitlab-client.ts";
export {
  encodeProjectId,
  fetchIssues,
  fetchJobs,
  fetchMr,
  fetchPipelines,
  fetchThreads,
  fetchTrace,
  findMrsBySourceBranch,
  resolveProject,
} from "./gitlab-reader.ts";
export { ForgeService } from "./forge-service.ts";
export { composeForgeFeedbackPrompt, shaDrifted } from "./feedback.ts";
