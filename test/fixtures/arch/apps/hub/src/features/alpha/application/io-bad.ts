import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

export const leak = () => readFileSync("x") + randomUUID();
export const net = () => fetch("http://example.test");
