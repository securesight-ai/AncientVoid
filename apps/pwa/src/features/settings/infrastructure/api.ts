/**
 * T112.72 — Settings-HTTP (aus shared/api.ts herausgelöst).
 */
import {
  compactionSettingsPath,
  promptEnhancerSettingsPath,
  paketCheckPath, type PaketCheck,
  sessionRulesSettingsPath,
  type CompactionSettings,
  type EndpointEntryView,
  type EndpointKind,
  type FormatterView,
  type InferenceModelStatus,
  type InferenceModelView,
  type MainSyncSettings,
  type ModelOption,
  type PromptEnhancerPreferences,
  type PromptEnhancerSettings,
  type SessionRulesView,
  type TtsSettingsPatch,
  type TtsSettingsView,
  type VoidWardenConnectionView,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { PushStateView, SettingsClient } from "../application/ports.ts";

export function createSettingsHttpClient({ api, token }: Http): SettingsClient {
  return {
    reportChoices: () => api("/api/connections/reports"),
    selectReport: (id) => api("/api/connections/reports", { method: "PUT", body: JSON.stringify({ id }) }),
    probeReport: () => api("/api/connections/reports/probe", { method: "POST" }),
    connections: () =>
      api<{
        voidwarden: VoidWardenConnectionView[];
        endpoints: EndpointEntryView[];
        forge?: { github?: { tokenFile: string | null; present: boolean } };
      }>("/api/connections"),
    connectionSetGitHubToken: (token) =>
      api<{ ok: true; tokenFile: string; present: boolean }>("/api/connections/forge/github", {
        method: "PUT",
        body: JSON.stringify({ token }),
      }),
    addVoidWarden: (body) =>
      api<{ connection: VoidWardenConnectionView; token: string }>("/api/connections/voidwarden", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateVoidWarden: (id, body) =>
      api<{ connection: VoidWardenConnectionView; token?: string }>(`/api/connections/voidwarden/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    removeVoidWarden: (id) =>
      api<{ ok: boolean }>(`/api/connections/voidwarden/${id}`, { method: "DELETE", body: "{}" }),
    addEndpoint: (body) =>
      api<{ endpoint: EndpointEntryView }>("/api/connections/endpoints", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateEndpoint: (id, body) =>
      api<{ endpoint: EndpointEntryView }>(`/api/connections/endpoints/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    removeEndpoint: (id) =>
      api<{ ok: boolean }>(`/api/connections/endpoints/${id}`, { method: "DELETE", body: "{}" }),
    probeEndpoint: (id) =>
      api<{ endpoint: EndpointEntryView }>(`/api/connections/endpoints/${id}/probe`, {
        method: "POST",
        body: "{}",
      }),
    settings: () => api<{ gemini: { configured: boolean; model: string } }>("/api/settings"),
    setGemini: (body) =>
      api<{ gemini: { configured: boolean; model: string } }>("/api/settings/gemini", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    inferenceModelStatus: () => api<InferenceModelStatus>("/api/settings/inference"),
    inferenceModelSet: (patch) =>
      api<{ inference: InferenceModelView }>("/api/settings/inference", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }),
    promptEnhancerSettings: () => api<PromptEnhancerPreferences>(promptEnhancerSettingsPath),
    savePromptEnhancerSettings: (body: PromptEnhancerSettings) =>
      api<PromptEnhancerPreferences>(promptEnhancerSettingsPath, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    adapterModels: (id) =>
      api<{ models: ModelOption[] | null; defaultModel: string | null; customIds?: string[]; catalogError?: string }>(
        `/api/adapters/${encodeURIComponent(id)}/models`,
      ),
    mainSyncSettings: () =>
      api<{
        global: { value: MainSyncSettings; fallback: string };
        projects: { value: Record<string, Partial<MainSyncSettings>>; fallback: string };
      }>("/api/settings/main-sync"),
    saveMainSyncSettings: (body) =>
      api<{
        global: { value: MainSyncSettings; fallback: string };
        projects: { value: Record<string, Partial<MainSyncSettings>>; fallback: string };
      }>("/api/settings/main-sync", { method: "PUT", body: JSON.stringify(body) }),
    projects: () => api<{ projects: { name: string; path: string; isGit?: boolean }[] }>("/api/projects"),
    compactionSettings: () => api<CompactionSettings>(compactionSettingsPath),
    setCompactionSettings: (settings) =>
      api<CompactionSettings>(compactionSettingsPath, { method: "PUT", body: JSON.stringify(settings) }),
    formatters: () => api<FormatterView>("/api/settings/formatters"),
    saveFormatters: (body) => api<FormatterView>("/api/settings/formatters", { method: "PUT", body: JSON.stringify(body) }),
    paketModelle: () => api<string[]>(paketCheckPath + "?modelle=1"),
    paketCheck: update => api<PaketCheck | null>(paketCheckPath, update === undefined ? {} : { method: "PUT", body: JSON.stringify(update) }),
    sessionRules: () => api<SessionRulesView>(sessionRulesSettingsPath),
    saveSessionRules: (body) =>
      api<SessionRulesView>(sessionRulesSettingsPath, { method: "PUT", body: JSON.stringify(body) }),
    ttsSettings: () => api<{ tts: TtsSettingsView }>("/api/settings/tts"),
    setTtsSettings: (patch: TtsSettingsPatch) =>
      api<{ tts: TtsSettingsView }>("/api/settings/tts", { method: "PUT", body: JSON.stringify(patch) }),
    push: () => api<PushStateView>("/api/push"),
    setPushEnabled: (enabled) =>
      api<{ enabled: boolean; publicKey: string | null }>("/api/push/enabled", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
      }),
    pushTest: () => api<{ sent: number; errors: string[] }>("/api/push/test", { method: "POST", body: "{}" }),
    webauthnStatus: () => api<{ registered: boolean }>("/api/webauthn/status"),
    webauthnRegisterOptions: () => api<unknown>("/api/webauthn/register/options", { method: "POST", body: "{}" }),
    webauthnRegisterVerify: (response) =>
      api<{ ok: boolean }>(`/api/webauthn/register/verify`, { method: "POST", body: JSON.stringify(response) }),
    currentToken: () => token(),
  };
}
