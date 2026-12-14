import type { WorkspaceIdentity } from "../application/ports.ts";
import { short } from "../domain/labels.ts";

export function IdentityLine({ identity }: { identity: WorkspaceIdentity }) {
  return (
    <div class="code-identity dim" title={identity.root}>
      {identity.kind === "session" ? "Worktree der Session" : "Projektordner"}
      {identity.branch ? ` · ${identity.branch}` : ""} · {short(identity.head)}
      {identity.base ? ` · Basis ${short(identity.base)}` : ""}
    </div>
  );
}
