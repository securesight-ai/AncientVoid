import { describe, expect, it } from "vitest";
import { parseAnalyticsLog } from "../src/analytics.ts";

describe("P87 aider analytics-log", () => {
  it("sums prompt and completion tokens from message_send lines", () => {
    const text = [
      JSON.stringify({ event: "session_start", properties: {}, user_id: "u", time: 1 }),
      JSON.stringify({ event: "message_send", properties: { prompt_tokens: 120, completion_tokens: 40 }, user_id: "u", time: 2 }),
      JSON.stringify({ event: "message_send", properties: { prompt_tokens: 10, completion_tokens: 5 }, user_id: "u", time: 3 }),
      "not-json",
    ].join("\n");
    expect(parseAnalyticsLog(text)).toEqual({ input: 130, output: 45 });
  });

  it("returns null when no native token counts are present", () => {
    expect(parseAnalyticsLog("")).toBeNull();
    expect(parseAnalyticsLog(JSON.stringify({ event: "message_send", properties: { cost: 0.1 } }))).toBeNull();
  });
});
