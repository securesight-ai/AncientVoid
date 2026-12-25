import { brokerCheck } from "@ancientvoid/broker/client";
import type { AccessProbe } from "../application/access-proposals.ts";

/** EPIC-P124 T124.4: the probe of a stored rule is `av-zugang check NAME`, over the broker's socket. */
export function brokerProbe(socket: string): (name: string) => Promise<AccessProbe> {
  return async (name) => {
    try {
      const found = (await brokerCheck(socket, name)).find((result) => result.name === name);
      return found ? { ok: found.ok, detail: found.detail } : { ok: null, detail: "keine Regel dieses Namens" };
    } catch (err) {
      return { ok: false, detail: `Vermittler antwortet nicht (${(err as NodeJS.ErrnoException).code ?? (err as Error).message})` };
    }
  };
}
