import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { defaultAttachmentsIo, registerLocalFileRoutes } from "../../../src/features/attachments/index.ts";

/** EPIC-P112 T112.124: die Routen lesen über das I/O ihrer Instanz, nicht über einen Modulzustand. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");

describe("attachments: I/O pro Instanz", () => {
  it("zwei Hubs liefern dieselbe Pfadanfrage über ihr eigenes I/O unterschiedlich aus", async () => {
    const make = async (bytes: Buffer) => {
      const app = Fastify();
      const io = {
        ...defaultAttachmentsIo(),
        realpath: async (p: string) => p,
        stat: async () => ({ isFile: () => true, size: bytes.length }),
        readFile: async () => bytes,
      };
      registerLocalFileRoutes(app, { projectRoots: ["/wurzel"], io });
      await app.ready();
      return app;
    };
    const mitBild = await make(PNG);
    const ohneBild = await make(Buffer.from("kein Bild, nur Text"));
    const ask = (app: Awaited<ReturnType<typeof make>>) => app.inject({ method: "POST", url: "/api/local-files/bytes", payload: { path: "/wurzel/x.png" } });
    expect((await ask(mitBild)).statusCode).toBe(200);
    expect((await ask(ohneBild)).statusCode).toBe(415);
    expect((await ask(mitBild)).statusCode).toBe(200);
    await mitBild.close();
    await ohneBild.close();
  });
});
