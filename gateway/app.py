"""Local OpenAI-style chat completions API. Start with one ASGI worker."""

import asyncio, hashlib, hmac, json, os, re, secrets, sqlite3, time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.responses import StreamingResponse, Response
from pydantic import BaseModel, Field
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from opentelemetry import trace

ROOT = Path(__file__).resolve().parents[1]
CAT = {m["id"]: m for m in json.loads((ROOT / "public/catalog.json").read_text())}
KEY = os.environ.get("MR_API_KEY") or secrets.token_urlsafe(24)
RPM = int(os.getenv("MR_RPM", "30"))
TTL = int(os.getenv("MR_TTL", "600"))
WINDOW = deque()
DB = os.getenv("DATABASE_URL")
KV = None
if os.getenv("REDIS_URL"):
    from redis import Redis

    KV = Redis.from_url(os.environ["REDIS_URL"], socket_timeout=2)
if os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT"):
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
tracer = trace.get_tracer("modelroute")
calls = Counter("mr_requests", "Chat requests", ["model", "status"])
latency = Histogram("mr_latency_seconds", "End to end request latency", ["model"])
cache = {}
lock = asyncio.Lock()
proc = None


def store(row=None):
    if DB:
        import psycopg

        con = psycopg.connect(DB, connect_timeout=3)
    else:
        con = sqlite3.connect(os.getenv("MR_DB", "modelroute.sqlite"))
    try:
        with con:
            con.execute(
                "CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, stamp DOUBLE PRECISION, payload TEXT)"
            )
            if row:
                placeholders = "%s,%s,%s" if DB else "?,?,?"
                con.execute(
                    "INSERT INTO requests VALUES (" + placeholders + ")",
                    (row["id"], row["time"], json.dumps(row)),
                )
            else:
                return [
                    json.loads(x[0])
                    for x in con.execute(
                        "SELECT payload FROM requests ORDER BY stamp DESC LIMIT 1000"
                    )
                ]
    finally:
        con.close()


async def stop_engine():
    global proc
    if proc and proc.returncode is None:
        proc.kill()
        await proc.wait()
    proc = None


async def engine(payload):
    global proc
    if not proc or proc.returncode is not None:
        proc = await asyncio.create_subprocess_exec(
            "node", str(ROOT / "gateway/engine.mjs"), stdin=-1, stdout=-1, limit=2**20
        )
    proc.stdin.write((json.dumps(payload) + "\n").encode())
    await proc.stdin.drain()
    while True:
        line = await proc.stdout.readline()
        if not line:
            raise RuntimeError("Inference process stopped")
        msg = json.loads(line)
        if "error" in msg:
            raise RuntimeError(msg["error"])
        yield msg
        if "done" in msg:
            return


@asynccontextmanager
async def lifecycle(app):
    await asyncio.to_thread(store)
    if "MR_API_KEY" not in os.environ:
        print("Temporary local key (set MR_API_KEY to override):", KEY, flush=True)
    yield
    await stop_engine()


app = FastAPI(title="ModelRoute", version="1.0", lifespan=lifecycle)


def auth(authorization: str = Header(default="")):
    if not hmac.compare_digest(authorization.encode(), ("Bearer " + KEY).encode()):
        raise HTTPException(401, "Provide a valid local bearer key")


class Message(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str = Field(min_length=1, max_length=5000)


class Request(BaseModel):
    model: Literal["auto", "swift", "core", "code"] = "auto"
    messages: list[Message] = Field(min_length=1, max_length=24)
    stream: bool = False
    max_tokens: int = Field(default=64, ge=1, le=256)
    cache_mode: Literal["off", "exact", "semantic"] = "exact"
    fallback: bool = True


def route(text, mode):
    if mode != "auto":
        return mode
    if re.search(
        r"\b(sql|code|debug|python|javascript|typescript|regex|function|html|css|implement|refactor|java|rust|bash|algorithm)\b|[{}]|=>",
        text,
        re.I,
    ):
        return "code"
    if len(text.strip()) >= 160 or re.search(
        r"\b(analy[sz]e|compare|detailed|summari[sz]e|reason|step by step|evaluate)\b",
        text,
        re.I,
    ):
        return "core"
    return "swift"


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), headers={"Content-Type": CONTENT_TYPE_LATEST})


@app.get("/v1/models", dependencies=[Depends(auth)])
def models():
    return {
        "object": "list",
        "data": [
            {"id": k, "object": "model", "owned_by": "local"} for k in ["auto", *CAT]
        ],
    }


@app.get("/v1/traces", dependencies=[Depends(auth)])
def traces():
    return store()


async def events(req, rid):
    start = time.monotonic()
    messages = [m.model_dump() for m in req.messages]
    prompt = req.messages[-1].content
    first = route(prompt, req.model)
    order = (
        list(dict.fromkeys([first, "core", "swift", "code"]))
        if req.fallback
        else [first]
    )
    key = hashlib.sha256(
        json.dumps([messages, first, req.max_tokens, req.fallback]).encode()
    ).hexdigest()
    status = "error"
    model = first
    used = "miss"
    answer = {}
    attempted = []
    sent = False
    async with lock:
        try:
            now = time.time()
            for k in list(cache):
                if cache[k]["expires"] < now:
                    del cache[k]
            hit = cache.get(key) if req.cache_mode != "off" else None
            if KV and not hit and req.cache_mode != "off":
                raw = await asyncio.to_thread(KV.get, "mr:" + key)
                if raw:
                    hit = json.loads(raw)
            vector = None
            if hit:
                used = "exact"
            if (
                not hit
                and req.cache_mode == "semantic"
                and len(messages) == 1
                and first != "code"
                and not re.search(r"\d", prompt)
            ):
                async with asyncio.timeout(180):
                    async for msg in engine({"embed": prompt}):
                        if "done" in msg:
                            vector = msg["done"]["vector"]
                best = 0.965
                for item in cache.values():
                    if item.get("vector") and item["policy"] == [
                        first,
                        req.max_tokens,
                        req.fallback,
                    ]:
                        score = sum(x * y for x, y in zip(vector, item["vector"]))
                        if score > best:
                            hit = item
                            best = score
                            used = "semantic"
            if hit:
                answer = hit["answer"]
                model = hit["model"]
                yield {"delta": answer["answer"], "model": model}
                status = "cached"
            else:
                for model in order:
                    attempted.append(model)
                    try:
                        with tracer.start_as_current_span(
                            "generate", attributes={"model": model, "request.id": rid}
                        ):
                            async with asyncio.timeout(300):
                                async for msg in engine(
                                    {
                                        "messages": messages,
                                        "repo": CAT[model]["repo"],
                                        "limit": req.max_tokens,
                                    }
                                ):
                                    if "delta" in msg:
                                        sent = True
                                        yield {"delta": msg["delta"], "model": model}
                                    if "done" in msg:
                                        answer = msg["done"]
                        if not answer:
                            raise RuntimeError("No result")
                        break
                    except Exception:
                        await stop_engine()
                        if sent or model == order[-1]:
                            raise
                status = "fallback" if first != model else "ok"
                if req.cache_mode != "off" and status == "ok":
                    item = {
                        "expires": time.time() + TTL,
                        "answer": answer,
                        "vector": vector,
                        "policy": [first, req.max_tokens, req.fallback],
                        "model": model,
                    }
                    if len(cache) >= 256:
                        cache.pop(next(iter(cache)))
                    cache[key] = item
                    if KV:
                        await asyncio.to_thread(
                            KV.setex, "mr:" + key, TTL, json.dumps(item)
                        )
        except (asyncio.CancelledError, GeneratorExit):
            await stop_engine()
            raise
        except Exception:
            await stop_engine()
            status = "error"
        finally:
            elapsed = time.monotonic() - start
            calls.labels(model, status).inc()
            latency.labels(model).observe(elapsed)
            row = {
                "id": rid,
                "time": round(time.time() * 1000),
                "model": model,
                "requested": first,
                "status": status,
                "ms": round(elapsed * 1000),
                "input": answer.get("input", 0),
                "output": answer.get("output", 0),
                "cache": used,
                "attempts": attempted,
            }
            await asyncio.to_thread(store, row)
        if status == "error":
            yield {
                "error": {
                    "message": "Inference failed. Check local model availability or reduce the prompt.",
                    "type": "gateway_error",
                }
            }
        else:
            yield {"final": answer, "trace": row, "model": model}


@app.post("/v1/chat/completions", dependencies=[Depends(auth)])
async def complete(req: Request):
    if (
        req.messages[-1].role != "user"
        or sum(len(m.content) for m in req.messages) > 5500
    ):
        raise HTTPException(
            422, "End with a user message and keep context under 5,500 characters"
        )
    now = time.monotonic()
    while WINDOW and WINDOW[0] <= now - 60:
        WINDOW.popleft()
    if len(WINDOW) >= RPM:
        raise HTTPException(
            429,
            "Local request budget exceeded",
            headers={"Retry-After": str(int(61 - now + WINDOW[0]))},
        )
    WINDOW.append(now)
    rid = "chatcmpl-" + secrets.token_hex(9)
    meta = {"id": rid, "created": int(time.time())}

    async def stream():
        async for event in events(req, rid):
            if "error" in event:
                obj = event
            else:
                final = "final" in event
                obj = {
                    **meta,
                    "object": "chat.completion.chunk",
                    "model": event["model"],
                    "choices": [
                        {
                            "index": 0,
                            "delta": {} if final else {"content": event["delta"]},
                            "finish_reason": (
                                "length"
                                if event["final"]["output"] >= req.max_tokens
                                else "stop"
                            )
                            if final
                            else None,
                        }
                    ],
                }
                if final:
                    obj["route"] = event["trace"]
            yield "data: " + json.dumps(obj) + "\n\n"
        yield "data: [DONE]\n\n"

    if req.stream:
        return StreamingResponse(
            stream(), media_type="text/event-stream", headers={"X-Request-ID": rid}
        )
    async for event in events(req, rid):
        if "error" in event:
            raise HTTPException(503, event["error"]["message"])
        if "final" in event:
            a = event["final"]
            return {
                **meta,
                "object": "chat.completion",
                "model": event["model"],
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": a["answer"]},
                        "finish_reason": "length"
                        if a["output"] >= req.max_tokens
                        else "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": a["input"],
                    "completion_tokens": a["output"],
                    "total_tokens": a["input"] + a["output"],
                },
                "route": event["trace"],
            }
