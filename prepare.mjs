import { copyFileSync, mkdirSync } from "node:fs";
const lib = "node_modules/@huggingface/transformers/";
mkdirSync("dist/runtime", { recursive: true });
for (const name of [
  "transformers.min.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
])
  copyFileSync(lib + "dist/" + name, "dist/runtime/" + name);
copyFileSync(lib + "LICENSE", "dist/runtime/transformers.LICENSE.txt");
