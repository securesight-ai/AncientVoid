import { expect, it, vi } from "vitest";

/** Sperre wie im Browser: einer hält sie, die anderen warten in Reihenfolge. */
function lockManager() {
  const queue: (() => unknown)[] = [];
  let held = false;
  const next = () => {
    held = queue.length > 0;
    queue.shift()?.();
  };
  return { release: next, request: (_name: string, run: () => unknown) => (queue.push(run), held || next(), new Promise(() => undefined)) };
}

async function screen(locks: ReturnType<typeof lockManager> | undefined) {
  vi.resetModules();
  const mod = await import("../../src/app/sound-leader.ts");
  const events = new EventTarget();
  mod.installSoundLeader(locks as never, events);
  return { speaks: mod.soundLeader, touch: () => events.dispatchEvent(new Event("pointerdown")) };
}

it("genau ein Bildschirm meldet, nach dem Schließen übernimmt der nächste bediente (AC-P128-16)", async () => {
  const locks = lockManager();
  const [a, b, c] = [await screen(locks), await screen(locks), await screen(locks)];
  const who = () => [a, b, c].map((s) => s.speaks());
  expect(who()).toEqual([false, false, false]);
  b.touch();
  b.touch();
  a.touch();
  expect(who()).toEqual([false, true, false]);
  locks.release();
  expect(a.speaks()).toBe(true);
  expect(c.speaks()).toBe(false);
});

it("ohne Web Locks bleibt der Ton wie bisher an", async () => {
  vi.stubGlobal("navigator", {});
  expect((await screen(undefined)).speaks()).toBe(true);
  vi.unstubAllGlobals();
});
