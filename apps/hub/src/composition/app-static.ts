/**
 * Composition: PWA-Auslieferung (aus app.ts gelöst, EPIC-P106 T106.67).
 */
import type { LiveDeps } from "./app-deps.ts";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const HASHED_ASSET = /[\\/]assets[\\/][^\\/]+-[A-Za-z0-9_-]{8}\.(?:js|css|woff2?|ttf)$/;

export async function registerStatic(app: FastifyInstance, deps: LiveDeps): Promise<void> {
  if (deps.pwaDir) {
    const resolvedPwaDir = resolve(deps.pwaDir);
    if (existsSync(resolvedPwaDir)) {
      await app.register(fastifyStatic, {
        root: resolvedPwaDir,
        prefix: "/",
        decorateReply: true,
        setHeaders: (res, path) => {
          // Vite schreibt den Inhalts-Hash in den Namen: diese Datei ändert sich nie. Alles
          // andere (index.html, sw.js, Manifest) bleibt bei „jedes Mal nachfragen“.
          if (HASHED_ASSET.test(path)) res.header("cache-control", "public, max-age=31536000, immutable");
        },
      });
      app.setNotFoundHandler(async (req, reply) => {
        if (req.url.startsWith("/api/")) {
          return reply.code(404).send({ error: "not found" });
        }
        // sim/P0036: Eine Datei eines älteren Builds ist weg. Als index.html (200, text/html) scheiterte der
        // Modul-Import mit einem irreführenden Fehler, und der Service Worker legte die Seite unter der Asset-Adresse ab.
        if (req.url.startsWith("/assets/")) {
          return reply.code(404).type("text/plain").send("not found");
        }
        return reply.sendFile("index.html");
      });
    } else {
      // BUG-0009: this used to fail silently — configured but resolved to
      // a directory that doesn't exist (e.g. a relative pwaDir combined
      // with a different CWD than whoever wrote the config assumed), and
      // every non-/api/ request just got a bare 404 with no clue why.
      app.log.warn(
        `pwaDir "${deps.pwaDir}" resolved to "${resolvedPwaDir}", which does not exist — ` +
          "the PWA will not be served (only /api/* routes are registered). " +
          "Check hub.config.json's pwaDir is relative to the directory main.ts is run from.",
      );
    }
  }

}
