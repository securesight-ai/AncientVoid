import { describe, it, expect } from "vitest";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import type { Ack } from "@ancientvoid/contracts";
import { createAdapter } from "../src/index.ts";
import { fakeStreamingClaude } from "./adapter.support.ts";

/**
 * BUG-0488 — „Alles erlauben“ im laufenden Prozess, live belegt an Claude Code 2.1.353 (27.12.2026):
 * `set_permission_mode bypassPermissions` gelingt nur in einem Prozess, der mit
 * `--allow-dangerously-skip-permissions` startete — sonst antwortet die CLI `bypass_not_launched`.
 * Der Schalter setzt keinen Modus und nimmt keine Prüfung vor: `init` meldet den gewählten Modus, und ein
 * Werkzeug ohne Freigabe wird weiter nicht ausgeführt. Ein CLI, das ihn nicht kennt, bricht bei ihm ab.
 */
describe("claude adapter — „Alles erlauben“ im laufenden Prozess (BUG-0488)", () => {
  const EINWILLIGUNG = "--allow-dangerously-skip-permissions";
  const ABGELEHNT = "Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions";
  const NATIVE = "d154ee1b-0000-4000-8000-000000000002";
  const modeOf = (cmd: string[]) => cmd[cmd.indexOf("--permission-mode") + 1];

  /** Ein Adapter mit seinem laufenden Prozess und den Befehlen aller Prozesse. */
  const aufsetzen = async (config?: Readonly<Record<string, unknown>>, mode?: string) => {
    const cmds: string[][] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        cmds.push(cmd);
        return proc;
      },
    });
    const adapter = createAdapter(config);
    const handle = (await adapter.start({ adapter: "claude", project: "/tmp", prompt: "los", ...(mode ? { args: { permissionMode: mode } } : {}) }, ctx))!;
    /** Der laufende Prozess endet, der nächste Zug startet einen neuen. */
    const naechster = async () => {
      proc.exitWith(0);
      await proc.exited();
      await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
    };
    return { adapter, handle, ctx, cmds, proc, naechster };
  };

  /** `configure` am laufenden Prozess; die CLI bestätigt den Steuerbefehl oder lehnt ihn mit `bypass_not_launched` ab. */
  const wechsel = async (auf: Awaited<ReturnType<typeof aufsetzen>>, permissionMode: string, abgelehnt = false): Promise<Ack> => {
    const { adapter, handle, ctx, proc } = auf;
    const configure = adapter.steer(handle, { kind: "configure", permissionMode }, ctx);
    const request = JSON.parse(proc.writes.at(-1) ?? "null");
    expect(request).toMatchObject({ type: "control_request", request: { subtype: "set_permission_mode", mode: permissionMode } });
    proc.pushLines(
      `${JSON.stringify({
        type: "control_response",
        response: abgelehnt
          ? { subtype: "error", request_id: request.request_id, error: ABGELEHNT, error_code: "bypass_not_launched" }
          : { subtype: "success", request_id: request.request_id, response: { mode: permissionMode } },
      })}\n`,
    );
    return configure;
  };

  it("jeder steuerbare Prozess startet mit der Einwilligung — der erste wie jeder spätere", async () => {
    const { cmds, naechster } = await aufsetzen();
    expect(cmds[0]).toContain(EINWILLIGUNG);
    await naechster();
    expect(cmds[1]).toContain(EINWILLIGUNG);
  });

  it("ein CLI unter anderem Namen kennt den Schalter nicht und startet ohne; ein Claude in einem anderen Ordner mit", async () => {
    expect((await aufsetzen({ command: "maki" })).cmds[0]).not.toContain(EINWILLIGUNG);
    expect((await aufsetzen({ command: "/opt/paket/bin/claude" })).cmds[0]).toContain(EINWILLIGUNG);
  });

  it("der Einmalzug hat keinen Steuerkanal und startet ohne die Einwilligung", async () => {
    const cmds: string[][] = [];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        cmds.push(cmd);
        return fakeStreamingClaude();
      },
    });
    const args = { resumeSessionId: NATIVE, turnModel: "claude-opus", oneTurn: true };
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "Frage", model: "claude-sonnet-5", args }, ctx);
    expect(cmds[0]).toEqual(expect.arrayContaining(["--resume", NATIVE, "--model", "claude-opus"]));
    expect(cmds[0]).not.toContain(EINWILLIGUNG);
  });

  it("„Alles erlauben“ geht an den laufenden Prozess und gilt dort wie beim nächsten Start", async () => {
    const auf = await aufsetzen(undefined, "plan");
    expect(await wechsel(auf, "bypassPermissions")).toEqual({ ok: true });
    await auf.naechster();
    expect(modeOf(auf.cmds[1]!)).toBe("bypassPermissions");
  });

  it("lehnt der Prozess den Wechsel ab, bleibt es beim alten Modus — kein stilles Umstellen", async () => {
    const auf = await aufsetzen(undefined, "plan");
    expect(await wechsel(auf, "bypassPermissions", true)).toEqual({ ok: false, detail: ABGELEHNT });
    await auf.naechster();
    expect(modeOf(auf.cmds[1]!)).toBe("plan");
  });
});
