# ModelRoute

[Try the playground](https://chitraksh23.github.io/modelroute/#playground) · [Explore the dashboard](https://chitraksh23.github.io/modelroute/)

ModelRoute chooses a small language model for a prompt, streams the answer and records how the request was served. Use the browser demo independently or run the API on your laptop. Neither path needs a paid key, ChatGPT subscription or cloud GPU.

## A two-minute demo

1. Open **Overview** and switch between request volume, tokens and P95 latency. Filter by time, model and outcome. **Sample data** is synthetic.
2. In **Playground**, run a short prompt twice. Compare the first response with the cached result under **My requests**. Open a trace for the attempted models and token counts.
3. Choose **Code** and inspect the route before running. Try **Compare** to run two models sequentially. Save prompt versions to repeat experiments.
4. In **Routing**, change the length threshold, disable a model or change cache policy. Browser settings apply to the browser only.

The first generation downloads quantized ONNX weights from Hugging Face. Start with the smallest model. Use a recent desktop browser with WebAssembly SIMD, free memory and a stable connection. A download may take minutes. Small models can be inaccurate and output can stop at the selected token cap.

| API ID | Model | Approximate weights | Default rule |
|---|---|---:|---|
| swift | [SmolLM2 135M](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) | 137 MB | Short general prompts |
| core | [SmolLM2 360M](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct) | 365 MB | Analysis keywords or 160+ characters |
| code | [Qwen2.5 Coder](https://huggingface.co/onnx-community/Qwen2.5-Coder-0.5B-Instruct) | 639 MB | Programming keywords take priority |

Routing uses explicit rules over the last message. It does not predict answer quality. Optional semantic caching downloads [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2). Similar prompts can differ in meaning. Keep exact caching for numerical or sensitive work. Reference prices in the UI are hypothetical.

## Browser development

Use Node.js 24 and npm. Run the following from the repository root.

```sh
npm ci --ignore-scripts
npm run dev
```

Open the loopback address printed by Vite. This command builds and serves a preview. Rebuild after edits. The React/TypeScript client sends work to a module worker running Transformers.js and ONNX Runtime WebAssembly. The build copies the runtime locally and uses relative asset paths for GitHub Pages. Pushes to main run the Pages workflow. For a fork, select GitHub Actions in Settings → Pages.

## Local API

On Windows with Node 24 and Python 3.12 installed, double-click **Start ModelRoute.cmd**. Alternatively, run these commands in an activated Python 3.12 virtual environment.

```sh
npm ci --ignore-scripts
python -m pip install -r requirements.txt
python -m uvicorn gateway.app:app --host 127.0.0.1 --port 8765
```

Copy the temporary key printed at startup into the second terminal. This PowerShell example reads it without putting the value into command history.

```powershell
$env:MR_API_KEY = Read-Host 'Local key' -MaskInput
$headers = @{Authorization = "Bearer $env:MR_API_KEY"}
$body = @{model="auto"; messages=@(@{role="user";content="Name two fruits."});max_tokens=32} | ConvertTo-Json -Depth 5
Invoke-RestMethod http://127.0.0.1:8765/v1/chat/completions -Method Post -Headers $headers -ContentType application/json -Body $body
Invoke-WebRequest http://127.0.0.1:8765/v1/traces -Headers $headers -OutFile traces.json
```

Use PowerShell 7 for -MaskInput. Open **API setup → Import traces** to inspect the JSON locally. GitHub Pages serves static files only. It never needs your local key. The API and browser maintain separate model caches.

- [Interactive API docs](http://127.0.0.1:8765/docs) describe the OpenAI-style subset. Set stream to true for server-sent events, cache_mode to off, exact or semantic and fallback to false to disable retries. Maximum 256 new tokens and 1,536 input tokens including the chat template.
- GET /v1/models and /v1/traces use bearer authentication. The latter returns the newest 1,000 traces. GET /health and /metrics are public on loopback.
- FastAPI serializes inference through one persistent Node CPU worker. Failed generation can switch models before the first delta. Run one ASGI worker. This is a single-user gateway. Keep it on loopback.
- MR_API_KEY overrides the generated key. MR_RPM defaults to 30 and MR_TTL to 600 seconds. MR_DB selects the SQLite path. MR_MODELS points to an optional offline directory with model repositories arranged by owner/name.
- Browser prompt versions, preferences and trace history can persist in local storage. Clear site data on shared devices. The gateway stores trace metadata in SQLite or PostgreSQL. Cached responses may contain prompt content. Disable caching for private material. Model downloads reveal ordinary network information to the model host.

## Tests and measurements

```sh
npm test
python -m pytest -q
python -m gateway.benchmark
```

The first two commands run offline tests after installation. Gateway tests substitute a deterministic inference engine. The benchmark needs a fresh running gateway, MR_API_KEY in the client environment and all three models plus MiniLM. Allow for downloads and the rate limit.

One local CPU smoke run with weights already on disk took 1.80 s for swift, 3.27 s for core and 5.70 s for code, including model loading with a 24-token ceiling. Sixteen warm exact hits across four clients took 0.359 s total. These are single-run observations on different prompts, not quality measurements or service guarantees.

## Optional local monitoring

With Docker Compose, set MR_API_KEY, POSTGRES_PASSWORD and GRAFANA_PASSWORD to separate random alphanumeric values in an untracked .env file. Stop the standalone API first. Run `docker compose up --build`. The optional stack adds PostgreSQL, Valkey exact caching, [Prometheus](http://127.0.0.1:9090), [Grafana](http://127.0.0.1:3000) with a provisioned ModelRoute dashboard and [Jaeger](http://127.0.0.1:16686) for generation spans. Grafana uses the admin username. Run `docker compose down` to stop services and retain named volumes. This configuration has not been integration-tested locally.

Model weights are fetched on demand under their respective model licenses. No hosting or inference subscription is required. Device resources, connectivity, model availability and GitHub Pages usage limits still apply.
