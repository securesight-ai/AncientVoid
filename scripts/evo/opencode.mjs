import { ids, baseURL, apiKey } from "./catalog.mjs";
const models = Object.fromEntries(
  ids.map((id) => [
    id,
    {
      name: "Evo " + id,
      tool_call: true,
      limit: { context: 16384, output: 4096 },
    },
  ]),
);
const provider = {
  "av-evo": {
    npm: "@ai-sdk/openai-compatible",
    name: "AncientVoid Evo",
    options: { baseURL, apiKey },
    models,
  },
};
console.log(JSON.stringify({ provider }, null, 2));
