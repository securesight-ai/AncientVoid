import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("service unit (EPIC-P97, BUG-0326)", () => {
  it("keeps the allowed account's way to the socket when systemd re-applies the directory mode", async () => {
    const unit = await readFile(join(import.meta.dirname, "../install/ancientvoid-broker.service"), "utf8");
    const mode = Number.parseInt(/^RuntimeDirectoryMode=([0-7]+)$/m.exec(unit)![1]!, 8);
    expect(unit).toContain("setfacl -m u:@UID@:x");
    // The group bits are the access list's mask: without x the entry has no effect.
    expect(mode & 0o010).toBe(0o010);
    expect(mode & 0o007).toBe(0);
  });
});

describe("password check of the entry origin (ADR-0170)", () => {
  const unit = (name: string) => readFile(join(import.meta.dirname, "../install", name), "utf8");
  it("lets only the service's account ask, and one question at a time", async () => {
    const socket = await unit("ancientvoid-unlock.socket");
    for (const line of ["SocketUser=av-broker", "SocketMode=0600", "Accept=yes", "MaxConnections=1", "ListenStream=/run/ancientvoid-unlock.sock"]) expect(socket).toContain(`${line}\n`);
  });
  it("keeps the entry service itself without any way to root", async () => {
    const service = await unit("ancientvoid-enrollment.service");
    for (const line of ["User=av-broker", "NoNewPrivileges=yes", "CapabilityBoundingSet="]) expect(service).toContain(`${line}\n`);
  });
});
