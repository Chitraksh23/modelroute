import * as lib from "./runtime/transformers.min.js";
import { runtime } from "./inference.mjs";
const run = runtime(lib, new URL("./runtime/", import.meta.url).href);
onmessage = async ({ data }) => {
  try {
    postMessage({ done: await run(data, (x) => postMessage(x)) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
