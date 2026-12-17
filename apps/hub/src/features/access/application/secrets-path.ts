import { join, resolve } from "node:path";

/** Where the secrets file lives; hub and hubctl resolve it the same way. */
export function secretsFilePath(
  configured: string | undefined,
  env: NodeJS.ProcessEnv,
  home: string,
): string {
  if (configured) return resolve(configured.replace(/^~(?=[/\\]|$)/, home));
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "ancientvoid", "secrets.env");
}
