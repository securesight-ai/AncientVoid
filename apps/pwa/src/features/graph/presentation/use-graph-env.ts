import { useEffect, useState } from "preact/hooks";

export const PHONE_MQ = "(max-width: 699px), (max-height: 699px)";

/** Farben, Bewegung und Format der Umgebung. */
export function useGraphEnv(motionAllowed: () => boolean) {
  const [colorsTick, setColorsTick] = useState(0);
  const [motionOn, setMotionOn] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches && motionAllowed());
  const [narrow, setNarrow] = useState(() => matchMedia(PHONE_MQ).matches);
  // Farben/Zoom zur Laufzeit aus CSS — kein Feature→app-Import (P101 T101.12).
  useEffect(() => {
    const bump = () => setColorsTick((t) => t + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key) bump();
    };
    window.addEventListener("storage", onStorage);
    const mo = new MutationObserver((records) => {
      if (records.some((r) => r.attributeName === "data-ctx-motion")) {
        setMotionOn(!matchMedia("(prefers-reduced-motion: reduce)").matches && motionAllowed());
      }
      // Theme, Akzent und UI-Zoom landen als Attribute/Inline-Styles am Wurzelelement.
      bump();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-ctx-motion", "style"] });
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => setMotionOn(!mq.matches && motionAllowed());
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("storage", onStorage);
      mo.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);

  useEffect(() => {
    const mq = matchMedia(PHONE_MQ);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  return { colorsTick, motionOn, narrow };
}
