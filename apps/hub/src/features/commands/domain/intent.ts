/** Was ein Satz meint, noch ohne aufgelöstes Ziel. */
export interface Intent {
  op: string;
  slots: Partial<Record<"session" | "project" | "host" | "adapter" | "text" | "amount" | "page" | "filter" | "field" | "transform" | "action" | "on" | "tile", string>>;
}
