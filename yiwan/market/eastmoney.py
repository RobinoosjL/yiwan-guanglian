"""东方财富公开接口适配器：实时五档快照、分时/K 线与股票搜索."""

from __future__ import annotations

import json
import time
import urllib.parse

from ..http_client import fetch_text
from .models import (
    Bar,
    QuoteSnapshot,
    StockSearchItem,
    fnum,
    normalize_symbol,
    parse_datetime_text,
    split_market_code,
)

EASTMONEY_HOSTS = frozenset(
    {
        "push2.eastmoney.com",
        "push2his.eastmoney.com",
        "searchapi.eastmoney.com",
    }
)


def to_secid(symbol: str) -> str:
    market, code = split_market_code(symbol)
    if market == "sh":
        return f"1.{code}"
    if market in ("sz", "bj"):
        return f"0.{code}"
    if market == "hk":
        return f"116.{code}"
    return f"0.{code}"


def parse_eastmoney_snapshot(symbol: str, doc: dict) -> QuoteSnapshot | None:
    data = doc.get("data")
    if not isinstance(data, dict):
        return None
    norm = normalize_symbol(symbol)
    _, code = split_market_code(norm)
    scale = 100.0
    bids: list[list[float | int]] = [
        [fnum(data.get("f19")) / scale, int(fnum(data.get("f20")))],
        [fnum(data.get("f17")) / scale, int(fnum(data.get("f18")))],
        [fnum(data.get("f15")) / scale, int(fnum(data.get("f16")))],
        [fnum(data.get("f13")) / scale, int(fnum(data.get("f14")))],
        [fnum(data.get("f11")) / scale, int(fnum(data.get("f12")))],
    ]
    asks: list[list[float | int]] = [
        [fnum(data.get("f39")) / scale, int(fnum(data.get("f40")))],
        [fnum(data.get("f37")) / scale, int(fnum(data.get("f38")))],
        [fnum(data.get("f35")) / scale, int(fnum(data.get("f36")))],
        [fnum(data.get("f33")) / scale, int(fnum(data.get("f34")))],
        [fnum(data.get("f31")) / scale, int(fnum(data.get("f32")))],
    ]
    ts_raw = data.get("f86")
    ts_ms = int(fnum(ts_raw)) * 1000 if fnum(ts_raw) > 1_000_000_000 else int(time.time() * 1000)
    return {
        "symbol": norm,
        "name": str(data.get("f58") or norm),
        "code": str(data.get("f57") or code),
        "price": fnum(data.get("f43")) / scale,
        "preClose": fnum(data.get("f60")) / scale,
        "open": fnum(data.get("f46")) / scale,
        "high": fnum(data.get("f44")) / scale,
        "low": fnum(data.get("f45")) / scale,
        "volume": int(fnum(data.get("f47"))),
        "amount": fnum(data.get("f48")),
        "time": ts_ms,
        "asks": asks,
        "bids": bids,
        "orderBookQuantityType": "snapshot",
        "orderBookQuantityUnit": "lots",
        "status": "trading",
    }


def fetch_snapshots(symbols: list[str]) -> list[QuoteSnapshot]:
    fields = (
        "f43,f44,f45,f46,f47,f48,f57,f58,f60,f86,"
        "f11,f12,f13,f14,f15,f16,f17,f18,f19,f20,"
        "f31,f32,f33,f34,f35,f36,f37,f38,f39,f40"
    )
    out: list[QuoteSnapshot] = []
    for raw in symbols:
        if not str(raw).strip():
            continue
        secid = to_secid(raw)
        url = (
            "https://push2.eastmoney.com/api/qt/stock/get"
            f"?secid={urllib.parse.quote(secid)}&fields={fields}&ut=fa5fd1943c7b386f172d6893dbfba10b"
        )
        text, _ = fetch_text(
            url,
            allowed_hosts=EASTMONEY_HOSTS,
            referer="https://quote.eastmoney.com/",
            timeout=10,
        )
        snap = parse_eastmoney_snapshot(raw, json.loads(text))
        if snap is not None:
            out.append(snap)
    return out


def _fetch_klines(symbol: str, klt: int, limit: int) -> list[Bar]:
    secid = to_secid(symbol)
    url = (
        "https://push2his.eastmoney.com/api/qt/stock/kline/get"
        f"?secid={urllib.parse.quote(secid)}&klt={klt}&fqt=1&lmt={limit}&end=20500101"
        "&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57"
    )
    text, _ = fetch_text(
        url,
        allowed_hosts=EASTMONEY_HOSTS,
        referer="https://quote.eastmoney.com/",
        timeout=12,
    )
    doc = json.loads(text)
    klines = ((doc.get("data") or {}).get("klines")) or []
    bars: list[Bar] = []
    for line in klines:
        parts = str(line).split(",")
        if len(parts) < 7:
            continue
        bars.append(
            {
                "time": parse_datetime_text(parts[0]),
                "open": fnum(parts[1]),
                "close": fnum(parts[2]),
                "high": fnum(parts[3]),
                "low": fnum(parts[4]),
                "volume": fnum(parts[5]),
                "amount": fnum(parts[6]),
            }
        )
    bars.sort(key=lambda b: b["time"])
    return bars


def fetch_intraday_bars(symbol: str) -> list[Bar]:
    return _fetch_klines(symbol, klt=1, limit=240)


def fetch_history_bars(symbol: str, days: int = 5) -> list[Bar]:
    clamped = max(1, min(60, int(days)))
    klt = 5 if clamped <= 10 else 15
    return _fetch_klines(symbol, klt=klt, limit=min(640, clamped * 48))


def search_stocks(keyword: str) -> list[StockSearchItem]:
    kw = str(keyword or "").strip()
    if not kw:
        return []
    url = (
        "https://searchapi.eastmoney.com/api/suggest/get"
        f"?input={urllib.parse.quote(kw)}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=20"
    )
    text, _ = fetch_text(
        url,
        allowed_hosts=EASTMONEY_HOSTS,
        referer="https://quote.eastmoney.com/",
        timeout=10,
    )
    doc = json.loads(text)
    rows = ((doc.get("QuotationCodeTable") or {}).get("Data")) or []
    out: list[StockSearchItem] = []
    for row in rows:
        code = str(row.get("Code") or "").strip()
        mkt_num = str(row.get("MktNum") or "").strip()
        if not code:
            continue
        market = "sh" if mkt_num == "1" else "sz"
        out.append(
            {
                "symbol": f"{market}{code}",
                "code": code,
                "name": str(row.get("Name") or code),
                "market": market,
                "marketType": market,
                "pinyin": str(row.get("PinYin") or ""),
                "typeLabel": str(row.get("SecurityTypeName") or ""),
                "securityType": "stock",
            }
        )
    return out[:20]
