"""纯函数多策略求值引擎（含冷却期去重）."""

from __future__ import annotations

import time
import uuid
from typing import Any

from ..market.models import QuoteSnapshot
from .models import AlertEvent

METRIC_LABELS = {
    "price": "最新价",
    "changePct": "涨跌幅(%)",
    "volume": "成交量(手)",
    "bid1Vol": "买一量(手)",
    "ask1Vol": "卖一量(手)",
}


def extract_metric(snap: QuoteSnapshot, metric: str) -> float | None:
    if metric == "price":
        return float(snap.get("price", 0.0))
    if metric == "changePct":
        pre = float(snap.get("preClose", 0.0))
        if pre <= 0:
            return None
        return round((float(snap.get("price", 0.0)) - pre) / pre * 100.0, 2)
    if metric == "volume":
        return float(snap.get("volume", 0))
    if metric == "bid1Vol":
        bids = snap.get("bids") or []
        return float(bids[0][1]) if bids and len(bids[0]) >= 2 else 0.0
    if metric == "ask1Vol":
        asks = snap.get("asks") or []
        return float(asks[0][1]) if asks and len(asks[0]) >= 2 else 0.0
    return None


def compare_value(actual: float, operator: str, threshold: float) -> bool:
    if operator == ">=":
        return actual >= threshold
    if operator == "<=":
        return actual <= threshold
    if operator == ">":
        return actual > threshold
    if operator == "<":
        return actual < threshold
    return False


def evaluate_rules(
    rules: list[dict[str, Any]],
    snapshots: list[QuoteSnapshot],
    *,
    now_ms: int | None = None,
) -> list[AlertEvent]:
    now = int(now_ms if now_ms is not None else time.time() * 1000)
    by_symbol = {str(s.get("symbol", "")).lower(): s for s in snapshots}
    triggered: list[AlertEvent] = []

    for rule in rules:
        if not rule.get("enabled", True):
            continue
        sym = str(rule.get("symbol", "")).lower()
        snap = by_symbol.get(sym)
        if snap is None:
            continue

        cooldown_ms = int(rule.get("cooldownSec", 60)) * 1000
        last_ts = int(rule.get("lastTriggeredAt", 0))
        if last_ts > 0 and (now - last_ts) < cooldown_ms:
            continue

        metric = str(rule.get("metric", "price"))
        actual = extract_metric(snap, metric)
        if actual is None:
            continue

        operator = str(rule.get("operator", ">="))
        threshold = float(rule.get("threshold", 0.0))
        if not compare_value(actual, operator, threshold):
            continue

        label = METRIC_LABELS.get(metric, metric)
        stock_name = str(snap.get("name") or sym)
        msg = f"【亿万光联告警】{stock_name}({sym}) {label} 当前 {actual:.2f} {operator} 阈值 {threshold:.2f}（策略：{rule.get('name')}）"
        triggered.append(
            {
                "id": f"alt_{uuid.uuid4().hex[:10]}",
                "ruleId": str(rule["id"]),
                "ruleName": str(rule.get("name", "")),
                "symbol": sym,
                "stockName": stock_name,
                "metric": metric,
                "operator": operator,
                "threshold": threshold,
                "actualValue": actual,
                "message": msg,
                "triggeredAt": now,
                "webhookStatus": "pending" if rule.get("notifyWebhook") else "skipped",
            }
        )
    return triggered
