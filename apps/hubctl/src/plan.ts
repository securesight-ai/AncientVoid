import { parseArgs } from "node:util";
import {
  CheckpointReport,
  planCounts,
  PlanReport,
  PlanTick,
  PROGRESS_FILE_DEFAULT,
  taskFromCheckbox,
  type Ack,
  type SessionCheckpoint,
  type SessionPlan,
} from "@ancientvoid/contracts";
import { api } from "./api.ts";
import { t } from "./i18n/index.ts";
import { updateProgressFile } from "./progress-file.ts";

/** ADR-0174: Plan und Checkpoint einer Session, gemeldet mit deren eigenem Zugang (ADR-0164). */
async function report(sessionId: string, what: "plan" | "checkpoint", body: PlanReport | PlanTick | CheckpointReport): Promise<void> {
  const ack = await api<Ack>(`/api/sessions/${encodeURIComponent(sessionId)}/${what}`, { method: "POST", body: JSON.stringify(body) });
  if (!ack.ok) throw new Error(ack.detail ?? t("report_refused"));
  // Der Agent sieht nach jeder Meldung den Stand des Hubs samt Nummern (ADR-0181).
  if (what === "plan" && ack.detail) console.log(ack.detail);
}

const MARK = { completed: "x", in_progress: "/", pending: " ", cancelled: "-" } as const;

async function show(sessionId: string): Promise<void> {
  const { plan, checkpoint } = await api<{ plan?: SessionPlan | null; checkpoint?: SessionCheckpoint | null }>(`/api/sessions/${encodeURIComponent(sessionId)}`);
  if (!plan?.tasks.length) console.log(t("plan_none"));
  else {
    const { done, total, percent } = planCounts(plan.tasks);
    console.log(`${plan.title ? `${plan.title}: ` : ""}${done}/${total}${percent === null ? "" : ` (${percent} %)`}`);
    for (const task of plan.tasks) console.log(`[${MARK[task.status]}] ${task.title}`);
  }
  if (checkpoint) console.log(`${t("plan_checkpoint")} ${new Date(checkpoint.at).toISOString()} ${checkpoint.reason}${checkpoint.note ? `: ${checkpoint.note}` : ""}`);
}

export async function planCommand(args: string[]): Promise<void> {
  // „- [x] Text“ ist eine Aufgabe, kein Schalter: der Listenstrich fällt weg.
  const rowsOnly = args.map((arg) => arg.replace(/^\s*[-*+]\s+(?=\[)/, ""));
  const { values, positionals } = parseArgs({ args: rowsOnly, allowPositionals: true, options: { title: { type: "string" }, done: { type: "string", multiple: true }, start: { type: "string" } } });
  const [sessionId, ...rows] = positionals;
  if (!sessionId) throw new Error(t("plan_usage"));
  if (values.done || values.start) {
    if (rows.length > 0) throw new Error(t("plan_usage"));
    const step = PlanTick.safeParse({ done: (values.done ?? []).flatMap((part) => part.split(/[\s,]+/)).filter(Boolean).map(Number), ...(values.start ? { start: Number(values.start) } : {}) });
    if (!step.success) throw new Error(t("plan_usage"));
    return report(sessionId, "plan", step.data);
  }
  if (rows.length === 0) return show(sessionId);
  const tasks = rows.map((row) => {
    const match = /^\s*\[(.)\]\s*(.*)$/s.exec(row);
    const task = taskFromCheckbox(match?.[1] ?? " ", match?.[2] ?? row);
    if (!task) throw new Error(t("plan_usage"));
    return task;
  });
  await report(sessionId, "plan", PlanReport.parse({ ...(values.title ? { title: values.title } : {}), tasks }));
}

async function stdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  let text = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) text += String(chunk);
  return text;
}

export async function checkpointCommand(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { note: { type: "string" }, reason: { type: "string" }, file: { type: "string" }, section: { type: "string" }, replaces: { type: "string" } },
  });
  const sessionId = positionals[0];
  if (!sessionId || !values.note || (!values.section && (values.file || values.replaces))) throw new Error(t("checkpoint_usage"));
  const path = values.file ?? PROGRESS_FILE_DEFAULT;
  const body = CheckpointReport.parse({
    note: values.note,
    ...(values.reason ? { reason: values.reason } : {}),
    ...(values.section ? { progress: { path, section: values.section } } : {}),
  });
  if (values.section) await updateProgressFile(process.cwd(), path, { heading: values.section, body: await stdin(), replaces: values.replaces });
  await report(sessionId, "checkpoint", body);
}
