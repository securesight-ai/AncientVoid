import { z } from "zod";

const safeUrl = z.string().url().refine((value) => {
  const url = URL.parse(value);
  if (!url) return false;
  return !url.username && !url.password && !url.search && !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
});

export const reportServices = z.array(z.strictObject({
  owner: z.string().min(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  kind: z.enum(["artex", "strix"]),
  statusUrl: safeUrl,
  reportsUrl: safeUrl,
})).refine((items) => new Set(items.map((s) => JSON.stringify([s.owner, s.id]))).size === items.length).default([]);
