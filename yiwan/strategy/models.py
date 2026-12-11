"""策略规则与告警事件模型."""

from __future__ import annotations

from typing import Literal, TypedDict

MetricType = Literal["price", "changePct", "volume", "bid1Vol", "ask1Vol"]
OperatorType = Literal[">=", "<=", ">", "<"]


class StrategyRule(TypedDict):
    id: str
    name: str
    symbol: str
    metric: MetricType
    operator: OperatorType
    threshold: float
    cooldownSec: int
    enabled: bool
    notifyWebhook: bool
    lastTriggeredAt: int


class AlertEvent(TypedDict):
    id: str
    ruleId: str
    ruleName: str
    symbol: str
    stockName: str
    metric: str
    operator: str
    threshold: float
    actualValue: float
    message: str
    triggeredAt: int
    webhookStatus: str
