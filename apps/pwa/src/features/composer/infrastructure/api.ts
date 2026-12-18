/**
 * P101 T101.26 — Composer-HTTP (aus shared/api.ts herausgelöst).
 * enhancePrompt bleibt zusätzlich auf HubApi (Handover); exclusive Methoden nur hier.
 */
import type { PromptRecommendation, RewriteEngine, SkippedEngine } from "@ancientvoid/contracts";
import { getToken } from "../../../shared/session/token.ts";
import type { Http } from "../../../shared/session/http.ts";
import type { ComposerClient, ComposerSkillOrAgent } from "../application/ports.ts";

type EnhanceResult = {
  enhanced: string;
  costUsd?: number;
  latencyMs: number;
  engine?: RewriteEngine;
  skipped?: SkippedEngine[];
};

/** Feature-eigene Composer-HTTP-Methoden (T101.26). */
export function createComposerHttpClient({ api }: Http): ComposerClient {
  return {
    enhancePrompt: (adapter, project, text) =>
      api<EnhanceResult>("/api/prompt-enhance", {
        method: "POST",
        body: JSON.stringify({ adapter, project, text }),
      }),
    recommendPrompt: (project, text) =>
      api<PromptRecommendation | null>("/api/prompt-recommendation", {
        method: "POST",
        body: JSON.stringify({ project, text }),
      }),
    saveArtifact: (body) =>
      api<{ path: string }>("/api/skills", { method: "POST", body: JSON.stringify(body) }),
    recordOptimizerFeedback: (entry) =>
      api<{ ok: boolean }>("/api/prompt-optimizer/feedback", {
        method: "POST",
        body: JSON.stringify(entry),
      }),
    localImageFile: async (path) => {
      const res = await fetch("/api/local-files/bytes", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ path }),
      });
      if (!res.ok) {
        const grund = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(typeof grund.error === "string" ? grund.error : `${res.status}`);
      }
      const typ = res.headers.get("content-type") ?? "image/png";
      const sitzungName = path.split("/").pop() ?? "bild";
      const ausHeader = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "");
      const name = ausHeader ? decodeURIComponent(ausHeader[1]!) : sitzungName;
      return new File([await res.blob()], name, { type: typ });
    },
    skills: (project) => api<{ items: ComposerSkillOrAgent[] }>(`/api/skills?project=${encodeURIComponent(project)}`),
    skillArtifact: (project, kind, name) =>
      api(`/api/skills/artifact?project=${encodeURIComponent(project)}&kind=${kind}&name=${encodeURIComponent(name)}`),
    updateArtifact: (body) => api("/api/skills", { method: "PUT", body: JSON.stringify(body) }),
    reviseArtifact: (body) =>
      api("/api/skills/revise", { method: "POST", body: JSON.stringify(body) }),
  };
}
