export const models = new Map([
  [
    "gemma-4-12b",
    {
      context: 16384,
      limit: 14,
      port: 18341,
      seconds: 6,
      path: "/srv/securesight.ai/securesight.ai/custom-rag/data/models/llm/gemma-4-12B-it-qat-UD-Q4_K_XL.gguf",
    },
  ],
  [
    "ministral-3-14b",
    {
      context: 16384,
      limit: 17,
      port: 18342,
      seconds: 8,
      path: "/srv/android/models/aria/aria-ministral3-14b-Q5_K_M.gguf",
    },
  ],
  [
    "qwen4-35b",
    {
      context: 16384,
      limit: 41,
      port: 18343,
      seconds: 11,
      path: "/srv/android/models/unsloth/Qwen4-35B-A3B-GGUF/UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf",
    },
  ],
  [
    "muse-glimmer-1.5-30b-uncensored",
    {
      context: 16384,
      limit: 24,
      port: 18344,
      seconds: 15,
      path: "/srv/android/models/AtomicChat/Muse-Glimmer-1.5-30B-Uncensored-Q4_K_M.gguf",
      sha256:
        "8550cacbb313e343263de526873a3b2300da712b92e7600be4e3b1301c7381a3",
    },
  ],
  [
    "inkling-2-mini",
    {
      context: 16384,
      limit: 22,
      port: 18345,
      seconds: 11,
      path: "/srv/android/models/unsloth/Inkling-2-Mini-GGUF/Inkling-2-Mini-UD-Q4_K_M.gguf",
      sha256:
        "78fcedcf93c5d1bfe83e225513b71392bb52259be0eaa5f8899c856a2e5834ae",
    },
  ],
  [
    "nemochonk-nano-95b-a7b",
    {
      context: 16384,
      limit: 60,
      port: 18346,
      path: "/srv/android/models/unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF/UD-Q4_K_XL/NemoChonk-Nano-95B-A7B-Preview-UD-Q4_K_XL-00001-of-00002.gguf",
      seconds: 49,
    },
  ],
]);
export const ids = [...models.keys()];
export const baseURL = "http://127.0.0.1:18340/v1";
export const apiKey = "ancientvoid-local";
