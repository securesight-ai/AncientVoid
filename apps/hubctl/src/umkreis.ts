import { parseArgs } from "node:util";
import { NearbyRequest, type NearbyResponse } from "@ancientvoid/contracts";
import { api } from "./api.ts";
import { t } from "./i18n/index.ts";

/** ADR-0193: Orte in der Nähe des Menschen, gefragt mit dem Zugang der eigenen Session. */
export async function umkreisCommand(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { radius: { type: "string" }, json: { type: "boolean" } } });
  const [sessionId, ...what] = positionals;
  const asked = NearbyRequest.safeParse({ what, ...(values.radius ? { radiusM: Number(values.radius) } : {}) });
  if (!sessionId || !asked.success) throw new Error(t("nearby_usage"));
  const answer = await api<NearbyResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/nearby`, { method: "POST", body: JSON.stringify(asked.data) });
  console.log(values.json ? JSON.stringify(answer) : answer.text);
}
