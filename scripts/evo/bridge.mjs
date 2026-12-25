import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { json } from "node:stream/consumers";
import { ids, apiKey } from "./catalog.mjs";

const remote =
  "curl -q -sSNi --max-time 1100 --unix-socket $XDG_RUNTIME_DIR/ancientvoid-models/api.sock --data-binary @- http://localhost/";
createServer(async (req, res) => {
  if (
    req.headers.origin ||
    req.headers.host !== "127.0.0.1:18340" ||
    req.headers.authorization !== "Bearer " + apiKey
  )
    return res.writeHead(403).end();
  if (req.url === "/v1/models")
    return res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        object: "list",
        data: ids.map((id) => ({ id, object: "model" })),
      }),
    );
  const warm = req.url === "/v1/warm";
  if (req.method !== "POST" || (!warm && req.url !== "/v1/chat/completions"))
    return res.writeHead(404).end();
  let child;
  try {
    const body = await json(req);
    if (!ids.includes(body.model)) return res.writeHead(400).end();
    child = spawn("/usr/local/bin/av-zugang", ["ssh", "evo", warm ? remote + "warm" : remote], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    const done = once(child, "close").catch(() => [1]);
    child.stdin.on("error", () => child.kill());
    child.stdin.end(JSON.stringify(body));
    res.on("close", () => child.kill());
    // curl removes chunk framing. Forward only status and media type.
    async function* chunks() {
      let pending = Buffer.alloc(0);
      for await (const part of child.stdout) {
        if (res.headersSent) {
          yield part;
          continue;
        }
        pending = Buffer.concat([pending, part]);
        const pos = pending.indexOf("\r\n\r\n");
        if (pos < 0) {
          if (pending.length > 8192) throw Error();
          continue;
        }
        const head = pending.subarray(0, pos).toString();
        const status = Number(head.match(/^HTTP\/1\.1 (\d+)/)?.[1]);
        res.writeHead(status, {
          "content-type":
            head.match(/^content-type: ([^\r\n]+)/im)?.[1] ??
            "application/json",
        });
        yield pending.subarray(pos + 4);
      }
      if ((await done)[0] !== 0 || !res.headersSent) throw Error();
    }
    for await (const chunk of chunks())
      if (!res.write(chunk)) await once(res, "drain");
    res.end();
  } catch {
    if (res.headersSent) res.destroy();
    else
      res.writeHead(502, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          error: { message: "Evo: über den Vermittler nicht erreichbar (SSH-Zugang evo und Pool-Dienst auf dem Evo prüfen)." },
        }),
      );
  } finally {
    child?.kill();
  }
}).listen(18340, "127.0.0.1");
