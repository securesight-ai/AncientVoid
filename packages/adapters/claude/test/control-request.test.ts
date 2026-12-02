import { describe, expect, it } from "vitest";
import { controlResponseLine, permissionFromControl, usesDirectControl } from "../src/control-request.ts";

describe("P87 maki control_request", () => {
  it("detects maki and writes behavior directly in response", () => {
    expect(usesDirectControl("maki")).toBe(true);
    expect(usesDirectControl("/usr/bin/maki")).toBe(true);
    expect(usesDirectControl("claude")).toBe(false);
    expect(usesDirectControl("maki", "nested")).toBe(false);
    expect(usesDirectControl("claude", "direct")).toBe(true);
    const allow = JSON.parse(controlResponseLine("req-1", { behavior: "allow" }));
    expect(allow).toEqual({ type: "control_response", response: { request_id: "req-1", behavior: "allow" } });
    expect(allow.response.subtype).toBeUndefined();
    expect(JSON.parse(controlResponseLine("req-2", { behavior: "deny", message: "nein" })).response).toEqual({
      request_id: "req-2", behavior: "deny", message: "nein",
    });
  });

  it("reads request_id and tool from the stream-json control_request", () => {
    expect(permissionFromControl({
      type: "control_request",
      request_id: "abc",
      request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "pwd" } },
    })).toEqual({ requestId: "abc", toolName: "Bash", input: { command: "pwd" } });
    expect(permissionFromControl({ type: "control_request", request: {} })).toBeNull();
  });
});
