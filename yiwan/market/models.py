"""行情与数据源统一数据结构."""

from __future__ import annotations

import datetime as dt
import re
import time
from typing import Any, Literal, TypedDict

SYMBOL_RE = re.compile(r"^(sh|sz|bj|hk|us)?[0-9A-Za-z._-]{1,16}$", re.IGNORECASE)


class QuoteSnapshot(TypedDict):
    symbol: str
    name: str
    code: str
    price: float
    preClose: float
    open: float
    high: float
    low: float
    volume: int
    amount: float
    time: int
    asks: list[list[float | int]]
    bids: list[list[float | int]]
    orderBookQuantityType: str
    orderBookQuantityUnit: str
    status: str


class Bar(TypedDict):
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float
    amount: float


class StockSearchItem(TypedDict):
    symbol: str
    code: str
    name: str
    market: str
    marketType: str
    pinyin: str
    typeLabel: str
    securityType: str


class DataSourceConfig(TypedDict, total=False):
    id: str
    name: str
    kind: Literal["builtin", "custom"]
    adapter: Literal["tencent", "sina", "eastmoney", "mairui", "custom"]
    enabled: bool
    isDefaultRealtime: bool
    isDefaultHistory: bool
    urlTemplate: str
    historyUrlTemplate: str
    headers: dict[str, str]
    encoding: str
    parserType: Literal["json", "splitter"]
    delimiter: str
    priceScale: float
    token: str
    fieldMapping: dict[str, Any]
    description: str


def fnum(value: Any, default: float = 0.0) -> float:
    try:
        if value is None or value == "" or value == "-":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def normalize_symbol(raw: str) -> str:
    s = str(raw or "").strip().lower()
    if not s or not SYMBOL_RE.match(s):
        raise ValueError(f"非法股票代码格式: {raw!r}")
    if s.startswith(("sh", "sz", "bj", "hk", "us")):
        return s
    if s.isdigit() and len(s) == 6:
        if s.startswith(("6", "9")):
            return f"sh{s}"
        if s.startswith(("4", "8")):
            return f"bj{s}"
        return f"sz{s}"
    return s


def split_market_code(symbol: str) -> tuple[str, str]:
    norm = normalize_symbol(symbol)
    for prefix in ("sh", "sz", "bj", "hk", "us"):
        if norm.startswith(prefix):
            return prefix, norm[len(prefix) :]
    return "", norm


def parse_ts14(raw: Any) -> int:
    """解析 14 位 YYYYMMDDHHMMSS 时间戳为毫秒."""
    s = str(raw or "").strip()
    if len(s) >= 14 and s[:14].isdigit():
        try:
            return int(dt.datetime.strptime(s[:14], "%Y%m%d%H%M%S").timestamp() * 1000)
        except ValueError:
            pass
    return int(time.time() * 1000)


def parse_datetime_text(raw: Any) -> int:
    """解析常见日期时间文本（YYYY-MM-DD HH:MM:SS、YYYYMMDDHHMMSS 等）为毫秒."""
    s = str(raw or "").strip()
    if not s:
        return int(time.time() * 1000)
    digits = "".join(ch for ch in s if ch.isdigit())
    try:
        if len(digits) >= 14:
            return int(dt.datetime.strptime(digits[:14], "%Y%m%d%H%M%S").timestamp() * 1000)
        if len(digits) >= 12:
            return int(dt.datetime.strptime(digits[:12], "%Y%m%d%H%M").timestamp() * 1000)
        if len(digits) == 8:
            return int(dt.datetime.strptime(digits, "%Y%m%d").timestamp() * 1000)
    except ValueError:
        pass
    return int(time.time() * 1000)
