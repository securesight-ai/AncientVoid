import { ALLOW_SECRETS_HEADER, SECRET_HELD, type SecretHold } from "@ancientvoid/contracts";

/** EPIC-P97 T97.3: asks the person whether a held message goes out anyway. */
type Ask = (held: SecretHold) => Promise<boolean>;
let ask: Ask | null = null;

export function onSecretHold(handler: Ask): () => void {
  ask = handler;
  return () => {
    if (ask === handler) ask = null;
  };
}

/** fetch that repeats a held request with "send anyway" — only after the person said so. */
export async function fetchHeld(path: string, init: RequestInit & { headers: Record<string, string> }): Promise<Response> {
  const res = await fetch(path, init);
  if (res.status !== 428 || !ask) return res;
  const body = (await res.clone().json().catch(() => null)) as ({ code?: string } & SecretHold) | null;
  if (body?.code !== SECRET_HELD || !(await ask({ path: body.path, names: body.names }))) return res;
  return fetch(path, { ...init, headers: { ...init.headers, [ALLOW_SECRETS_HEADER]: "1" } });
}
