"""Webhook 告警推送模块（含 SSRF 校验与真实状态码返回）."""

from __future__ import annotations

from typing import Any

from .http_client import post_json, validate_url


def validate_webhook_url(url: str) -> None:
    if not str(url or "").strip():
        return
    validate_url(url, allow_loopback=False)


def send_webhook(url: str, title: str, content: str, secret: str = "") -> dict[str, Any]:
    clean_url = str(url or "").strip()
    if not clean_url:
        raise ValueError("Webhook URL 不能为空")
    payload: dict[str, Any] = {
        "msgtype": "text",
        "title": title,
        "text": {"content": f"{title}\n{content}"},
        "content": content,
    }
    headers: dict[str, str] = {}
    if secret:
        headers["X-Yiwan-Secret"] = secret
    status, body = post_json(clean_url, payload, headers=headers, allow_loopback=False, timeout=10.0)
    if status < 200 or status >= 300:
        raise RuntimeError(f"Webhook 返回 HTTP {status}: {body[:300]}")
    return {"ok": True, "statusCode": status, "body": body[:300]}
