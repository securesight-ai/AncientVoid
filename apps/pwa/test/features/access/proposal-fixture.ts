import type { AccessProposalRecord, AccessState } from "@ancientvoid/contracts";

/** EPIC-P124 T124.5: ein offener Vorschlag und der Zustand des Vermittlers, wie ihn die Tests brauchen. */
const T = "2026-12-25T10:00:00.000Z";
export const ID = "0f1e2d3c-4b5a-4968-8777-66554433aabb";
export const ENTRY = "https://entry.example:8443";
export const record = (over: Partial<AccessProposalRecord> = {}): AccessProposalRecord => ({
  id: ID,
  name: "github",
  secret: "GITHUB_TOKEN",
  target: "https://api.github.com",
  paths: ["/repos", "/user"],
  header: "authorization",
  template: "Bearer {secret}",
  check: "/repos",
  reason: "Issues und PRs <b>lesen</b>",
  origin: "hub",
  createdAt: T,
  state: "open",
  repeats: 3,
  updatedAt: T,
  detail: null,
  sessions: ["s1"],
  probe: null,
  ...over,
});
export const stateWith = (broker: Partial<NonNullable<AccessState["broker"]>> | "none"): AccessState => ({
  path: "/etc/ancientvoid-broker/secrets.env",
  names: [],
  problems: [],
  readAt: T,
  agentsCanRead: false,
  ...(broker === "none" ? {} : { broker: { reachable: true, rulesPath: "/etc/ancientvoid-broker/rules.json", rules: [], problems: [], dockerGroup: false, filePath: "/alt.env", fileNames: [], ...broker } }),
});
export const READY = stateWith({ entry: { origin: ENTRY, ready: true } });
