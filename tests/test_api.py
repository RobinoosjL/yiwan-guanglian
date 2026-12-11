"""真实本地 HTTP 服务全链路读写闭环与精确状态码测试."""

from __future__ import annotations

import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

from yiwan.server import create_server
from yiwan.storage import StateStore


class TestHttpApiIntegration(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self._root = Path(self._tmp.name)
        self._web = self._root / "web"
        self._web.mkdir()
        (self._web / "index.html").write_text("<html><title>亿万光联</title></html>", encoding="utf-8")
        (self._root / "secret.txt").write_text("do-not-expose", encoding="utf-8")

        self._store = StateStore(db_path=self._root / "test.db")
        self._server = create_server(0, store=self._store, static_root=self._web)
        self._port = self._server.server_address[1]
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def tearDown(self) -> None:
        self._server.shutdown()
        self._server.server_close()
        self._store.close()
        self._tmp.cleanup()

    def _req(
        self,
        method: str,
        path: str,
        body: dict | bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict | str]:
        conn = http.client.HTTPConnection("127.0.0.1", self._port, timeout=5)
        req_headers = {"Host": f"127.0.0.1:{self._port}"}
        if headers:
            req_headers.update(headers)
        raw: bytes | None = None
        if isinstance(body, dict):
            raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
        elif isinstance(body, bytes):
            raw = body
        try:
            conn.request(method, path, body=raw, headers=req_headers)
            resp = conn.getresponse()
            data = resp.read().decode("utf-8", "replace")
            if resp.getheader("Content-Type", "").startswith("application/json") and data:
                return resp.status, json.loads(data)
            return resp.status, data
        finally:
            conn.close()

    def test_health_and_static_traversal_blocked(self) -> None:
        status, data = self._req("GET", "/api/health")
        self.assertEqual(status, 200)
        assert isinstance(data, dict)
        self.assertEqual(data["appName"], "亿万光联")

        status_idx, html = self._req("GET", "/")
        self.assertEqual(status_idx, 200)
        self.assertIn("亿万光联", str(html))

        status_trav, _ = self._req("GET", "/../secret.txt")
        self.assertEqual(status_trav, 404)

    def test_watchlist_strategy_source_ai_roundtrip(self) -> None:
        # 1. Watchlist PUT -> GET
        st, res = self._req("PUT", "/api/watchlist", {"items": [{"symbol": "600519", "name": "贵州茅台"}]})
        self.assertEqual(st, 200)
        st_state, state = self._req("GET", "/api/state")
        self.assertEqual(st_state, 200)
        assert isinstance(state, dict)
        self.assertEqual(state["watchlist"], [{"symbol": "sh600519", "name": "贵州茅台"}])

        # 2. Strategy POST (201) -> evaluate (200) -> DELETE (204)
        st_cr, cr = self._req(
            "POST",
            "/api/strategies",
            {
                "name": "茅台突破",
                "symbol": "sh600519",
                "metric": "price",
                "operator": ">=",
                "threshold": 100.0,
                "cooldownSec": 60,
                "enabled": True,
                "notifyWebhook": False,
            },
        )
        self.assertEqual(st_cr, 201)
        assert isinstance(cr, dict)
        rule_id = cr["rule"]["id"]

        st_ev, ev = self._req(
            "POST",
            "/api/strategies/evaluate",
            {
                "snapshots": [
                    {
                        "symbol": "sh600519",
                        "name": "贵州茅台",
                        "code": "600519",
                        "price": 1500.0,
                        "preClose": 1490.0,
                        "open": 1495.0,
                        "high": 1510.0,
                        "low": 1490.0,
                        "volume": 10000,
                        "amount": 150000000.0,
                        "time": 1712731200000,
                        "asks": [],
                        "bids": [],
                        "orderBookQuantityType": "snapshot",
                        "orderBookQuantityUnit": "lots",
                        "status": "trading",
                    }
                ]
            },
        )
        self.assertEqual(st_ev, 200)
        assert isinstance(ev, dict)
        self.assertEqual(len(ev["triggered"]), 1)

        st_del, _ = self._req("DELETE", f"/api/strategies/{rule_id}")
        self.assertEqual(st_del, 204)

        # 3. Custom data source POST (201) -> GET (200) -> DELETE (204)
        st_src, src_res = self._req(
            "POST",
            "/api/sources",
            {
                "name": "自定义行情源",
                "urlTemplate": "https://qt.gtimg.cn/q={symbol}",
                "parserType": "splitter",
                "delimiter": "~",
                "encoding": "gbk",
                "fieldMapping": {"name": 1, "price": 3, "preClose": 4},
            },
        )
        self.assertEqual(st_src, 201)
        assert isinstance(src_res, dict)
        src_id = src_res["source"]["id"]

        st_del_builtin, _ = self._req("DELETE", "/api/sources/tencent")
        self.assertEqual(st_del_builtin, 400)

        st_del_src, _ = self._req("DELETE", f"/api/sources/{src_id}")
        self.assertEqual(st_del_src, 204)

        # 4. AI config PUT -> masked readback
        st_ai, ai_res = self._req(
            "PUT",
            "/api/ai/config",
            {
                "baseUrl": "http://127.0.0.1:11434/v1",
                "apiKey": "sk-secret12345678",
                "model": "qwen2.5:7b",
            },
        )
        self.assertEqual(st_ai, 200)
        assert isinstance(ai_res, dict)
        self.assertEqual(ai_res["aiConfig"]["apiKey"], "sk-***5678")
        self.assertTrue(ai_res["aiConfig"]["hasApiKey"])

    def test_origin_ssrf_and_body_size_limits(self) -> None:
        # 跨源写请求 -> 403
        st_origin, _ = self._req(
            "PUT",
            "/api/watchlist",
            {"items": []},
            headers={"Origin": "https://evil.example.com"},
        )
        self.assertEqual(st_origin, 403)

        # 内网 Webhook -> 400
        st_ssrf, _ = self._req("PUT", "/api/webhook", {"url": "http://127.0.0.1:9999/hook", "enabled": True})
        self.assertEqual(st_ssrf, 400)

        # 超 1MB 请求体 -> 413（声明超限 Content-Length，避免 Windows 回环大包半关闭 RST 竞态）
        st_big, _ = self._req(
            "PUT",
            "/api/watchlist",
            b"{}",
            headers={"Content-Type": "application/json", "Content-Length": str(1024 * 1024 + 32)},
        )
        self.assertEqual(st_big, 413)

    def test_tauri_invoke_bridge_and_ssrf_guard(self) -> None:
        st_upd, upd = self._req("POST", "/__invoke", {"cmd": "check_update", "args": {}})
        self.assertEqual(st_upd, 200)
        assert isinstance(upd, dict)
        self.assertEqual(upd["result"]["version"], "4.0.0")

        st_sync, sync = self._req("POST", "/__invoke", {"cmd": "runtime_sync_session", "args": {}})
        self.assertEqual(st_sync, 200)
        assert isinstance(sync, dict)
        self.assertEqual(sync["result"]["pace_hint_ms"], 3000)

        # /__invoke 同样阻断私网 SSRF
        st_bad, bad = self._req(
            "POST",
            "/__invoke",
            {"cmd": "fetch_stock_data", "args": {"url": "http://127.0.0.1:9999/secret"}},
        )
        self.assertEqual(st_bad, 200)
        assert isinstance(bad, dict)
        self.assertIn("error", bad)
        self.assertIn("UnsafeUrlError", bad["error"])

        st_wh, wh = self._req(
            "POST",
            "/__invoke",
            {"cmd": "send_webhook_http", "args": {"url": "http://169.254.169.254/latest", "payload": "{}"}},
        )
        self.assertEqual(st_wh, 200)
        assert isinstance(wh, dict)
        self.assertIn("UnsafeUrlError", wh["error"])


if __name__ == "__main__":
    unittest.main()
