"""腾讯行情适配器：实时五档、分时/多日 K 线、股票搜索."""

from __future__ import annotations

import json
import re
import urllib.parse

from ..http_client import fetch_text
from .models import (
    Bar,
    QuoteSnapshot,
    StockSearchItem,
    fnum,
    normalize_symbol,
    parse_datetime_text,
    parse_ts14,
)

TENCENT_HOSTS = frozenset({"qt.gtimg.cn", "ifzq.gtimg.cn", "smartbox.gtimg.cn"})
_UNICODE_RE = re.compile(r"\\u([0-9a-fA-F]{4})")


def parse_tencent_snapshots(text: str) -> list[QuoteSnapshot]:
    out: list[QuoteSnapshot] = []
    for raw_line in text.split("\n"):
        line = raw_line.strip()
        if not line.startswith("v_") or "=" not in line:
            continue
        symbol = line[2 : line.index("=")].strip()
        left = line.find('"')
        right = line.rfind('"')
        if left < 0 or right <= left:
            continue
        cols = line[left + 1 : right].split("~")
        if len(cols) < 31:
            continue
        bids: list[list[float | int]] = []
        asks: list[list[float | int]] = []
        for i in range(5):
            bids.append([fnum(cols[9 + i * 2]), int(fnum(cols[10 + i * 2]))])
            asks.append([fnum(cols[19 + i * 2]), int(fnum(cols[20 + i * 2]))])
        out.append(
            {
                "symbol": symbol,
                "name": cols[1],
                "code": cols[2],
                "price": fnum(cols[3]),
                "preClose": fnum(cols[4]),
                "open": fnum(cols[5]),
                "volume": int(fnum(cols[6])),
                "amount": fnum(cols[37]) if len(cols) > 37 else 0.0,
                "high": fnum(cols[33]) if len(cols) > 33 else 0.0,
                "low": fnum(cols[34]) if len(cols) > 34 else 0.0,
                "time": parse_ts14(cols[30]),
                "asks": asks,
                "bids": bids,
                "orderBookQuantityType": "snapshot",
                "orderBookQuantityUnit": "lots",
                "status": "trading",
            }
        )
    return out


def fetch_snapshots(symbols: list[str]) -> list[QuoteSnapshot]:
    norm_symbols = [normalize_symbol(s) for s in symbols if str(s).strip()]
    if not norm_symbols:
        return []
    url = "https://qt.gtimg.cn/q=" + ",".join(norm_symbols)
    text, _ = fetch_text(url, allowed_hosts=TENCENT_HOSTS, encoding="gbk", timeout=10)
    return parse_tencent_snapshots(text)


def _fetch_bars(symbol: str, period: str, count: int) -> list[Bar]:
    norm = normalize_symbol(symbol)
    url = f"https://ifzq.gtimg.cn/appstock/app/kline/mkline?param={norm},{period},,{count}"
    text, _ = fetch_text(url, allowed_hosts=TENCENT_HOSTS, timeout=12)
    doc = json.loads(text)
    node = (doc.get("data") or {}).get(norm) or {}
    rows = node.get(period) or []
    bars: list[Bar] = []
    for row in rows:
        if len(row) < 6:
            continue
        o, c, h, l, vol = (
            fnum(row[1]),
            fnum(row[2]),
            fnum(row[3]),
            fnum(row[4]),
            fnum(row[5]),
        )
        amt = fnum(row[7]) * 10000 if len(row) > 7 and fnum(row[7]) else vol * 100 * ((o + c) / 2)
        bars.append(
            {
                "time": parse_datetime_text(row[0]),
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": vol,
                "amount": amt,
            }
        )
    bars.sort(key=lambda b: b["time"])
    return bars


def fetch_intraday_bars(symbol: str) -> list[Bar]:
    return _fetch_bars(symbol, "m1", 240)


def fetch_history_bars(symbol: str, days: int = 5) -> list[Bar]:
    clamped = max(1, min(60, int(days)))
    period = "m5" if clamped <= 10 else "m15"
    count = min(640, clamped * 48)
    return _fetch_bars(symbol, period, count)


def search_stocks(keyword: str) -> list[StockSearchItem]:
    kw = str(keyword or "").strip()
    if not kw:
        return []
    url = "https://smartbox.gtimg.cn/s3/?t=all&q=" + urllib.parse.quote(kw)
    text, _ = fetch_text(url, allowed_hosts=TENCENT_HOSTS, encoding="gbk", timeout=10)
    left = text.find('"')
    right = text.rfind('"')
    if left < 0 or right <= left:
        return []
    body = _UNICODE_RE.sub(lambda m: chr(int(m.group(1), 16)), text[left + 1 : right])
    out: list[StockSearchItem] = []
    for item in body.split(";"):
        parts = item.split("~")
        if len(parts) < 3 or not parts[0] or not parts[1]:
            continue
        market = parts[0].lower()
        code = parts[1]
        out.append(
            {
                "symbol": f"{market}{code}",
                "code": code,
                "name": parts[2],
                "market": market,
                "marketType": market,
                "pinyin": parts[3] if len(parts) > 3 else "",
                "typeLabel": parts[4] if len(parts) > 4 else "",
                "securityType": "stock",
            }
        )
    return out[:20]
