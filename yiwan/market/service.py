"""行情调度服务：统一调度内置 4 源与自定义源，支持主备自动降级与在线试跑."""

from __future__ import annotations

import time
from typing import Any

from . import custom, eastmoney, mairui, sina, tencent
from .models import Bar, DataSourceConfig, QuoteSnapshot, StockSearchItem, normalize_symbol


def _fetch_snapshots_single(symbols: list[str], cfg: DataSourceConfig) -> list[QuoteSnapshot]:
    adapter = cfg.get("adapter") or "custom"
    if adapter == "tencent":
        return tencent.fetch_snapshots(symbols)
    if adapter == "sina":
        return sina.fetch_snapshots(symbols)
    if adapter == "eastmoney":
        return eastmoney.fetch_snapshots(symbols)
    if adapter == "mairui":
        return mairui.fetch_snapshots(symbols, str(cfg.get("token") or ""))
    return custom.fetch_snapshots(symbols, cfg)


def get_snapshots(
    symbols: list[str],
    sources: list[DataSourceConfig],
    preferred_source_id: str | None = None,
) -> tuple[str, bool, list[QuoteSnapshot]]:
    norm_symbols = [normalize_symbol(s) for s in symbols if str(s).strip()]
    if not norm_symbols:
        return (preferred_source_id or "tencent"), False, []

    by_id = {str(s["id"]): s for s in sources}
    ordered_ids: list[str] = []
    if preferred_source_id and preferred_source_id in by_id:
        ordered_ids.append(preferred_source_id)
    for s in sources:
        if s.get("isDefaultRealtime") and str(s["id"]) not in ordered_ids:
            ordered_ids.append(str(s["id"]))
    for fallback_id in ("tencent", "eastmoney", "sina"):
        if fallback_id in by_id and fallback_id not in ordered_ids:
            ordered_ids.append(fallback_id)

    last_err: Exception | None = None
    for idx, sid in enumerate(ordered_ids):
        cfg = by_id[sid]
        if idx > 0 and not cfg.get("enabled", True):
            continue
        try:
            items = _fetch_snapshots_single(norm_symbols, cfg)
            if items:
                return sid, (idx > 0), items
        except Exception as exc:
            last_err = exc
            continue

    raise RuntimeError(f"所有行情源均拉取失败: {last_err}")


def get_intraday_bars(
    symbol: str,
    sources: list[DataSourceConfig],
    preferred_source_id: str | None = None,
) -> tuple[str, list[Bar]]:
    norm = normalize_symbol(symbol)
    by_id = {str(s["id"]): s for s in sources}
    order = [preferred_source_id, "tencent", "eastmoney"]
    seen: set[str] = set()
    last_err: Exception | None = None
    for sid in order:
        if not sid or sid in seen or sid not in by_id:
            continue
        seen.add(sid)
        adapter = by_id[sid].get("adapter")
        try:
            if adapter == "eastmoney":
                return sid, eastmoney.fetch_intraday_bars(norm)
            if adapter == "tencent":
                return sid, tencent.fetch_intraday_bars(norm)
        except Exception as exc:
            last_err = exc
            continue
    raise RuntimeError(f"分时数据拉取失败: {last_err}")


def get_history_bars(
    symbol: str,
    days: int,
    sources: list[DataSourceConfig],
    preferred_source_id: str | None = None,
) -> tuple[str, list[Bar]]:
    norm = normalize_symbol(symbol)
    by_id = {str(s["id"]): s for s in sources}
    order = [preferred_source_id, "tencent", "eastmoney"]
    seen: set[str] = set()
    last_err: Exception | None = None
    for sid in order:
        if not sid or sid in seen or sid not in by_id:
            continue
        seen.add(sid)
        cfg = by_id[sid]
        adapter = cfg.get("adapter")
        try:
            if adapter == "eastmoney":
                return sid, eastmoney.fetch_history_bars(norm, days)
            if adapter == "mairui":
                return sid, mairui.fetch_history_bars(norm, days, str(cfg.get("token") or ""))
            if adapter == "tencent":
                return sid, tencent.fetch_history_bars(norm, days)
        except Exception as exc:
            last_err = exc
            continue
    raise RuntimeError(f"历史 K 线拉取失败: {last_err}")


def search_stocks(keyword: str, source_id: str | None = None) -> list[StockSearchItem]:
    if source_id == "eastmoney":
        try:
            return eastmoney.search_stocks(keyword)
        except Exception:
            return tencent.search_stocks(keyword)
    try:
        return tencent.search_stocks(keyword)
    except Exception:
        return eastmoney.search_stocks(keyword)


def test_source(cfg: DataSourceConfig, symbol: str = "sh600519") -> dict[str, Any]:
    norm = normalize_symbol(symbol)
    t0 = time.perf_counter()
    items = _fetch_snapshots_single([norm], cfg)
    latency_ms = int((time.perf_counter() - t0) * 1000)
    if not items:
        raise RuntimeError("接口返回成功但未解析出任何行情快照，请检查字段映射")
    return {"ok": True, "latencyMs": latency_ms, "snapshot": items[0]}
