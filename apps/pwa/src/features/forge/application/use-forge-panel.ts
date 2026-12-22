import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { newInputId } from "../../../shared/session/device.ts";
import { useForgeFrame } from "./frame-context.ts";
import type {
  DraftMrPlan,
  ForgeIssueSummary,
  ForgeJobSummary,
  ForgeOperation,
  ForgeOverview,
  ForgeSessionRef,
  ForgeThread,
  ForgeTraceView,
} from "./ports.ts";

/** EPIC-P37 / ADR-0056: Zustand und Aktionen von GitLab im Session-Kontext (lesen, bestätigte Aktionen). */
export function useForgePanel(session: ForgeSessionRef, onOpenSession: (id: string) => void) {
  const forgeFrame = useForgeFrame();
  const hostId = remoteHost(session.hostId);
  const api = useMemo(() => forgeFrame.api.forHost(hostId), [hostId]);
  const shell = forgeFrame.shell;
  const [overview, setOverview] = useState<ForgeOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [jobsOf, setJobsOf] = useState<number | null>(null);
  const [jobs, setJobs] = useState<ForgeJobSummary[] | null>(null);
  const [threads, setThreads] = useState<ForgeThread[] | null>(null);
  const [threadsTruncated, setThreadsTruncated] = useState(false);
  const [trace, setTrace] = useState<ForgeTraceView | null>(null);
  const [issues, setIssues] = useState<ForgeIssueSummary[] | null>(null);
  const [finding, setFinding] = useState("");
  const [findingSource, setFindingSource] = useState<{ pipelineId?: number; jobId?: number; threadId?: string }>({});
  const [previewPrompt, setPreviewPrompt] = useState<string | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [operationId] = useState(() => newInputId());
  const [plan, setPlan] = useState<DraftMrPlan | null>(null);
  const [mrTitle, setMrTitle] = useState("");
  const [mrDescription, setMrDescription] = useState("");
  const [mrBusy, setMrBusy] = useState(false);
  const [mrResult, setMrResult] = useState<string | null>(null);
  const [operations, setOperations] = useState<ForgeOperation[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await api.forgeOverview(session.id);
      setOverview(res);
      setError(res.staleError);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Forge nicht erreichbar");
    }
  }, [api, session.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadJobs = async (pipelineId: number): Promise<void> => {
    if (jobsOf === pipelineId) {
      setJobsOf(null);
      setJobs(null);
      return;
    }
    setJobsOf(pipelineId);
    setJobs(null);
    try {
      const res = await api.forgeJobs(session.id, pipelineId);
      setJobs(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Jobs nicht ladbar");
    }
  };

  const openTrace = async (job: ForgeJobSummary): Promise<void> => {
    setTrace(null);
    try {
      setTrace(await api.forgeTrace(session.id, job.id, jobsOf));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trace nicht ladbar");
    }
  };

  const link = async (): Promise<void> => {
    if (!linkUrl.trim()) return;
    try {
      await api.forgeLink(session.id, linkUrl.trim());
      setLinkUrl("");
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verknüpfen fehlgeschlagen");
    }
  };

  const unlink = async (): Promise<void> => {
    try {
      await api.forgeUnlink(session.id);
      setThreads(null);
      setJobs(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lösen fehlgeschlagen");
    }
  };

  const loadThreads = async (): Promise<void> => {
    setThreads(null);
    try {
      const res = await api.forgeThreads(session.id);
      setThreads(res.items);
      setThreadsTruncated(res.truncated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Threads nicht ladbar");
    }
  };

  const loadIssues = async (): Promise<void> => {
    setIssues(null);
    try {
      const res = await api.forgeIssues(session.id);
      setIssues(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Issues nicht ladbar");
    }
  };

  const startFromIssue = async (issue: ForgeIssueSummary): Promise<void> => {
    try {
      const created = await api.createSession({
        adapter: "dummy",
        project: session.project,
        title: `Issue #${issue.iid} · ${issue.title}`.slice(0, 120),
        prompt: `Arbeite GitLab-Issue #${issue.iid} „${issue.title}" ab (${issue.webUrl}).\n\n${issue.description.slice(0, 2_000)}`,
      });
      onOpenSession(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Session-Anlage aus Issue fehlgeschlagen");
    }
  };

  const preparePreview = async (): Promise<void> => {
    setSendError(null);
    setPreviewPrompt(null);
    try {
      const res = await api.forgeFeedbackPreview(session.id, { finding, ...findingSource });
      setPreviewPrompt(res.prompt);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Vorschau fehlgeschlagen");
    }
  };

  const sendFeedback = async (): Promise<void> => {
    setSendBusy(true);
    setSendError(null);
    try {
      const res = await api.forgeFeedbackSend(session.id, { operationId, finding, ...findingSource });
      if (res.ok) {
        setPreviewPrompt(null);
        setFinding("");
        const ops = await api.forgeOperations(session.id);
        setOperations(ops.items);
      } else {
        setSendError(res.detail ?? "Versand abgelehnt");
      }
    } catch {
      setSendError("Zustellung unklar (Netzwerk) — erneuter Versuch mit derselben Operations-ID ist sicher.");
    } finally {
      setSendBusy(false);
    }
  };

  const prepareMr = async (): Promise<void> => {
    setMrResult(null);
    try {
      const res = await api.forgeMrPlan(session.id);
      setPlan(res);
      setMrTitle(res.suggestedTitle);
      setMrDescription(`## Was\n\n(siehe Commits)\n\n## Testplan\n\n- \n\nCo-Authored-By: ${session.adapter} <noreply@ancientvoid.local>`);
    } catch (err) {
      setMrResult(err instanceof Error ? err.message : "Plan fehlgeschlagen");
    }
  };

  const createMr = async (): Promise<void> => {
    if (!plan) return;
    setMrBusy(true);
    setMrResult(null);
    try {
      const res = await api.forgeMrCreate(session.id, {
        operationId,
        title: mrTitle,
        description: mrDescription,
        targetBranch: plan.targetBranch,
        push: plan.pushNeeded,
      });
      setMrResult(res.ok ? `Draft-MR angelegt: ${res.webUrl}` : (res.detail ?? "Fehlgeschlagen"));
      if (res.ok) setPlan(null);
    } catch {
      setMrResult("Ausgang unklar (Netzwerk) — Erneut versuchen findet einen bestehenden MR und dupliziert nicht.");
    } finally {
      setMrBusy(false);
    }
  };

  const intoComposer = () => {
    shell.addSource(session.id, {
      id: `forge:${findingSource.pipelineId ?? findingSource.threadId ?? "manual"}:${finding.slice(0, 40)}`,
      kind: "forge",
      label: `CI-Befund${findingSource.pipelineId ? ` · Pipeline #${findingSource.pipelineId}` : ""}`,
      excerpt: finding.trim(),
      hash: shell.sessionHash(session.id, hostId),
      view: "forge",
    });
    setFinding("");
    setSendError(null);
    setNote("Als Quelle im Composer — dort prüfen und mit dem nächsten Absenden mitgeben.");
  };

  const loadOperations = async (): Promise<void> => {
    const ops = await api.forgeOperations(session.id);
    setOperations(ops.items);
  };

  const asJobFinding = (pipelineId: number, job: ForgeJobSummary) => {
    setFindingSource({ pipelineId, jobId: job.id });
    setFinding(`Job ${job.name} (Pipeline #${pipelineId}) fehlgeschlagen — Trace-Ausschnitt prüfen:\n`);
  };

  const asThreadFinding = (th: ForgeThread) => {
    setFindingSource({ threadId: th.id });
    setFinding(`Review-Thread (erste Notiz von ${th.notes[0]?.author ?? "?"}):\n${th.notes[0]?.body.slice(0, 1_000) ?? ""}\n\nBitte Stellung nehmen und beheben.`);
  };

  return {
    hostId, overview, error, linkUrl, setLinkUrl, jobsOf, jobs, threads, threadsTruncated, trace, setTrace, issues,
    finding, setFinding, findingSource, previewPrompt, setPreviewPrompt, sendBusy, sendError, note, plan, setPlan,
    mrTitle, setMrTitle, mrDescription, setMrDescription, mrBusy, mrResult, operations,
    link, unlink, loadJobs, openTrace, loadThreads, loadIssues, startFromIssue, preparePreview, sendFeedback,
    prepareMr, createMr, intoComposer, loadOperations, asJobFinding, asThreadFinding,
  };
}
