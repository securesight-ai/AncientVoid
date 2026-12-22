import { describe, expect, it, vi } from "vitest";

/** T112.121: GitHub-Token-Eingabe aus ConnectionsSettings — die Eingabe wird nur nach erfolgreichem
 * Speichern geleert (wie vorher). Hooks gestubbt wie modal.test.tsx. */
const setToken = vi.fn();
vi.mock("preact/hooks", () => ({
  useState: () => ["ghp_abcdefghij", setToken] as const,
}));

const { ForgeGithubGroup } = await import("../../../src/features/settings/presentation/ForgeGithubGroup.tsx");

type Node = { props?: Record<string, unknown> } | null | undefined | false | string;

function find(node: unknown, testid: string): { props: Record<string, unknown> } | null {
  if (!node || typeof node !== "object") return null;
  const n = node as { props?: Record<string, unknown> };
  if (n.props?.["data-testid"] === testid) return n as { props: Record<string, unknown> };
  const kids = n.props?.children as Node | Node[];
  for (const c of Array.isArray(kids) ? kids.flat(5) : [kids]) {
    const hit = find(c, testid);
    if (hit) return hit;
  }
  return null;
}

async function clickSave(result: boolean) {
  setToken.mockClear();
  const onSave = vi.fn(async (_token: string, onSaved: () => void) => (result && onSaved(), result));
  const tree = ForgeGithubGroup({ forgeGithub: { tokenFile: "/x", present: false }, busy: false, onSave });
  const save = find(tree, "forge-github-save");
  expect(save).not.toBeNull();
  await (save!.props.onClick as () => Promise<boolean>)();
  return onSave;
}

describe("ForgeGithubGroup", () => {
  it("leert die Eingabe nach erfolgreichem Speichern", async () => {
    const onSave = await clickSave(true);
    expect(onSave).toHaveBeenCalledWith("ghp_abcdefghij", expect.any(Function));
    expect(setToken).toHaveBeenCalledWith("");
  });

  it("behält die Eingabe, wenn das Speichern scheitert", async () => {
    await clickSave(false);
    expect(setToken).not.toHaveBeenCalled();
  });
});
