/** Local facade — one features-isoliert edge for composer. */
export { Composer } from "../composer/Composer.tsx";
export {
  leseVerlauf,
  verlaufAuffrischen,
  verlaufErweitern,
} from "../composer/prompt-history-store.ts";
export type { SlashCommand } from "../composer/slash.ts";
