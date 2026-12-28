import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "@ancientvoid/contracts";
import { parseCommand } from "../../../src/features/commands/domain/parse.ts";

/** EPIC-P128 T128.10: jeder Satz, den die App als Sprachbeispiel lehrt, muss in beiden Sprachen verstanden werden. */
const catalog = JSON.parse(readFileSync(new URL("../../../../../scripts/i18n-catalog/features.json", import.meta.url), "utf8")) as { entries: { key: string; de: string; en: string }[] };
const WANT: Record<string, string> = {
  "app.key_sessions_say": "sessions.show", "app.key_question_say": "question.next", "app.key_answer_say": "session.prompt", "app.key_new_say": "nav.open",
  "app.key_terminal_say": "nav.open", "app.key_notes_say": "nav.open", "app.key_list_say": "list.show", "app.key_desk_say": "desk.open",
  "app.key_tile_say": "tile.focus", "app.key_layout_say": "layout.next", "app.key_home_say": "nav.open",
};
const taught = catalog.entries.filter((e) => /^app\.key_\w+_say$/.test(e.key));

describe("gelehrte Sprachbeispiele", () => {
  it("kein Beispiel fehlt in der Erwartung und umgekehrt", () => {
    expect(taught.map((e) => e.key).sort()).toEqual(Object.keys(WANT).sort());
    for (const op of Object.values(WANT)) expect(op in COMMANDS, op).toBe(true);
  });
  it.each(taught.flatMap((e) => [[e.key, e.de], [e.key, e.en]] as const))("%s: „%s“", (key, phrase) => {
    const parsed = parseCommand(phrase);
    expect(parsed.kind === "intent" ? parsed.intent.op : parsed, phrase).toBe(WANT[key]);
  });
});
