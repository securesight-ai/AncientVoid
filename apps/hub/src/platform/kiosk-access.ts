import { kioskPlayerOperation } from "@ancientvoid/contracts";

export function kioskOperation(method: string, url: string) {
  if (method === "POST" && url === "/api/commands/plan") return "commands.plan";
  if (method === "POST" && url === "/api/stt") return "voice.transcribe";
  return kioskPlayerOperation(method, url);
}
