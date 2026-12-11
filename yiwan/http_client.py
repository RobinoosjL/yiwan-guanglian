"""统一标准库 HTTP 客户端：含 SSRF 防护、域名白名单与 SSE 流式支持."""

from __future__ import annotations

import http.client
import ipaddress
import json
import socket
import ssl
import urllib.parse
import urllib.request
from typing import Any, Iterable, Iterator

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


class UnsafeUrlError(ValueError):
    """URL 协议不合法、未命中白名单或指向受限内网地址."""


class HttpRequestError(RuntimeError):
    """上游 HTTP 请求失败."""


def _is_blocked_ip(ip_str: str, *, allow_loopback: bool) -> bool:
    ip = ipaddress.ip_address(ip_str)
    if ip.is_link_local or ip.is_multicast or ip.is_unspecified or ip.is_reserved:
        return True
    if ip.is_loopback:
        return not allow_loopback
    if ip.is_private:
        return True
    return False


def validate_url(
    url: str,
    *,
    allowed_hosts: Iterable[str] | None = None,
    allow_loopback: bool = False,
) -> urllib.parse.ParseResult:
    """校验 URL 协议、域名白名单，并通过 DNS 解析拦截内网与云元数据 SSRF."""
    raw = str(url or "").strip()
    parsed = urllib.parse.urlparse(raw)
    if parsed.scheme not in ("http", "https"):
        raise UnsafeUrlError("仅支持 http 或 https 协议")
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise UnsafeUrlError("URL 缺少有效主机名")

    if allowed_hosts is not None:
        allowed_set = {h.lower() for h in allowed_hosts}
        if hostname not in allowed_set:
            raise UnsafeUrlError(f"主机名不在允许列表中: {hostname}")

    try:
        ip_direct = ipaddress.ip_address(hostname)
    except ValueError:
        ip_direct = None

    if ip_direct is not None:
        if _is_blocked_ip(str(ip_direct), allow_loopback=allow_loopback):
            raise UnsafeUrlError(f"禁止访问受限地址: {hostname}")
        return parsed

    if hostname in ("localhost", "localhost.localdomain"):
        if not allow_loopback:
            raise UnsafeUrlError(f"禁止访问本机回环地址: {hostname}")
        return parsed

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise HttpRequestError(f"域名解析失败 ({hostname}): {exc}") from exc

    if not infos:
        raise HttpRequestError(f"域名无有效解析记录: {hostname}")

    for info in infos:
        sockaddr = info[4]
        ip_str = str(sockaddr[0])
        if _is_blocked_ip(ip_str, allow_loopback=allow_loopback):
            raise UnsafeUrlError(f"目标域名 {hostname} 解析到受限地址 {ip_str}")

    return parsed


def fetch_text(
    url: str,
    *,
    allowed_hosts: Iterable[str] | None = None,
    allow_loopback: bool = False,
    referer: str | None = None,
    headers: dict[str, str] | None = None,
    encoding: str | None = None,
    timeout: float = 10.0,
    max_bytes: int = 8 * 1024 * 1024,
) -> tuple[str, str]:
    validate_url(url, allowed_hosts=allowed_hosts, allow_loopback=allow_loopback)
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if referer:
        req_headers["Referer"] = referer
    if headers:
        for k, v in headers.items():
            if k and v is not None:
                req_headers[str(k)] = str(v)

    req = urllib.request.Request(url, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read(max_bytes)
            date_hdr = resp.headers.get("Date", "")
    except Exception as exc:
        raise HttpRequestError(f"HTTP GET 失败: {exc}") from exc

    if encoding:
        return raw.decode(encoding, "replace"), date_hdr
    try:
        return raw.decode("utf-8"), date_hdr
    except UnicodeDecodeError:
        return raw.decode("gbk", "replace"), date_hdr


def fetch_bytes(
    url: str,
    *,
    allowed_hosts: Iterable[str] | None = None,
    allow_loopback: bool = False,
    referer: str | None = None,
    timeout: float = 12.0,
    max_bytes: int = 8 * 1024 * 1024,
) -> bytes:
    validate_url(url, allowed_hosts=allowed_hosts, allow_loopback=allow_loopback)
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if referer:
        req_headers["Referer"] = referer
    req = urllib.request.Request(url, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read(max_bytes)
    except Exception as exc:
        raise HttpRequestError(f"HTTP GET(bytes) 失败: {exc}") from exc


def post_json(
    url: str,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
    allow_loopback: bool = False,
    timeout: float = 15.0,
    max_bytes: int = 512 * 1024,
) -> tuple[int, str]:
    parsed = validate_url(url, allow_loopback=allow_loopback)
    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req_headers = {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": USER_AGENT,
        "Accept": "application/json, text/plain, */*",
    }
    if headers:
        for k, v in headers.items():
            if k and v is not None:
                req_headers[str(k)] = str(v)

    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"

    conn: http.client.HTTPConnection
    if parsed.scheme == "https":
        conn = http.client.HTTPSConnection(parsed.netloc, timeout=timeout, context=ssl.create_default_context())
    else:
        conn = http.client.HTTPConnection(parsed.netloc, timeout=timeout)

    try:
        conn.request("POST", path, body=body_bytes, headers=req_headers)
        resp = conn.getresponse()
        resp_body = resp.read(max_bytes).decode("utf-8", "replace")
        return resp.status, resp_body
    except Exception as exc:
        raise HttpRequestError(f"HTTP POST 失败: {exc}") from exc
    finally:
        conn.close()


def post_json_sse(
    url: str,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
    allow_loopback: bool = False,
    timeout: float = 60.0,
) -> Iterator[str]:
    """发起 POST JSON 请求并逐行流式产出文本行（用于 OpenAI 兼容 SSE）."""
    parsed = validate_url(url, allow_loopback=allow_loopback)
    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req_headers = {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": USER_AGENT,
        "Accept": "text/event-stream",
    }
    if headers:
        for k, v in headers.items():
            if k and v is not None:
                req_headers[str(k)] = str(v)

    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"

    conn: http.client.HTTPConnection
    if parsed.scheme == "https":
        conn = http.client.HTTPSConnection(parsed.netloc, timeout=timeout, context=ssl.create_default_context())
    else:
        conn = http.client.HTTPConnection(parsed.netloc, timeout=timeout)

    try:
        conn.request("POST", path, body=body_bytes, headers=req_headers)
        resp = conn.getresponse()
        if resp.status < 200 or resp.status >= 300:
            err_body = resp.read(32 * 1024).decode("utf-8", "replace")
            raise HttpRequestError(f"上游返回 HTTP {resp.status}: {err_body[:400]}")
        while True:
            raw_line = resp.readline()
            if not raw_line:
                break
            yield raw_line.decode("utf-8", "replace").rstrip("\r\n")
    except HttpRequestError:
        raise
    except Exception as exc:
        raise HttpRequestError(f"流式请求中断: {exc}") from exc
    finally:
        conn.close()
