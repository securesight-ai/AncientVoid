import type { ComposerClient, ComposerShell, ComposerStores } from "./ports.ts";

export type ComposerFrame = { shell: ComposerShell; createClient: () => ComposerClient; stores: ComposerStores };
