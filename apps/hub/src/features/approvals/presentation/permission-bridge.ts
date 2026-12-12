import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRIDGE_TOKEN_PREFIX } from "@ancientvoid/contracts";
import type { SecureFiles } from "../application/ports.ts";

/**
 * EPIC-P106 T106.42 (D1): `identity` ist ein eigenes Feature und darf hier nicht importiert
 * werden. Die Brücke erklärt deshalb, was sie von den Geräte-Token tatsächlich verlangt.
 */
interface TokenVerwaltung {
  list(): { label: string }[];
  revoke(label: string): number;
  issue(label: string, capabilities?: readonly string[]): { token: string; label: string };
}

const BRIDGE_MAIN = fileURLToPath(new URL("../../../../../gateway-mcp/src/permission-main.ts", import.meta.url));

/** claude's name for the bridge's tool: `mcp__<server>__<tool>`. */
const PERMISSION_PROMPT_TOOL = "mcp__ancientvoid__permission";

/**
 * T7.2: per session an MCP config (mode 0600) that starts the permission
 * bridge with a token bound to that session. The token lives in the file,
 * never on a command line. After a hub restart the file and its token stay
 * valid, so a claude turn that survived (ADR-0014) keeps asking the same way.
 *
 * EPIC-P112 T112.18: Datei-I/O über SecureFiles (infrastructure), nicht node:fs hier.
 */
export function createPermissionBridge(opts: {
  tokens: TokenVerwaltung;
  hubUrl: string;
  dir: string;
  files: SecureFiles;
}) {
  return async (sessionId: string): Promise<{ mcpConfigPath: string; toolName: string }> => {
    const label = `${BRIDGE_TOKEN_PREFIX}${sessionId}`;
    const path = join(opts.dir, `${sessionId}.mcp.json`);
    const known = opts.tokens.list().some((t) => t.label === label);
    const exists = await opts.files.exists(path);
    if (!(known && exists)) {
      opts.tokens.revoke(label);
      const { token } = opts.tokens.issue(label);
      await opts.files.mkdir(opts.dir, 0o700);
      const config = {
        mcpServers: {
          ancientvoid: {
            command: process.execPath,
            args: [BRIDGE_MAIN],
            env: { ANCIENTVOID_HUB_URL: opts.hubUrl, ANCIENTVOID_BRIDGE_TOKEN: token, ANCIENTVOID_SESSION_ID: sessionId },
          },
        },
      };
      await opts.files.writeFile(path, JSON.stringify(config, null, 2), 0o600);
      await opts.files.chmod(path, 0o600);
    }
    return { mcpConfigPath: path, toolName: PERMISSION_PROMPT_TOOL };
  };
}
