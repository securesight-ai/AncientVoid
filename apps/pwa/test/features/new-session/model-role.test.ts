import { expect, it } from "vitest";
import { modelRole } from "../../../src/features/new-session/domain/model-role.ts";

it("ordnet nur passende Modellnamen zu, keine Anbieter und keine anderen Varianten", () => {
  expect(modelRole("local/DeepSeek-R1:70b")).toBe("plan");
  expect(modelRole("qwen-3.8-flash")).toBe("code");
  expect(modelRole("Muse_Glimmer")).toBe("control");
  for (const id of ["deepseek/other", "qwen3.8", "qwen3.8-flashback", "other-muse-glimmer", ""]) {
    expect(modelRole(id)).toBeNull();
  }
});
