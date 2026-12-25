import * as lib from "@huggingface/transformers";
import { runtime } from "../public/inference.mjs";
import { createInterface } from "node:readline";
const run = runtime(lib);
const send = (o) => process.stdout.write(JSON.stringify(o) + "\n");
for await (const line of createInterface({ input: process.stdin })) {
  try {
    send({ done: await run(JSON.parse(line), send) });
  } catch (e) {
    send({ error: e.message });
  }
}
