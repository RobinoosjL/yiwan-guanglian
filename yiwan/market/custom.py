"""通用自定义数据接口引擎：支持 URL 模板、Header/Token、JSON 点路径与分隔符映射."""

from __future__ import annotations

import json
import time
from typing import Any

from ..http_client import fetch_text
from .models import (
    DataSourceConfig,
    QuoteSnapshot,
    fnum,
    normalize_symbol,
    parse_datetime_text,
    split_market_code,
)


def _extract_json_path(obj: Any, path: Any) -> Any:
    if path is None or path == "":
        return None
    cur = obj
    for part in str(path).split("."):
        if isinstance(cur, dict):
            cur = cur.get(part)
        elif isinstance(cur, list) and part.isdigit():
            idx = int(part)
            cur = cur[idx] if 0 <= idx < len(cur) else None
        else:
            return None
        if cur is None:
            return None
    return cur


def _extract_splitter_col(cols: list[str], idx: Any) -> Any:
    if idx is None or idx == "":
        return None
    try:
        i = int(idx)
    except (TypeError, ValueError):
        return None
    return cols[i] if 0 <= i < len(cols) else None


def render_url_template(template: str, symbol: str, token: str = "") -> str:
    norm = normalize_symbol(symbol)
    market, code = split_market_code(norm)
    return (
        str(template or "")
        .replace("{symbol}", norm)
        .replace("{market}", market)
        .replace("{code}", code)
        .replace("{token}", token)
    )


def parse_custom_payload(symbol: str, raw_text: str, cfg: DataSourceConfig) -> QuoteSnapshot:
    norm = normalize_symbol(symbol)
    _, code = split_market_code(norm)
    mapping = cfg.get("fieldMapping") or {}
    parser_type = cfg.get("parserType") or "json"
    scale = fnum(cfg.get("priceScale"), 1.0) or 1.0

    if parser_type == "splitter":
        delimiter = str(cfg.get("delimiter") or ",")
        text = raw_text.strip()
        left = text.find('"')
        right = text.rfind('"')
        if left >= 0 and right > left:
            text = text[left + 1 : right]
        cols = text.split(delimiter)

        def get_val(field: str) -> Any:
            return _extract_splitter_col(cols, mapping.get(field))
    else:
        doc = json.loads(raw_text)

        def get_val(field: str) -> Any:
            return _extract_json_path(doc, mapping.get(field))

    price = fnum(get_val("price")) * scale
    pre_close = fnum(get_val("preClose")) * scale
    open_p = fnum(get_val("open")) * scale
    high_p = fnum(get_val("high")) * scale
    low_p = fnum(get_val("low")) * scale
    volume = int(fnum(get_val("volume")))
    amount = fnum(get_val("amount"))
    name = str(get_val("name") or norm)
    ts_raw = get_val("time")
    ts_ms = parse_datetime_text(ts_raw) if ts_raw is not None else int(time.time() * 1000)

    return {
        "symbol": norm,
        "name": name,
        "code": code,
        "price": price,
        "preClose": pre_close,
        "open": open_p,
        "high": high_p,
        "low": low_p,
        "volume": volume,
        "amount": amount,
        "time": ts_ms,
        "asks": [],
        "bids": [],
        "orderBookQuantityType": "snapshot",
        "orderBookQuantityUnit": "lots",
        "status": "trading",
    }


def fetch_snapshots(symbols: list[str], cfg: DataSourceConfig) -> list[QuoteSnapshot]:
    template = str(cfg.get("urlTemplate") or "").strip()
    if not template:
        raise ValueError("自定义数据源缺少 urlTemplate")
    token = str(cfg.get("token") or "")
    raw_headers = cfg.get("headers") or {}
    headers = {
        str(k): str(v).replace("{token}", token)
        for k, v in raw_headers.items()
        if str(k).strip()
    }
    encoding = str(cfg.get("encoding") or "utf-8").strip() or "utf-8"

    out: list[QuoteSnapshot] = []
    for sym in symbols:
        if not str(sym).strip():
            continue
        url = render_url_template(template, sym, token=token)
        text, _ = fetch_text(url, headers=headers, encoding=encoding, timeout=10, allow_loopback=False)
        out.append(parse_custom_payload(sym, text, cfg))
    return out
