/**
 * EPIC-P124 T124.4: einen neuen API-Zugang für eine Session vorschlagen — die Karte liegt im Chat,
 * die Person legt den Zugang an; der Wert erreicht den Agenten nie.
 *
 *   hubctl zugang vorschlagen <sessionId> --art http --name NAME --ziel https://host[:port] --pfad /v1 --grund "…"
 */
import type { Writable } from "node:stream";
import { sessionProposalPath, accessProposalsPath, AccessProposalCreate, AccessProposalCreateResult, AccessProposalInput, type AccessProposalInput as ProposalInput } from "@ancientvoid/contracts";
import { api } from "./api.ts";
import { t } from "./i18n/index.ts";

export interface ZugangIo {
  out: Writable;
  err: Writable;
  env: NodeJS.ProcessEnv;
  /** Der Hub-Aufruf; Tests reichen hier ihr eigenes ein. */
  call?: typeof api;
}

const VALUES = ["--art", "--name", "--ziel", "--pfad", "--header", "--schablone", "--schluessel", "--probe", "--grund"] as const;
type Option = (typeof VALUES)[number];

const OPTIONS: Record<keyof ProposalInput, Option> = {
  name: "--name",
  target: "--ziel",
  paths: "--pfad",
  reason: "--grund",
  secret: "--schluessel",
  header: "--header",
  template: "--schablone",
  check: "--probe",
};
const HINTS = {
  name: "zugang_hinweis_name",
  target: "zugang_hinweis_ziel",
  paths: "zugang_hinweis_pfad",
  reason: "zugang_hinweis_grund",
  secret: "zugang_hinweis_schluessel",
  header: "zugang_hinweis_header",
  template: "zugang_hinweis_schablone",
  check: "zugang_hinweis_probe",
} as const;

/** Returns the exit code; the command's own code after a run. */
export async function zugangCommand(args: string[], io: ZugangIo = { out: process.stdout, err: process.stderr, env: process.env }): Promise<number> {
  const fail = (message: string): number => {
    io.err.write(`${message}\n`);
    return 2;
  };
  if (args[0] !== "vorschlagen") return fail(t("usage_zugang"));
  const sessionId = args[1];
  if (!sessionId || sessionId.startsWith("--")) return fail(t("usage_zugang"));

  const given = new Map<string, string[]>();
  for (let i = 2; i < args.length; i++) {
    const option = args[i]!;
    if (!(VALUES as readonly string[]).includes(option)) return fail(t("usage_zugang"));
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) return fail(t("usage_zugang"));
    i++;
    const soFar = given.get(option);
    if (soFar && option !== "--pfad") return fail(t("usage_zugang"));
    given.set(option, soFar ? [...soFar, value!] : [value!]);
  }
  const one = (option: Option): string | undefined => given.get(option)?.[0];
  if (one("--art") !== "http") return fail(t("zugang_art"));
  if (!one("--name") || !one("--ziel") || !given.get("--pfad") || !one("--grund")) return fail(t("usage_zugang"));
  const input: ProposalInput = {
    name: one("--name")!,
    target: one("--ziel")!,
    paths: given.get("--pfad")!,
    reason: one("--grund")!,
    ...(one("--schluessel") === undefined ? {} : { secret: one("--schluessel") }),
    ...(one("--header") === undefined ? {} : { header: one("--header") }),
    ...(one("--schablone") === undefined ? {} : { template: one("--schablone") }),
    ...(one("--probe") === undefined ? {} : { check: one("--probe") }),
  };
  const parsed = AccessProposalInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const field = String(issue.path[0] ?? "") as keyof ProposalInput;
    const value = issue.path.length > 1 ? issue.path[1]! : input[field];
    return fail(t("zugang_ungueltig", { option: OPTIONS[field] ?? field, wert: String(value), grund: t(HINTS[field]) }));
  }

  const call = io.call ?? api;
  let result: AccessProposalCreateResult;
  try {
    const body = AccessProposalCreate.parse({ sessionId, proposal: parsed.data });
    if (!io.env.ANCIENTVOID_TOKEN && io.env.ANCIENTVOID_ACTIVITY_TOKEN) {
      const ack = await call<{ created: boolean; state: string }>(sessionProposalPath(body.sessionId), { method: "POST", body: JSON.stringify(body.proposal) });
      const common = { name: input.name, ziel: input.target };
      if (ack.state === "rejected") return fail(t("zugang_abgelehnt", common));
      io.out.write(ack.state === "stored" ? `${input.name}: stored\n` : t("zugang_created", { ...common, paths: input.paths.join(", ") }) + "\n");
      return 0;
    }
    result = AccessProposalCreateResult.parse(await call<unknown>(accessProposalsPath, { method: "POST", body: JSON.stringify(body) }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.endsWith("entry_not_ready")) {
      io.out.write(`${t("zugang_entry_not_ready")}\n`);
      return 1;
    }
    io.err.write(`${message}\n`);
    return 1;
  }
  const { record } = result;
  const common = { name: record.name, ziel: record.target };
  const paths = record.paths.join(", ");
  if (record.state === "rejected") {
    io.out.write(`${t("zugang_abgelehnt", common)}\n`);
    return 1;
  } else if (result.created) io.out.write(`${t("zugang_created", { ...common, paths })}\n`);
  else if (record.state === "open") io.out.write(`${t("zugang_offen", { ...common, repeats: record.repeats })}\n`);
  else if (record.probe?.ok === true) io.out.write(`${t("zugang_angelegt", { name: record.name, detail: record.probe.detail })}\n`);
  else {
    // Probe null: die Regel hat keinen Pfad für sie — derselbe Text wie eine gescheiterte Probe.
    const detail = record.probe?.detail ?? record.detail ?? "";
    io.out.write(`${t("zugang_angelegt_probe_fehlgeschlagen", { name: record.name, detail })}\n`);
  }
  return 0;
}
