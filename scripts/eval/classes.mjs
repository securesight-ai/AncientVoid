import { URL } from "node:url";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { readCorpus } from "./corpus.mjs";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const taskId = z.string().regex(/^[a-z][a-z0-9-]+$/);
const CLASS_NAMES = ["klein", "mittel", "schwer"];
const schema = z.strictObject({
  version: z.literal(1),
  corpusHash: digest,
  klein: z.array(taskId).min(1),
  mittel: z.array(taskId).min(1),
  schwer: z.array(taskId).min(1),
});

/** P87: Klassen liegen neben dem Korpus, damit dessen Hash stabil bleibt. */
export function readClasses(file, corpus = readCorpus()) {
  const parsed = schema.parse(JSON.parse(readFileSync(file ?? new URL("classes.json", import.meta.url), "utf8")));
  if (parsed.corpusHash !== corpus.hash) throw new Error("P87 class file pins a different corpus hash");
  const byClass = Object.fromEntries(CLASS_NAMES.map((name) => [name, parsed[name]]));
  const seen = new Map();
  for (const name of CLASS_NAMES) {
    for (const id of byClass[name]) {
      if (seen.has(id)) throw new Error(`P87 task ${id} is in ${seen.get(id)} and ${name}`);
      seen.set(id, name);
    }
  }
  const known = new Map(corpus.tasks.map((task) => [task.id, task]));
  for (const id of seen.keys()) {
    if (!known.has(id)) throw new Error(`P87 class file names unknown task ${id}`);
  }
  const unclassified = corpus.tasks.filter((task) => !seen.has(task.id));
  for (const task of unclassified) {
    if (!task.negative && task.id !== "k7-verstaendnis") {
      throw new Error(`P87 task ${task.id} has no class`);
    }
  }
  return { corpusHash: parsed.corpusHash, byClass, of: Object.fromEntries(seen), unclassified: unclassified.map((task) => task.id) };
}
