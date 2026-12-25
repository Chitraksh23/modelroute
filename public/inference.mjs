let active, current, embedder;
export function runtime({ pipeline, TextStreamer, env }, root) {
  env.backends.onnx.wasm.numThreads = 1;
  if (root) {
    env.allowLocalModels = false;
    env.backends.onnx.wasm.wasmPaths = root;
  } else if (process.env.MR_MODELS) {
    env.localModelPath = process.env.MR_MODELS + "/";
    env.allowRemoteModels = false;
  }
  return async function run({ repo, messages, limit, embed }, emit) {
    const progress_callback = (p) => {
      if (p.status === "progress" && p.file.endsWith("onnx"))
        emit({ progress: Math.round(p.progress) });
    };
    if (embed) {
      embedder ??= await pipeline(
        "feature-extraction",
        "Xenova/all-MiniLM-L6-v2",
        { device: root ? "wasm" : "cpu", dtype: "q8", progress_callback },
      );
      return {
        vector: (
          await embedder(embed, { pooling: "mean", normalize: true })
        ).tolist()[0],
      };
    }
    if (current !== repo || !active) {
      if (active) await active.dispose();
      active = null;
      active = await pipeline("text-generation", repo, {
        device: root ? "wasm" : "cpu",
        dtype: "q8",
        progress_callback,
      });
      current = repo;
    }
    const t = active.tokenizer;
    const inputs = t.apply_chat_template(messages, {
      add_generation_prompt: true,
      tokenize: true,
      return_tensor: false,
    });
    if (inputs.length > 1536)
      throw Error("Prompt exceeds the 1,536-token limit.");
    let output = 0;
    const streamer = new TextStreamer(t, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (delta) => emit({ delta }),
      token_callback_function: () => output++,
    });
    const result = await active(messages, {
      streamer,
      max_new_tokens: limit,
      do_sample: false,
    });
    const answer = result[0].generated_text.at(-1).content.trim();
    if (!answer) throw Error("Empty model response");
    return { answer, input: inputs.length, output };
  };
}
