interface HarnessLike {
  id: string;
  label: string;
  models: readonly { id: string; label?: string; startupMs?: number }[];
  defaultModel: string | null;
  modelSwitch: boolean;
}

interface MetricLike {
  adapter: string;
  model: string | null;
  turns: number;
  medianMs: number | null;
}

interface StartupLike {
  adapter: string;
  engine: string;
  model: string;
  turns: number;
  medianMs: number;
}

interface SessionLike {
  adapter: string | null;
  status: string;
}

interface RuntimeLike {
  sessions: readonly SessionLike[];
  metrics: readonly MetricLike[];
  startups?: readonly StartupLike[];
}

export interface ChatRuntimeTarget {
  id: string;
  adapter: string;
  adapterLabel: string;
  model: string | null;
  label: string;
  sameAdapter: boolean;
  turns: number;
  medianMs: number | null;
  startupMs: number | null;
  estimateMs: number | null;
  live: number;
}

export interface ChatRuntimeDisplay {
  adapterId: string | null;
  adapterLabel: string;
  model: string | null;
  modelLabel: string;
  label: string;
  targets: ChatRuntimeTarget[];
}

function titleWord(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function compactModel(model: string): string {
  const words = model.replace(/_/g, " ").split(/[^A-Za-z0-9.]+/).filter(Boolean);
  if (words.length === 0) return model;
  const first = words[0] ?? model;
  const merged = first.match(/^([A-Za-z]+)(\d+(?:\.\d+)?(?:o)?)$/i);
  const product = merged?.[1] ?? first;
  const version = merged?.[2] ?? words.find((word) => /^\d+(?:\.\d+)?(?:o)?$/i.test(word));
  const suffix = words.find((word) => /^(flash|lite|small|medium|large|pro|turbo|thinking)$/i.test(word));
  const out = [titleWord(product), version, suffix ? titleWord(suffix) : undefined].filter((word): word is string => Boolean(word)).join(" ");
  return out.length > 22 ? out.slice(0, 21) + "…" : out;
}

function labelForModel(model: string | null): string {
  return model === null ? "Standard" : compactModel(model);
}

function startupFor(startups: readonly StartupLike[], adapter: string, model: string): number | null {
  const candidates = startups.filter((metric) => metric.adapter === adapter && metric.model === model);
  if (candidates.length === 0) return null;
  const engine = model.includes("/") ? model.split("/")[0] ?? "" : "";
  return (candidates.find((metric) => metric.engine === engine) ?? candidates[0]!).medianMs;
}

function exactMetric(metrics: readonly MetricLike[], adapter: string, model: string): MetricLike | undefined {
  return metrics.find((m) => m.adapter === adapter && m.model === model);
}

function fallbackMetric(metrics: readonly MetricLike[], adapter: string): MetricLike | undefined {
  return metrics.find((m) => m.adapter === adapter && m.turns > 0);
}

function workingSessions(sessions: readonly SessionLike[], adapter: string): number {
  return sessions.filter((session) => session.adapter === adapter && session.status === "working").length;
}

export function runtimeDisplay(
  infos: readonly HarnessLike[],
  runtime: RuntimeLike | null,
  currentAdapter: string | null,
  currentModel: string | null,
): ChatRuntimeDisplay {
  const adapter = infos.find((info) => info.id === currentAdapter) ?? null;
  const currentLabel = adapter?.label ?? currentAdapter ?? "—";
  const targets: ChatRuntimeTarget[] = [];
  for (const info of infos) {
    if (!info.modelSwitch) continue;
    const models = [...(info.models.length === 0 && info.defaultModel ? [{ id: info.defaultModel }] : info.models)];
    if (!models.some((model) => model.id === currentModel) && currentAdapter === info.id && currentModel !== null) models.push({ id: currentModel });
    for (const model of models) {
      if (info.id === currentAdapter && model.id === currentModel) continue;
      const metric = exactMetric(runtime?.metrics ?? [], info.id, model.id);
      const targetLive = workingSessions(runtime?.sessions ?? [], info.id);
      const sourceLive = currentAdapter === null ? 0 : workingSessions(runtime?.sessions ?? [], currentAdapter);
      const live = info.id === currentAdapter ? sourceLive : sourceLive + targetLive;
      const median = metric?.medianMs ?? null;
      const startupMs = startupFor(runtime?.startups ?? [], info.id, model.id) ?? model.startupMs ?? null;
      const targetMetric = fallbackMetric(runtime?.metrics ?? [], info.id);
      const sourceMetric = fallbackMetric(runtime?.metrics ?? [], currentAdapter ?? "");
      const targetQueue = targetLive === 0 ? 0 : targetMetric?.medianMs ?? null;
      const sourceQueue = sourceLive === 0 ? 0 : sourceMetric?.medianMs ?? null;
      const knownQueue = (targetLive === 0 || targetQueue !== null) && (sourceLive === 0 || sourceQueue !== null);
      const queueMs = Math.max(targetQueue ?? 0, sourceQueue ?? 0);
      const estimateMs = knownQueue ? queueMs + (startupMs ?? 0) : null;
      // Ein Adapter meldet nur Modelle, die er starten kann (Startbereitschaft,
      // nicht ein bereits erfolgreicher Zug). Ein bereits laufendes Modell ist
      // kein Wechselziel und wird separat als aktueller Betrieb gezeigt.
      if (metric === undefined && info.models.length > 0 && !info.models.some((candidate) => candidate.id === model.id)) continue;
      targets.push({
        id: `${info.id}/${model.id}`,
        adapter: info.id,
        adapterLabel: info.label,
        model: model.id,
        label: `${info.label} · ${model.label ?? compactModel(model.id)}`,
        sameAdapter: info.id === currentAdapter,
        turns: metric?.turns ?? 0,
        medianMs: median,
        startupMs,
        estimateMs,
        live,
      });
    }
  }
  return {
    adapterId: currentAdapter,
    adapterLabel: currentLabel,
    model: currentModel,
    modelLabel: labelForModel(currentModel),
    label: `${currentLabel} · ${labelForModel(currentModel)}`,
    targets,
  };
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}
