import { join, resolve } from "node:path";
import { accessIo } from "./io-defaults.ts";

/** Where the secrets file lives; hub and hubctl resolve it the same way. */
export function secretsFilePath(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
  home: string = accessIo().homedir(),
): string {
  if (configured) return resolve(configured.replace(/^~(?=[/\\]|$)/, home));
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "ancientvoid", "secrets.env");
}
