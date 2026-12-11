"""新浪行情适配器：修复买卖五档索引与日期+时间拼接解析."""

from __future__ import annotations

from ..http_client import fetch_text
from .models import QuoteSnapshot, fnum, normalize_symbol, parse_datetime_text

SINA_HOSTS = frozenset({"hq.sinajs.cn"})


def parse_sina_snapshots(text: str) -> list[QuoteSnapshot]:
    out: list[QuoteSnapshot] = []
    for raw_line in text.split("\n"):
        if "var hq_str_" not in raw_line or "=" not in raw_line:
            continue
        symbol = raw_line.split("var hq_str_", 1)[1].split("=", 1)[0].strip()
        left = raw_line.find('"')
        right = raw_line.rfind('"')
        if left < 0 or right <= left:
            continue
        cols = raw_line[left + 1 : right].split(",")
        if len(cols) < 32:
            continue
        bids: list[list[float | int]] = []
        asks: list[list[float | int]] = []
        for i in range(5):
            # 新浪字段顺序：10=买一量(股), 11=买一价 ... 18=买五量, 19=买五价
            #              20=卖一量(股), 21=卖一价 ... 28=卖五量, 29=卖五价
            bids.append([fnum(cols[11 + i * 2]), int(fnum(cols[10 + i * 2]) / 100)])
            asks.append([fnum(cols[21 + i * 2]), int(fnum(cols[20 + i * 2]) / 100)])
        ts_text = f"{cols[30].strip()} {cols[31].strip()}".strip()
        out.append(
            {
                "symbol": symbol,
                "name": cols[0],
                "code": symbol[2:] if len(symbol) > 2 else symbol,
                "price": fnum(cols[3]),
                "preClose": fnum(cols[2]),
                "open": fnum(cols[1]),
                "high": fnum(cols[4]),
                "low": fnum(cols[5]),
                "volume": int(fnum(cols[8]) / 100),
                "amount": fnum(cols[9]),
                "time": parse_datetime_text(ts_text),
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
    url = "https://hq.sinajs.cn/list=" + ",".join(norm_symbols)
    text, _ = fetch_text(
        url,
        allowed_hosts=SINA_HOSTS,
        referer="https://finance.sina.com.cn/",
        encoding="gbk",
        timeout=10,
    )
    return parse_sina_snapshots(text)
