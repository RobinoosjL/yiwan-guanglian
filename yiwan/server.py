"""亿万光联本地 HTTP 服务：REST API、AI SSE 流式输出与安全静态托管."""

from __future__ import annotations

import json
import os
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from . import APP_NAME, APP_VERSION
from .ai import client as ai_client
from .ai.context import build_market_context
from .config import config_store
from .http_client import HttpRequestError, UnsafeUrlError, fetch_bytes, fetch_text, post_json, validate_url
from .market import service as market_service
from .market.models import normalize_symbol
from .paths import web_dir
from .storage import StateStore
from .strategy.engine import evaluate_rules
from .webhook import send_webhook, validate_webhook_url

MAX_BODY_BYTES = 1 * 1024 * 1024
PROXY_ALLOWED_HOSTS = frozenset(
    {
        "qt.gtimg.cn",
        "ifzq.gtimg.cn",
        "smartbox.gtimg.cn",
        "hq.sinajs.cn",
        "finance.sina.com.cn",
        "push2.eastmoney.com",
        "push2his.eastmoney.com",
        "searchapi.eastmoney.com",
        "finance.pae.baidu.com",
        "gushitong.baidu.com",
        "api.mairui.club",
        "api1.mairui.club",
    }
)

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm",
}


class YiwanHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(
        self,
        server_address: tuple[str, int],
        store: StateStore,
        static_root: Path | None = None,
    ) -> None:
        self.store = store
        self.static_root = (static_root or web_dir()).resolve()
        super().__init__(server_address, YiwanHandler)


class _BodyTooLargeError(Exception):
    pass


class _BadRequestError(ValueError):
    pass


def _is_loopback_origin(origin: str) -> bool:
    parsed = urllib.parse.urlparse(origin)
    if parsed.scheme not in ("http", "https"):
        return False
    return (parsed.hostname or "").lower() in ("127.0.0.1", "localhost", "::1")


def _is_loopback_host(host: str) -> bool:
    raw = host.strip().lower()
    if raw.startswith("[::1]"):
        return True
    hostname = raw.split(":", 1)[0]
    return hostname in ("127.0.0.1", "localhost")


class YiwanHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: YiwanHTTPServer  # type: ignore[assignment]

    def log_message(self, fmt: str, *args: Any) -> None:
        if os.environ.get("YIWAN_VERBOSE"):
            super().log_message(fmt, *args)

    def _send_json(self, obj: Any, status: int = 200) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def _send_empty(self, status: int = 204) -> None:
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def _check_origin(self) -> bool:
        origin = (self.headers.get("Origin") or "").strip()
        if origin:
            return _is_loopback_origin(origin)
        host = (self.headers.get("Host") or "").strip()
        return _is_loopback_host(host) if host else True

    def _read_json_body(self) -> dict[str, Any]:
        raw_len = self.headers.get("Content-Length")
        try:
            length = int(raw_len or "0")
        except ValueError as exc:
            raise _BadRequestError("非法 Content-Length") from exc
        if length < 0 or length > MAX_BODY_BYTES:
            raise _BodyTooLargeError("请求体超过 1 MB 上限")
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            raise _BadRequestError(f"JSON 解析失败: {exc}") from exc
        if not isinstance(data, dict):
            raise _BadRequestError("请求体必须为 JSON 对象")
        return data

    def _route_path(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urllib.parse.urlparse(self.path)
        return parsed.path, urllib.parse.parse_qs(parsed.query)

    # ---- GET ----
    def do_GET(self) -> None:
        path, qs = self._route_path()
        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
            return
        self._serve_static(path)

    def _handle_api_get(self, path: str, qs: dict[str, list[str]]) -> None:
        store = self.server.store
        try:
            if path == "/api/health":
                self._send_json(
                    {
                        "status": "ok",
                        "appName": APP_NAME,
                        "version": APP_VERSION,
                        "port": self.server.server_address[1],
                    }
                )
                return

            if path == "/api/state":
                self._send_json(
                    {
                        "appName": APP_NAME,
                        "version": APP_VERSION,
                        "watchlist": store.get_watchlist(),
                        "strategies": store.list_strategies(),
                        "sources": store.list_sources(mask_tokens=True),
                        "webhook": store.get_webhook(mask=True),
                        "aiConfig": store.get_ai_config(mask=True),
                        "alerts": store.list_alerts(limit=100),
                    }
                )
                return

            if path == "/api/market/search":
                q = (qs.get("q") or [""])[0].strip()
                if not q:
                    self._send_json({"error": "搜索关键词不能为空"}, 400)
                    return
                source_id = (qs.get("sourceId") or [None])[0]
                items = market_service.search_stocks(q, source_id=source_id)
                self._send_json({"items": items})
                return

            if path == "/api/market/intraday":
                symbol = (qs.get("symbol") or [""])[0].strip()
                if not symbol:
                    self._send_json({"error": "缺少 symbol 参数"}, 400)
                    return
                source_id = (qs.get("sourceId") or [None])[0]
                used, bars = market_service.get_intraday_bars(symbol, store.list_sources(), source_id)
                self._send_json({"sourceUsed": used, "items": bars})
                return

            if path == "/api/market/history":
                symbol = (qs.get("symbol") or [""])[0].strip()
                if not symbol:
                    self._send_json({"error": "缺少 symbol 参数"}, 400)
                    return
                days = int((qs.get("days") or ["5"])[0])
                source_id = (qs.get("sourceId") or [None])[0]
                used, bars = market_service.get_history_bars(symbol, days, store.list_sources(), source_id)
                self._send_json({"sourceUsed": used, "items": bars})
                return

            if path == "/api/alerts":
                limit = int((qs.get("limit") or ["100"])[0])
                self._send_json({"items": store.list_alerts(limit=limit)})
                return

            if path == "/api/sources":
                self._send_json({"items": store.list_sources(mask_tokens=True)})
                return

            if path == "/api/ai/sessions":
                symbol = (qs.get("symbol") or [None])[0]
                self._send_json({"items": store.list_ai_sessions(symbol=symbol)})
                return

            if path.startswith("/api/ai/sessions/"):
                sid = path.split("/api/ai/sessions/", 1)[1].strip("/")
                result = store.get_ai_session(sid)
                if result is None:
                    self._send_json({"error": "会话不存在"}, 404)
                    return
                session, messages = result
                self._send_json({"session": session, "messages": messages})
                return

            self._send_json({"error": "接口不存在"}, 404)
        except (ValueError, UnsafeUrlError) as exc:
            self._send_json({"error": str(exc)}, 400)
        except (HttpRequestError, RuntimeError) as exc:
            self._send_json({"error": str(exc)}, 502)
        except Exception as exc:
            self._send_json({"error": f"服务器内部错误: {exc}"}, 500)

    # ---- POST ----
    def do_POST(self) -> None:
        if not self._check_origin():
            self._send_json({"error": "禁止跨源写请求"}, 403)
            return
        path, _ = self._route_path()
        store = self.server.store
        try:
            body = self._read_json_body()

            if path == "/__invoke":
                self._handle_tauri_invoke(body)
                return

            if path == "/api/market/snapshots":
                symbols = body.get("symbols") or []
                if not isinstance(symbols, list):
                    raise _BadRequestError("symbols 必须为数组")
                source_id = body.get("sourceId")
                used, fallback, items = market_service.get_snapshots(
                    symbols, store.list_sources(), preferred_source_id=source_id
                )
                self._send_json({"sourceUsed": used, "fallback": fallback, "items": items})
                return

            if path == "/api/strategies":
                rule = store.create_strategy(body)
                self._send_json({"rule": rule}, 201)
                return

            if path == "/api/strategies/evaluate":
                snaps = body.get("snapshots") or []
                if not isinstance(snaps, list):
                    raise _BadRequestError("snapshots 必须为数组")
                triggered = evaluate_rules(store.list_strategies(), snaps)
                webhook_cfg = store.get_webhook(mask=False)
                for alert in triggered:
                    store.touch_strategy_triggered(alert["ruleId"], alert["triggeredAt"])
                    if alert["webhookStatus"] == "pending" and webhook_cfg.get("enabled") and webhook_cfg.get("url"):
                        try:
                            send_webhook(
                                webhook_cfg["url"],
                                f"{APP_NAME} 策略告警",
                                alert["message"],
                                secret=webhook_cfg.get("secret", ""),
                            )
                            alert["webhookStatus"] = "sent"
                        except Exception as exc:
                            alert["webhookStatus"] = f"failed: {exc}"
                    elif alert["webhookStatus"] == "pending":
                        alert["webhookStatus"] = "disabled"
                    store.add_alert(alert)
                self._send_json({"triggered": triggered})
                return

            if path == "/api/webhook/test":
                cfg = store.get_webhook(mask=False)
                url = str(body.get("url") or cfg.get("url") or "").strip()
                secret = str(body.get("secret") or cfg.get("secret") or "").strip()
                title = str(body.get("title") or f"{APP_NAME} Webhook 测试")
                content = str(body.get("content") or "这是一条来自亿万光联的连通性测试消息。")
                res = send_webhook(url, title, content, secret=secret)
                self._send_json(res)
                return

            if path == "/api/sources":
                tpl = str(body.get("urlTemplate") or "").strip()
                if tpl:
                    sample_url = tpl.replace("{symbol}", "sh600519").replace("{market}", "sh").replace("{code}", "600519").replace("{token}", "demo")
                    validate_url(sample_url, allow_loopback=False)
                src = store.create_custom_source(body)
                self._send_json({"source": src}, 201)
                return

            if path == "/api/sources/test":
                src_payload = body.get("source")
                if not isinstance(src_payload, dict):
                    raise _BadRequestError("缺少 source 配置对象")
                # 若测试已有内置/自定义源且前端传了脱敏 token，则补回已存 token
                existing_id = src_payload.get("id")
                if existing_id and (not src_payload.get("token") or "***" in str(src_payload.get("token"))):
                    existing = store.get_source(str(existing_id))
                    if existing:
                        src_payload = {**existing, **src_payload, "token": existing.get("token", "")}
                symbol = str(body.get("symbol") or "sh600519")
                res = market_service.test_source(src_payload, symbol=symbol)  # type: ignore[arg-type]
                self._send_json(res)
                return

            if path == "/api/ai/test":
                saved = store.get_ai_config(mask=False)
                base_url = str(body.get("baseUrl") or saved.get("baseUrl") or "").strip()
                model = str(body.get("model") or saved.get("model") or "").strip()
                raw_key = body.get("apiKey")
                api_key = saved.get("apiKey", "") if (raw_key is None or "***" in str(raw_key)) else str(raw_key).strip()
                res = ai_client.test_connection(base_url=base_url, api_key=api_key, model=model)
                self._send_json(res)
                return

            if path == "/api/ai/chat/stream":
                self._handle_ai_chat_stream(body)
                return

            self._send_json({"error": "接口不存在"}, 404)
        except _BodyTooLargeError as exc:
            self.close_connection = True
            self._send_json({"error": str(exc)}, 413)
        except (ValueError, UnsafeUrlError) as exc:
            self._send_json({"error": str(exc)}, 400)
        except (HttpRequestError, RuntimeError) as exc:
            self._send_json({"error": str(exc)}, 502)
        except Exception as exc:
            self._send_json({"error": f"服务器内部错误: {exc}"}, 500)

    def _handle_tauri_invoke(self, body: dict[str, Any]) -> None:
        """兼容原版前端 /__invoke 桥接协议，底层全部走重构后的多源引擎与安全校验."""
        cmd = str(body.get("cmd") or "")
        args = body.get("args") if isinstance(body.get("args"), dict) else {}
        store = self.server.store
        try:
            result = self._dispatch_tauri_cmd(cmd, args, store)
            self._send_json({"result": result}, 200)
        except Exception as exc:
            self._send_json({"error": f"{type(exc).__name__}: {exc}"}, 200)

    def _dispatch_tauri_cmd(self, cmd: str, args: dict[str, Any], store: StateStore) -> Any:
        if cmd == "fetch_config_remote":
            obj, server_date = config_store.load()
            result = dict(obj)
            if server_date:
                result["__server_date"] = server_date
            return result

        if cmd == "fetch_stock_data":
            url = str(args.get("url") or "")
            raw = fetch_bytes(url, allowed_hosts=PROXY_ALLOWED_HOSTS, referer="https://finance.sina.com.cn/")
            return list(raw)

        if cmd == "baidu_getquotation":
            url = str(args.get("url") or "")
            text, _ = fetch_text(url, allowed_hosts=PROXY_ALLOWED_HOSTS, referer="https://finance.pae.baidu.com/")
            return text

        if cmd == "market_get_snapshots":
            symbols = args.get("symbols") or []
            sources = store.list_sources()
            default_rt = next((str(s["id"]) for s in sources if s.get("isDefaultRealtime")), None)
            preferred = default_rt or str(args.get("sourceId") or "tencent")
            _, _, items = market_service.get_snapshots(symbols, sources, preferred_source_id=preferred)
            return items

        if cmd == "market_get_intraday_bars":
            symbol = str(args.get("symbol") or "").strip()
            if not symbol:
                return []
            sources = store.list_sources()
            default_hist = next((str(s["id"]) for s in sources if s.get("isDefaultHistory")), None)
            preferred = default_hist or str(args.get("sourceId") or "tencent")
            _, bars = market_service.get_intraday_bars(symbol, sources, preferred_source_id=preferred)
            return bars

        if cmd == "market_get_history_bars":
            symbol = str(args.get("symbol") or "").strip()
            if not symbol:
                return []
            days = max(1, min(60, int(float(args.get("days") or 5))))
            sources = store.list_sources()
            default_hist = next((str(s["id"]) for s in sources if s.get("isDefaultHistory")), None)
            preferred = default_hist or str(args.get("sourceId") or "tencent")
            _, bars = market_service.get_history_bars(symbol, days, sources, preferred_source_id=preferred)
            return bars

        if cmd == "market_search_stocks":
            keyword = str(args.get("keyword") or "").strip()
            sources = store.list_sources()
            default_rt = next((str(s["id"]) for s in sources if s.get("isDefaultRealtime")), None)
            return market_service.search_stocks(keyword, source_id=default_rt)

        if cmd == "runtime_sync_session":
            return {"token": "", "factor": 0, "pace_hint_ms": 3000, "sync_epoch": 0}

        if cmd == "check_update":
            return {"available": False, "version": APP_VERSION}

        if cmd == "send_webhook_http":
            url = str(args.get("url") or "").strip()
            raw_payload = args.get("payload")
            if isinstance(raw_payload, str):
                try:
                    payload_obj = json.loads(raw_payload)
                except json.JSONDecodeError:
                    payload_obj = {"content": raw_payload}
            elif isinstance(raw_payload, dict):
                payload_obj = raw_payload
            else:
                payload_obj = {}
            status, resp_body = post_json(url, payload_obj, allow_loopback=False, timeout=10.0)
            if status < 200 or status >= 300:
                raise RuntimeError(f"webhook HTTP {status}: {resp_body[:200]}")
            return resp_body

        return None

    def _handle_ai_chat_stream(self, body: dict[str, Any]) -> None:
        store = self.server.store
        ai_cfg = store.get_ai_config(mask=False)
        base_url = str(ai_cfg.get("baseUrl") or "").strip()
        model = str(ai_cfg.get("model") or "").strip()
        api_key = str(ai_cfg.get("apiKey") or "").strip()
        if not base_url or not model:
            self._send_json({"error": "请先在 AI 设置中配置 Base URL 和模型名称"}, 400)
            return

        symbol = normalize_symbol(str(body.get("symbol") or "sh600519"))
        question = str(body.get("question") or "").strip()
        if not question:
            self._send_json({"error": "提问内容不能为空"}, 400)
            return

        session_id = str(body.get("sessionId") or "").strip()
        history_messages: list[dict[str, str]] = []
        if session_id:
            found = store.get_ai_session(session_id)
            if found is None:
                self._send_json({"error": "指定 AI 会话不存在"}, 404)
                return
            session, prev_msgs = found
            for m in prev_msgs[-12:]:
                history_messages.append({"role": m["role"], "content": m["content"]})
        else:
            session = store.create_ai_session(symbol, f"{symbol} · {question[:20]}")
            session_id = session["id"]

        context_summary = ""
        if body.get("includeMarketContext", True):
            snap = None
            intraday = []
            history = []
            sources = store.list_sources()
            try:
                _, _, snaps = market_service.get_snapshots([symbol], sources)
                snap = snaps[0] if snaps else None
            except Exception:
                snap = None
            try:
                _, intraday = market_service.get_intraday_bars(symbol, sources)
            except Exception:
                intraday = []
            try:
                _, history = market_service.get_history_bars(symbol, 5, sources)
            except Exception:
                history = []
            context_summary = build_market_context(
                symbol,
                snap,
                intraday,
                history,
                store.list_strategies(),
                store.list_alerts(limit=30),
                extra_context=str(body.get("extraContext") or ""),
            )

        store.add_ai_message(session_id, "user", question, context_summary=context_summary)

        llm_messages: list[dict[str, str]] = []
        sys_prompt = str(ai_cfg.get("systemPrompt") or "").strip()
        if sys_prompt:
            llm_messages.append({"role": "system", "content": sys_prompt})
        llm_messages.extend(history_messages)
        user_payload = f"{context_summary}\n\n### 用户问题\n{question}" if context_summary else question
        llm_messages.append({"role": "user", "content": user_payload})

        # 发送 SSE 响应头
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()

        def write_sse(event: str, data: dict[str, Any]) -> None:
            frame = f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode("utf-8")
            self.wfile.write(frame)
            self.wfile.flush()

        write_sse("meta", {"sessionId": session_id, "symbol": symbol, "contextSummary": context_summary})

        chunks: list[str] = []
        try:
            for delta in ai_client.stream_chat_completion(
                base_url=base_url,
                api_key=api_key,
                model=model,
                messages=llm_messages,
                temperature=float(ai_cfg.get("temperature", 0.3)),
                max_tokens=int(ai_cfg.get("maxTokens", 2048)),
            ):
                chunks.append(delta)
                write_sse("delta", {"content": delta})
            full_text = "".join(chunks)
            saved_msg = store.add_ai_message(session_id, "assistant", full_text)
            write_sse("done", {"sessionId": session_id, "messageId": saved_msg["id"]})
        except Exception as exc:
            write_sse("error", {"error": str(exc)})
        finally:
            self.close_connection = True

    # ---- PUT ----
    def do_PUT(self) -> None:
        if not self._check_origin():
            self._send_json({"error": "禁止跨源写请求"}, 403)
            return
        path, _ = self._route_path()
        store = self.server.store
        try:
            body = self._read_json_body()

            if path == "/api/watchlist":
                items = body.get("items")
                if not isinstance(items, list):
                    raise _BadRequestError("items 必须为数组")
                saved = store.save_watchlist(items)
                self._send_json({"items": saved})
                return

            if path.startswith("/api/strategies/"):
                rule_id = path.split("/api/strategies/", 1)[1].strip("/")
                updated = store.update_strategy(rule_id, body)
                if updated is None:
                    self._send_json({"error": "策略不存在"}, 404)
                    return
                self._send_json({"rule": updated})
                return

            if path == "/api/webhook":
                validate_webhook_url(str(body.get("url") or ""))
                saved = store.save_webhook(body)
                self._send_json({"webhook": saved})
                return

            if path == "/api/ai/config":
                base_url = str(body.get("baseUrl") or "").strip()
                if base_url:
                    validate_url(base_url, allow_loopback=True)
                saved = store.save_ai_config(body)
                self._send_json({"aiConfig": saved})
                return

            if path.startswith("/api/sources/"):
                sid = path.split("/api/sources/", 1)[1].strip("/")
                tpl = str(body.get("urlTemplate") or "").strip()
                if tpl and not sid in ("tencent", "eastmoney", "sina", "mairui"):
                    sample_url = tpl.replace("{symbol}", "sh600519").replace("{market}", "sh").replace("{code}", "600519").replace("{token}", "demo")
                    validate_url(sample_url, allow_loopback=False)
                updated = store.update_source(sid, body)
                if updated is None:
                    self._send_json({"error": "数据源不存在"}, 404)
                    return
                self._send_json({"source": updated})
                return

            self._send_json({"error": "接口不存在"}, 404)
        except _BodyTooLargeError as exc:
            self.close_connection = True
            self._send_json({"error": str(exc)}, 413)
        except (ValueError, UnsafeUrlError) as exc:
            self._send_json({"error": str(exc)}, 400)
        except Exception as exc:
            self._send_json({"error": f"服务器内部错误: {exc}"}, 500)

    # ---- DELETE ----
    def do_DELETE(self) -> None:
        if not self._check_origin():
            self._send_json({"error": "禁止跨源写请求"}, 403)
            return
        path, _ = self._route_path()
        store = self.server.store
        try:
            if path.startswith("/api/strategies/"):
                rule_id = path.split("/api/strategies/", 1)[1].strip("/")
                if not store.delete_strategy(rule_id):
                    self._send_json({"error": "策略不存在"}, 404)
                    return
                self._send_empty(204)
                return

            if path.startswith("/api/sources/"):
                sid = path.split("/api/sources/", 1)[1].strip("/")
                if not store.delete_custom_source(sid):
                    self._send_json({"error": "数据源不存在"}, 404)
                    return
                self._send_empty(204)
                return

            if path.startswith("/api/ai/sessions/"):
                sid = path.split("/api/ai/sessions/", 1)[1].strip("/")
                if not store.delete_ai_session(sid):
                    self._send_json({"error": "会话不存在"}, 404)
                    return
                self._send_empty(204)
                return

            self._send_json({"error": "接口不存在"}, 404)
        except ValueError as exc:
            self._send_json({"error": str(exc)}, 400)
        except Exception as exc:
            self._send_json({"error": f"服务器内部错误: {exc}"}, 500)

    # ---- Static files ----
    def _serve_static(self, raw_path: str) -> None:
        rel = urllib.parse.unquote(raw_path).lstrip("/\\")
        if not rel:
            rel = "index.html"
        web_root = str(self.server.static_root)
        candidate = os.path.abspath(os.path.join(web_root, rel))
        try:
            inside = os.path.commonpath([web_root, candidate]) == web_root
        except ValueError:
            inside = False

        if not inside:
            self._send_json({"error": "not found"}, 404)
            return

        if not os.path.isfile(candidate):
            # SPA 路由回退到 index.html（不含扩展名的前端路径）
            if "." not in os.path.basename(rel):
                fallback = os.path.join(web_root, "index.html")
                if os.path.isfile(fallback):
                    candidate = fallback
                else:
                    self._send_json({"error": "not found"}, 404)
                    return
            else:
                self._send_json({"error": "not found"}, 404)
                return

        ext = os.path.splitext(candidate)[1].lower()
        with open(candidate, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", MIME_TYPES.get(ext, "application/octet-stream"))
        if ext == ".html":
            self.send_header("Content-Language", "zh-CN")
        self.send_header("Content-Length", str(len(data)))
        cache = "public, max-age=31536000, immutable" if "/assets/" in raw_path else "no-cache"
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(data)


def create_server(
    port: int = 0,
    *,
    store: StateStore | None = None,
    static_root: Path | None = None,
) -> YiwanHTTPServer:
    active_store = store or StateStore()
    try:
        return YiwanHTTPServer(("127.0.0.1", port), active_store, static_root=static_root)
    except OSError:
        if port != 0:
            return YiwanHTTPServer(("127.0.0.1", 0), active_store, static_root=static_root)
        raise
