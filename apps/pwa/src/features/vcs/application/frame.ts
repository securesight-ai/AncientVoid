import type { VcsClient, VcsHashes } from "./ports.ts";

export type VcsFrame = { api: VcsClient; hashes: VcsHashes };
