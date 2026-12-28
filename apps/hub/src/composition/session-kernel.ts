/**
 * EPIC-P112 T112.128 — baut den Sessions-Kern: erst die Häfen, dann die Use Cases in Bauordnung, zuletzt der
 * Kern mit allen Bausteinen im Konstruktor. Danach wird nichts mehr nachgetragen.
 */
import { SessionRuntime, type SessionRuntimeHost } from "../features/sessions/application/session-runtime.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import { sessionKernelCalls } from "./session-kernel-calls.ts";
import { wireSessionControl } from "./session-kernel-control.ts";
import { wireSessionLead } from "./session-kernel-lead.ts";
import { sessionKernelPorts } from "./session-kernel-ports.ts";
import { wireSessionProjection } from "./session-kernel-projection.ts";
import { wireSessionSecondOpinion } from "./session-second-opinion.ts";

export type SessionKernel = ReturnType<typeof buildSessionKernel>;

export function buildSessionKernel(host: SessionRuntimeHost, opts: SessionsOptions) {
  const k = sessionKernelPorts(opts);
  const calls = sessionKernelCalls(() => rt);
  const control = wireSessionControl(k, calls, host, () => rt, opts);
  const lead = wireSessionLead(k, calls, host, control, opts);
  const projection = wireSessionProjection(k, calls, host, control, opts);
  const secondOpinion = wireSessionSecondOpinion(k, calls, () => rt, opts);
  const rt: SessionRuntime = new SessionRuntime(host, {
    laufzeit: k.state,
    store: k.store,
    rules: control.rules,
    flow: control.flow,
    ...projection,
    ...lead,
    secondOpinion,
    access: k.access,
    accessRules: k.collaborators.access,
  });
  return { rt, host, k, calls, control, lead, projection, secondOpinion };
}
