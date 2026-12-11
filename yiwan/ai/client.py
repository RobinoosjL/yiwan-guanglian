"""通用 OpenAI 兼容协议客户端：支持流式 SSE 补全与连通性测试."""

from __future__ import annotations

import json
import time
from typing import Any, Iterator

from ..http_client import post_json, post_json_sse


def _chat_endpoint(base_url: str) -> str:
    clean = str(base_url or "").strip().rstrip("/")
    if not clean:
        raise ValueError("请先配置 AI Base URL")
    if clean.endswith("/chat/completions"):
        return clean
    return f"{clean}/chat/completions"


def _auth_headers(api_key: str) -> dict[str, str]:
    headers: dict[str, str] = {}
    key = str(api_key or "").strip()
    if key:
        headers["Authorization"] = f"Bearer {key}"
    return headers


def parse_sse_delta(line: str) -> tuple[str | None, bool]:
    """解析单行 OpenAI SSE 帧，返回 (文本增量, 是否结束)."""
    stripped = line.strip()
    if not stripped or stripped.startswith(":"):
        return None, False
    if not stripped.startswith("data:"):
        return None, False
    payload = stripped[5:].strip()
    if payload == "[DONE]":
        return None, True
    try:
        doc = json.loads(payload)
    except json.JSONDecodeError:
        return None, False
    choices = doc.get("choices") or []
    if not choices:
        return None, False
    delta = choices[0].get("delta") or {}
    content = delta.get("content")
    if isinstance(content, str) and content:
        return content, False
    return None, False


def stream_chat_completion(
    *,
    base_url: str,
    api_key: str,
    model: str,
    messages: list[dict[str, str]],
    temperature: float = 0.3,
    max_tokens: int = 2048,
) -> Iterator[str]:
    url = _chat_endpoint(base_url)
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
    }
    for line in post_json_sse(
        url,
        payload,
        headers=_auth_headers(api_key),
        allow_loopback=True,
        timeout=90.0,
    ):
        chunk, done = parse_sse_delta(line)
        if chunk:
            yield chunk
        if done:
            break


def test_connection(*, base_url: str, api_key: str, model: str) -> dict[str, Any]:
    url = _chat_endpoint(base_url)
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "请回复OK"}],
        "max_tokens": 16,
        "temperature": 0.0,
        "stream": False,
    }
    t0 = time.perf_counter()
    status, body = post_json(
        url,
        payload,
        headers=_auth_headers(api_key),
        allow_loopback=True,
        timeout=20.0,
    )
    latency_ms = int((time.perf_counter() - t0) * 1000)
    if status < 200 or status >= 300:
        raise RuntimeError(f"模型接口返回 HTTP {status}: {body[:300]}")
    try:
        doc = json.loads(body)
        reply = (((doc.get("choices") or [{}])[0].get("message") or {}).get("content")) or "OK"
    except Exception:
        reply = body[:120]
    return {"ok": True, "latencyMs": latency_ms, "reply": str(reply).strip()}
