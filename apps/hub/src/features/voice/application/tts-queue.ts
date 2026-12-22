import { TTS_MAX_CONCURRENT, TTS_MAX_QUEUE_WAITING } from "@ancientvoid/contracts";

export class TtsQueueFullError extends Error {
  constructor() {
    super("TTS-Wartebereich voll");
  }
}

/**
 * EPIC-P75 (ADR-0097 §6): die Hivemind-Box teilt sich mit VoidWarden und dem
 * Telegram-Setup — der Hub serialisiert Synthesen (FIFO) statt sie zu stampeden.
 * Über den Wartebereich hinaus wird sofort 429, nichts wartet heimlich ewig.
 */
export class TtsQueue {
  private active = 0;
  private waiting: Array<() => void> = [];
  run<T>(job: () => Promise<T>): Promise<T> {
    if (this.active >= TTS_MAX_CONCURRENT && this.waiting.length >= TTS_MAX_QUEUE_WAITING) return Promise.reject(new TtsQueueFullError());
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.active += 1;
        job().then(resolve, reject).finally(() => {
          this.active -= 1;
          this.waiting.shift()?.();
        });
      };
      if (this.active < TTS_MAX_CONCURRENT) start();
      else this.waiting.push(start);
    });
  }
}
