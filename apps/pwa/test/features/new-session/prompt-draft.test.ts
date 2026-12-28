import { afterEach, expect, it, vi } from "vitest";
import { createPromptDraft } from "../../../src/features/new-session/presentation/StartPrompt.tsx";

afterEach(() => vi.useRealTimers());

it("bündelt Änderungen, verwirft den Timer nach Erfolg und erhält jüngere Eingaben", () => {
  vi.useFakeTimers();
  const writePrompt = vi.fn();
  const draft = createPromptDraft({ readLast: () => ({}), writeLast: vi.fn(), readPrompt: () => "", writePrompt });
  draft.edit("a");
  vi.advanceTimersByTime(390);
  draft.edit("ab");
  vi.advanceTimersByTime(399);
  expect(writePrompt).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(writePrompt).toHaveBeenCalledWith("ab");
  draft.edit("abc");
  draft.sent("abc");
  vi.advanceTimersByTime(500);
  expect(writePrompt.mock.calls).toEqual([["ab"], [""]]);
  draft.edit("neu");
  draft.sent("abc");
  draft.flush();
  expect(writePrompt).toHaveBeenLastCalledWith("neu");
});
