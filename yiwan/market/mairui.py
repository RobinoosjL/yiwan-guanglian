"""麦蕊智数适配器：使用用户本地配置的 Licence 拉取实时与历史行情."""

from __future__ import annotations

import json
import time

from ..http_client import fetch_text
from .models import (
    Bar,
    QuoteSnapshot,
    fnum,
    normalize_symbol,
    parse_datetime_text,
    split_market_code,
)

MAIRUI_HOSTS = frozenset({"api.mairui.club", "api1.mairui.club"})


def parse_mairui_snapshot(symbol: str, doc: dict) -> QuoteSnapshot:
    norm = normalize_symbol(symbol)
    _, code = split_market_code(norm)
    price = fnum(doc.get("p"))
    open_p = fnum(doc.get("o"))
    pre_close = fnum(doc.get("yc")) or open_p
    ts_raw = doc.get("t")
    ts_ms = parse_datetime_text(ts_raw) if ts_raw else int(time.time() * 1000)
    return {
        "symbol": norm,
        "name": str(doc.get("mc") or doc.get("name") or norm),
        "code": code,
        "price": price,
        "preClose": pre_close,
        "open": open_p,
        "high": fnum(doc.get("h")),
        "low": fnum(doc.get("l")),
        "volume": int(fnum(doc.get("v"))),
        "amount": fnum(doc.get("cje")),
        "time": ts_ms,
        "asks": [],
        "bids": [],
        "orderBookQuantityType": "snapshot",
        "orderBookQuantityUnit": "lots",
        "status": "trading",
    }


def fetch_snapshots(symbols: list[str], licence: str) -> list[QuoteSnapshot]:
    token = str(licence or "").strip()
    if not token:
        raise ValueError("麦蕊智数未配置 Licence，请在「数据源管理」中填入你的 Licence")
    out: list[QuoteSnapshot] = []
    for raw in symbols:
        if not str(raw).strip():
            continue
        _, code = split_market_code(raw)
        url = f"https://api.mairui.club/hsrl/ssjy/{code}/{token}"
        text, _ = fetch_text(url, allowed_hosts=MAIRUI_HOSTS, timeout=10)
        doc = json.loads(text)
        if isinstance(doc, dict) and doc.get("p") is not None:
            out.append(parse_mairui_snapshot(raw, doc))
    return out


def fetch_history_bars(symbol: str, days: int, licence: str) -> list[Bar]:
    token = str(licence or "").strip()
    if not token:
        raise ValueError("麦蕊智数未配置 Licence，请在「数据源管理」中填入你的 Licence")
    _, code = split_market_code(symbol)
    level = "5" if days <= 10 else "15"
    url = f"https://api.mairui.club/hszbl/fsjy/{code}/{level}m/{token}"
    text, _ = fetch_text(url, allowed_hosts=MAIRUI_HOSTS, timeout=12)
    rows = json.loads(text)
    if not isinstance(rows, list):
        return []
    bars: list[Bar] = []
    for row in rows[-min(640, max(1, days) * 48) :]:
        if not isinstance(row, dict):
            continue
        bars.append(
            {
                "time": parse_datetime_text(row.get("d")),
                "open": fnum(row.get("o")),
                "high": fnum(row.get("h")),
                "low": fnum(row.get("l")),
                "close": fnum(row.get("c")),
                "volume": fnum(row.get("v")),
                "amount": fnum(row.get("e")),
            }
        )
    bars.sort(key=lambda b: b["time"])
    return bars
