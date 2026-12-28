import type { Adapter } from "./adapter.ts";

/** ADR-0177: Die Fähigkeiten stehen synchron fest. Erst die erste Verwendung lädt den Treiber. */
export type AdapterDescriptor = Pick<Adapter, "id" | "version" | "capabilities"> & { models: boolean; recover: boolean };

export function deferAdapter(
  descriptor: AdapterDescriptor,
  create: () => Promise<Omit<Adapter, "id" | "version" | "capabilities">>,
): Adapter {
  let pending: ReturnType<typeof create> | undefined;
  const get = () => pending ??= create().catch((error) => {
    pending = undefined;
    throw error;
  });
  const { models, recover, ...identity } = descriptor;
  const adapter: Adapter = {
    ...identity,
    async start(spec, ctx) { return (await get()).start(spec, ctx); },
    async steer(handle, input, ctx) { return (await get()).steer(handle, input, ctx); },
    async status(handle) { return (await get()).status(handle); },
    async stop(handle, ctx) { return (await get()).stop(handle, ctx); },
  };
  if (models) adapter.models = async () => (await get()).models!();
  if (recover) adapter.recover = async (id, seq, ctx) => (await get()).recover!(id, seq, ctx);
  return adapter;
}
