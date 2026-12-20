import { useEffect, useState } from "preact/hooks";
import { useFilesFrame } from "../application/frame-context.ts";
import type { FileFeedbackItem } from "../domain/feedback.ts";

export function useBasket(): FileFeedbackItem[] {
  const filesFrame = useFilesFrame();
  const [, tick] = useState(0);
  useEffect(() => filesFrame.basket.subscribe(() => tick((n) => n + 1)), []);
  return filesFrame.basket.get();
}
