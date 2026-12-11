"""AI 上下文拼装、SSE 解析与密钥脱敏测试."""

from __future__ import annotations

import unittest

from yiwan.ai.client import parse_sse_delta
from yiwan.ai.context import build_market_context
from yiwan.storage import mask_secret


class TestAiModule(unittest.TestCase):
    def test_parse_sse_delta(self) -> None:
        chunk, done = parse_sse_delta('data: {"choices":[{"delta":{"content":"趋势偏强"}}]}')
        self.assertEqual(chunk, "趋势偏强")
        self.assertFalse(done)

        chunk2, done2 = parse_sse_delta("data: [DONE]")
        self.assertIsNone(chunk2)
        self.assertTrue(done2)

        chunk3, done3 = parse_sse_delta(": keep-alive")
        self.assertIsNone(chunk3)
        self.assertFalse(done3)

    def test_build_market_context(self) -> None:
        snap = {
            "symbol": "sh600519",
            "name": "贵州茅台",
            "code": "600519",
            "price": 1510.0,
            "preClose": 1500.0,
            "open": 1502.0,
            "high": 1520.0,
            "low": 1498.0,
            "volume": 12000,
            "amount": 180000000.0,
            "time": 1712731200000,
            "bids": [[1509.5, 20]],
            "asks": [[1510.5, 15]],
            "orderBookQuantityType": "snapshot",
            "orderBookQuantityUnit": "lots",
            "status": "trading",
        }
        ctx = build_market_context(
            "sh600519",
            snap,  # type: ignore[arg-type]
            [],
            [],
            [],
            [],
            extra_context="页面已配置策略：\n- [启用] 神奇九转 计数周期 9",
        )
        self.assertIn("贵州茅台", ctx)
        self.assertIn("买1:1509.50(20手)", ctx)
        self.assertIn("卖1:1510.50(15手)", ctx)
        self.assertIn("神奇九转", ctx)

    def test_mask_secret(self) -> None:
        self.assertEqual(mask_secret(""), "")
        self.assertEqual(mask_secret("short"), "***")
        self.assertEqual(mask_secret("sk-1234567890abcd"), "sk-***abcd")


if __name__ == "__main__":
    unittest.main()
