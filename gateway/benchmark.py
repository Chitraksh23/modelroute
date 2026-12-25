"""Run a reproducible local smoke test with real model weights."""

import os, time, json, statistics, concurrent.futures
import httpx

URL = os.getenv("MR_URL", "http://127.0.0.1:8765")


def main():
    with httpx.Client(
        base_url=URL,
        headers={"Authorization": "Bearer " + os.environ["MR_API_KEY"]},
        timeout=480,
    ) as client:

        def request(prompt, mode="exact", stream=False):
            result = client.post(
                "/v1/chat/completions",
                json={
                    "model": "auto",
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 24,
                    "cache_mode": mode,
                    "stream": stream,
                },
            )
            result.raise_for_status()
            if stream:
                assert (
                    "[DONE]" in result.text and "chat.completion.chunk" in result.text
                )
                return
            return result.json()["route"]

        for text in [
            "Name two fruits.",
            "Compare tea and coffee.",
            "Write a Python function to add two numbers.",
        ]:
            trace = request(text)
            print(trace, flush=True)
            assert trace["status"] == "ok"
        request("Explain rain.", "off", True)
        request("Name two flowers.", "semantic")
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            start = time.monotonic()
            traces = list(pool.map(request, ["Name two fruits."] * 16))
            elapsed = time.monotonic() - start
        assert all(t["status"] == "cached" for t in traces)
        print("16 warm exact hits, 4 clients, total seconds", round(elapsed, 3))


if __name__ == "__main__":
    main()
