/** EPIC-P106 T106.10: die web-push-Grenze — der echte Sender und die VAPID-Schlüssel. */
import { generateVAPIDKeys, sendNotification } from "web-push";
import type { PushSender, PushVapid } from "../application/ports.ts";

export const webPushSender: PushSender = async (sub, payload, vapid) => {
  const res = await sendNotification(sub, payload, { vapidDetails: vapid, TTL: 3600, urgency: "high", timeout: 10_000 });
  return { statusCode: res.statusCode };
};

export const webPushVapid: PushVapid = {
  generate: () => generateVAPIDKeys(),
};
