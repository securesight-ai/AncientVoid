/** The kinds of rules this broker acts on. */
import type { Service } from "./broker.ts";
import { httpService } from "./http-proxy.ts";
import { postgresService } from "./pg-proxy.ts";
import { sshService } from "./ssh.ts";
import { sudoService } from "./sudoers.ts";

export function services(): Service[] {
  return [httpService(), postgresService(), sshService(), sudoService()];
}
