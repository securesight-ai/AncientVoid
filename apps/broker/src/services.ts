/** The kinds of rules this broker acts on. */
import type { Service } from "./broker.ts";
import { httpService } from "./http-proxy.ts";
import { sshService } from "./ssh.ts";

export function services(): Service[] {
  return [httpService(), sshService()];
}
