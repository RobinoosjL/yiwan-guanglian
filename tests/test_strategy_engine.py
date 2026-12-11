"""多策略规则求值与冷却去重测试."""

from __future__ import annotations

import unittest

from yiwan.market.models import QuoteSnapshot
from yiwan.strategy.engine import evaluate_rules


class TestStrategyEngine(unittest.TestCase):
    def _snap(self, price: float = 105.0, pre_close: float = 100.0) -> QuoteSnapshot:
        return {
            "symbol": "sh600519",
            "name": "贵州茅台",
            "code": "600519",
            "price": price,
            "preClose": pre_close,
            "open": 100.0,
            "high": 106.0,
            "low": 99.5,
            "volume": 50000,
            "amount": 500000000.0,
            "time": 1712731200000,
            "bids": [[104.9, 300]],
            "asks": [[105.1, 150]],
            "orderBookQuantityType": "snapshot",
            "orderBookQuantityUnit": "lots",
            "status": "trading",
        }

    def test_price_and_change_pct_trigger(self) -> None:
        rules = [
            {
                "id": "r1",
                "name": "突破104",
                "symbol": "sh600519",
                "metric": "price",
                "operator": ">=",
                "threshold": 104.0,
                "cooldownSec": 60,
                "enabled": True,
                "notifyWebhook": True,
                "lastTriggeredAt": 0,
            },
            {
                "id": "r2",
                "name": "涨幅超4%",
                "symbol": "sh600519",
                "metric": "changePct",
                "operator": ">",
                "threshold": 4.0,
                "cooldownSec": 60,
                "enabled": True,
                "notifyWebhook": False,
                "lastTriggeredAt": 0,
            },
            {
                "id": "r3",
                "name": "停用规则",
                "symbol": "sh600519",
                "metric": "price",
                "operator": ">=",
                "threshold": 1.0,
                "cooldownSec": 60,
                "enabled": False,
                "notifyWebhook": False,
                "lastTriggeredAt": 0,
            },
        ]
        alerts = evaluate_rules(rules, [self._snap()], now_ms=1000_000)
        self.assertEqual([a["ruleId"] for a in alerts], ["r1", "r2"])
        self.assertEqual(alerts[0]["webhookStatus"], "pending")
        self.assertEqual(alerts[1]["webhookStatus"], "skipped")

    def test_cooldown_prevents_duplicate_trigger(self) -> None:
        rules = [
            {
                "id": "r1",
                "name": "买一放量",
                "symbol": "sh600519",
                "metric": "bid1Vol",
                "operator": ">=",
                "threshold": 200.0,
                "cooldownSec": 60,
                "enabled": True,
                "notifyWebhook": False,
                "lastTriggeredAt": 1000_000,
            }
        ]
        # 30 秒后仍在冷却期内
        self.assertEqual(evaluate_rules(rules, [self._snap()], now_ms=1030_000), [])
        # 61 秒后冷却结束重新触发
        alerts = evaluate_rules(rules, [self._snap()], now_ms=1061_000)
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["actualValue"], 300.0)


if __name__ == "__main__":
    unittest.main()
