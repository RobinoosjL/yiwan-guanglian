"""AI 标的上下文拼装器：汇总实时五档、分时/K 线统计与策略告警."""

from __future__ import annotations

from typing import Any

from ..market.models import Bar, QuoteSnapshot


def build_market_context(
    symbol: str,
    snapshot: QuoteSnapshot | None,
    intraday: list[Bar],
    history: list[Bar],
    rules: list[dict[str, Any]],
    recent_alerts: list[dict[str, Any]],
    extra_context: str = "",
) -> str:
    lines: list[str] = [f"### 标的行情上下文：{symbol}"]
    if snapshot:
        price = snapshot.get("price", 0.0)
        pre = snapshot.get("preClose", 0.0)
        chg_pct = ((price - pre) / pre * 100.0) if pre > 0 else 0.0
        lines.append(
            f"- 名称：{snapshot.get('name', symbol)}（{snapshot.get('symbol', symbol)}）"
            f" | 最新价：{price:.2f} | 昨收：{pre:.2f} | 涨跌幅：{chg_pct:+.2f}%"
        )
        lines.append(
            f"- 今开：{snapshot.get('open', 0.0):.2f} | 最高：{snapshot.get('high', 0.0):.2f} | "
            f"最低：{snapshot.get('low', 0.0):.2f} | 成交量：{snapshot.get('volume', 0)} 手 | "
            f"成交额：{snapshot.get('amount', 0.0):.2f}"
        )
        bids = snapshot.get("bids") or []
        asks = snapshot.get("asks") or []
        if bids or asks:
            bid_str = ", ".join(f"买{i+1}:{b[0]:.2f}({b[1]}手)" for i, b in enumerate(bids[:5]))
            ask_str = ", ".join(f"卖{i+1}:{a[0]:.2f}({a[1]}手)" for i, a in enumerate(asks[:5]))
            lines.append(f"- 买五档：{bid_str or '无'}")
            lines.append(f"- 卖五档：{ask_str or '无'}")
    else:
        lines.append("- 实时快照：暂未获取到实时快照数据")

    if intraday:
        closes = [b["close"] for b in intraday]
        total_vol = sum(b["volume"] for b in intraday)
        lines.append(
            f"- 分时统计（共 {len(intraday)} 根 1 分钟线）：区间最高 {max(closes):.2f}，"
            f"区间最低 {min(closes):.2f}，最新收盘 {closes[-1]:.2f}，累计量 {total_vol:.0f}"
        )

    if history:
        recent = history[-20:]
        h_high = max(b["high"] for b in recent)
        h_low = min(b["low"] for b in recent)
        h_first = recent[0]["open"]
        h_last = recent[-1]["close"]
        span_pct = ((h_last - h_first) / h_first * 100.0) if h_first > 0 else 0.0
        lines.append(
            f"- 近期 K 线统计（最近 {len(recent)} 根）：起点开盘 {h_first:.2f} -> 终点收盘 {h_last:.2f}（{span_pct:+.2f}%），"
            f"最高 {h_high:.2f}，最低 {h_low:.2f}"
        )

    matched_rules = [r for r in rules if str(r.get("symbol", "")).lower() == symbol.lower()]
    if matched_rules:
        rule_desc = "; ".join(
            f"{r.get('name')}({r.get('metric')} {r.get('operator')} {r.get('threshold')}, "
            f"{'启用' if r.get('enabled') else '停用'})"
            for r in matched_rules[:8]
        )
        lines.append(f"- 关联策略：{rule_desc}")

    matched_alerts = [a for a in recent_alerts if str(a.get("symbol", "")).lower() == symbol.lower()][:5]
    if matched_alerts:
        lines.append("- 近期告警：" + " | ".join(str(a.get("message", "")) for a in matched_alerts))

    cleaned_extra = str(extra_context or "").strip()
    if cleaned_extra:
        lines.append("\n### 当前页面策略配置与实时信号")
        lines.append(cleaned_extra[:2400])

    return "\n".join(lines)
