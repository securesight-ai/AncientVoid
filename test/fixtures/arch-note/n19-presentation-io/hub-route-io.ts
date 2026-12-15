// Beispiel N19 (T112.118): presentation macht I/O — Wertimport aus der I/O-Liste.
import { request as httpsRequest } from "node:https";

export function statusVon(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    httpsRequest(url, (res) => resolve(res.statusCode ?? 0)).on("error", reject);
  });
}
