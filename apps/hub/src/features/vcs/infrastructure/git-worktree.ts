import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function isGitWorkTree(root: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", root, "rev-parse", "--is-inside-work-tree"], {
      timeout: 5_000,
      maxBuffer: 64 * 1024,
    });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}
