/**
 * EPIC-P106 T106.73: die Netz-Näht des Push-Features (web-push). Bewusst hier und nicht in der
 * Anwendungs-Schicht: der Versand ist der einzige Ort, der `web-push` anfässt, Tests reichen eine
 * eigene Näht durch `PushPorts.sender`.
 */
import { sendNotification } from "web-push";
import type { PushSender } from "../application/ports.ts";

export const webPushSender: PushSender = async (sub, payload, vapid) => {
  const res = await sendNotification(sub, payload, { vapidDetails: vapid, TTL: 3600, urgency: "high", timeout: 10_000 });
  return { statusCode: res.statusCode };
};
