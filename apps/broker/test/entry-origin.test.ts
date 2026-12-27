import { test, expect } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { entryHosts, entryReachable, readEntryOrigin } from "../src/entry-origin.ts";
import { freePort } from "./support.ts";

test("EPIC-P124 T124.3: the entry origin is what entry.conf says — or a named problem", async () => {
  const dir = await mkdtemp(join(tmpdir(), "av-entry-origin-"));
  const conf = (text: string) => writeFile(join(dir, "entry.conf"), text);
  try {
    expect(await readEntryOrigin(dir)).toBeNull();
    // One host with another port is a different origin and is enough.
    const port = await freePort();
    await conf(`AV_ENTRY_ORIGIN=https://hub.example.org:${port}\nAV_HUB_ORIGIN=https://hub.example.org\n`);
    expect(await readEntryOrigin(dir)).toEqual({ origin: `https://hub.example.org:${port}`, hubOrigin: "https://hub.example.org" });
    await conf("AV_ENTRY_ORIGIN=http://hub.example.org:8443\nAV_HUB_ORIGIN=https://hub.example.org\n");
    expect(await readEntryOrigin(dir)).toEqual({ problem: expect.stringContaining("HTTPS-Originen") });
    await conf("AV_ENTRY_ORIGIN=https://hub.example.org:8443\nAV_HUB_ORIGIN=https://hub.example.org:8443\n");
    expect(await readEntryOrigin(dir)).toEqual({ problem: expect.stringContaining("eigene Origin") });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("EPIC-P124: two networks — the lines pair by position, unequal lists are a named problem", async () => {
  const dir = await mkdtemp(join(tmpdir(), "av-entry-origin-"));
  const conf = (text: string) => writeFile(join(dir, "entry.conf"), text);
  try {
    await conf("AV_ENTRY_ORIGIN=https://a.ts.net:8444,https://a.nb.example:8444\nAV_HUB_ORIGIN=https://a.ts.net,https://a.nb.example:7443\n");
    expect(await readEntryOrigin(dir)).toEqual({ origin: "https://a.ts.net:8444", hubOrigin: "https://a.ts.net", also: [{ origin: "https://a.nb.example:8444", hubOrigin: "https://a.nb.example:7443" }] });
    await conf("AV_ENTRY_ORIGIN=https://a.ts.net:8444,https://a.nb.example:8444\nAV_HUB_ORIGIN=https://a.ts.net\n");
    expect(await readEntryOrigin(dir)).toEqual({ problem: expect.stringContaining("gleich viele") });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("ready means something accepts the connection at the origin — on any address of its name", async () => {
  const port = await freePort();
  expect(await entryReachable(`https://127.0.0.1:${port}`)).toBe(false);
  expect(await entryReachable("https://kein-name-loest-auf.invalid:8443", 50)).toBe(false);
  // A name usually resolves to an IPv6 and an IPv4 address; the entry service listens on each.
  const hosts = await entryHosts("localhost");
  expect(hosts.length).toBeGreaterThan(0);
  const listeners = hosts.map(() => createServer());
  await Promise.all(listeners.map((listener, i) => new Promise<void>((resolve) => listener.listen(port, hosts[i], resolve))));
  try {
    expect(await entryReachable(`https://localhost:${port}`)).toBe(true);
  } finally {
    await Promise.all(listeners.map((listener) => new Promise<void>((resolve) => listener.close(() => resolve()))));
  }
  expect(await entryReachable(`https://localhost:${port}`)).toBe(false);
});
