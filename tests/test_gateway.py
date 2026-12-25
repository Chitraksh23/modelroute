import pytest, os
from fastapi.testclient import TestClient
from gateway import app as api


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("MR_DB", str(tmp_path / "test.sqlite"))
    api.cache.clear()
    api.WINDOW.clear()

    async def fake(payload):
        if payload.get("embed"):
            yield {"done": {"vector": [1.0, 0.0]}}
            return
        if payload["repo"] == api.CAT["code"]["repo"]:
            raise RuntimeError("offline")
        yield {"delta": "hello"}
        yield {"done": {"answer": "hello", "input": 3, "output": 1}}

    monkeypatch.setattr(api, "engine", fake)
    with TestClient(api.app, headers={"Authorization": "Bearer " + api.KEY}) as c:
        yield c


path = "/v1/chat/completions"


def body(s="hi", **kwargs):
    return dict(messages=[{"role": "user", "content": s}], **kwargs)


def test_auth(client):
    assert (
        client.post(
            path, headers={"Authorization": "Bearer wrong"}, json=body()
        ).status_code
        == 401
    )
    assert len(client.get("/v1/models").json()["data"]) == 4
    assert client.post(path, json=body(max_tokens=500)).status_code == 422


def test_cache(client):
    assert client.post(path, json=body()).json()["route"]["status"] == "ok"
    assert client.post(path, json=body()).json()["route"]["cache"] == "exact"
    assert client.post(path, json=body(max_tokens=8)).json()["route"]["cache"] == "miss"
    assert "content" not in client.get("/v1/traces").text


def test_semantic(client):
    client.post(path, json=body("hello", cache_mode="semantic"))
    assert (
        client.post(path, json=body("hi", cache_mode="semantic")).json()["route"][
            "cache"
        ]
        == "semantic"
    )


def test_fallback(client):
    response = client.post(path, json=body("Write SQL")).json()
    assert response["route"]["attempts"] == ["code", "core"]
    assert response["route"]["status"] == "fallback"
    assert client.post(path, json=body("Write SQL", fallback=False)).status_code == 503


def test_stream(client):
    text = client.post(path, json=body(stream=True)).text
    assert "chat.completion.chunk" in text and text.endswith("[DONE]\n\n")
    assert "mr_requests_total" in client.get("/metrics").text


def test_limits(client, monkeypatch):
    monkeypatch.setattr(api, "RPM", 1)
    client.post(path, json=body())
    assert client.post(path, json=body()).status_code == 429
