import { useEffect, useState } from "preact/hooks";
import { basket } from "../application/basket.ts";
import type { FileFeedbackItem } from "../domain/feedback.ts";

export function useBasket(): FileFeedbackItem[] {
  const [, tick] = useState(0);
  useEffect(() => basket.subscribe(() => tick((n) => n + 1)), []);
  return basket.get();
}
