"""SQLite 本地状态持久化（WAL 模式 + 线程锁），保存自选股、策略、数据源、告警与 AI 会话."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from .market.models import DataSourceConfig, normalize_symbol
from .paths import user_data_dir

BUILTIN_SOURCES: list[DataSourceConfig] = [
    {
        "id": "tencent",
        "name": "腾讯行情（内置）",
        "kind": "builtin",
        "adapter": "tencent",
        "enabled": True,
        "isDefaultRealtime": True,
        "isDefaultHistory": True,
        "urlTemplate": "https://qt.gtimg.cn/q={symbol}",
        "encoding": "gbk",
        "parserType": "splitter",
        "delimiter": "~",
        "priceScale": 1.0,
        "token": "",
        "headers": {},
        "fieldMapping": {},
        "description": "支持 A 股实时五档、分时、多日 K 线及搜索，免 Key。",
    },
    {
        "id": "eastmoney",
        "name": "东方财富公开接口（内置）",
        "kind": "builtin",
        "adapter": "eastmoney",
        "enabled": True,
        "isDefaultRealtime": False,
        "isDefaultHistory": False,
        "urlTemplate": "https://push2.eastmoney.com/api/qt/stock/get?secid={secid}",
        "encoding": "utf-8",
        "parserType": "json",
        "delimiter": ",",
        "priceScale": 0.01,
        "token": "",
        "headers": {},
        "fieldMapping": {},
        "description": "东方财富公开实时五档、分时/K 线与股票搜索，免 Key。",
    },
    {
        "id": "sina",
        "name": "新浪行情（内置）",
        "kind": "builtin",
        "adapter": "sina",
        "enabled": True,
        "isDefaultRealtime": False,
        "isDefaultHistory": False,
        "urlTemplate": "https://hq.sinajs.cn/list={symbol}",
        "encoding": "gbk",
        "parserType": "splitter",
        "delimiter": ",",
        "priceScale": 1.0,
        "token": "",
        "headers": {"Referer": "https://finance.sina.com.cn/"},
        "fieldMapping": {},
        "description": "新浪实时五档行情备用源，免 Key。",
    },
    {
        "id": "mairui",
        "name": "麦蕊智数（内置模板）",
        "kind": "builtin",
        "adapter": "mairui",
        "enabled": False,
        "isDefaultRealtime": False,
        "isDefaultHistory": False,
        "urlTemplate": "https://api.mairui.club/hsrl/ssjy/{code}/{token}",
        "encoding": "utf-8",
        "parserType": "json",
        "delimiter": ",",
        "priceScale": 1.0,
        "token": "",
        "headers": {},
        "fieldMapping": {},
        "description": "需填入麦蕊智数 Licence 后启用，支持实时交易与分钟 K 线。",
    },
]

DEFAULT_WEBHOOK: dict[str, Any] = {
    "url": "",
    "enabled": False,
    "secret": "",
}

DEFAULT_AI_CONFIG: dict[str, Any] = {
    "baseUrl": "https://api.deepseek.com/v1",
    "apiKey": "",
    "model": "deepseek-chat",
    "temperature": 0.3,
    "maxTokens": 2048,
    "systemPrompt": (
        "你是「亿万光联」内置的量化盯盘分析助手。请基于提供的实时盘口、分时/K线统计与策略告警，"
        "从趋势结构、量价配合、关键支撑阻力位及风险提示四个维度给出客观、精炼的结构化分析。"
        "严禁编造未提供的数据，文末提醒仅供参考、不构成投资建议。"
    ),
}

DEFAULT_WATCHLIST: list[dict[str, str]] = [
    {"symbol": "sh600519", "name": "贵州茅台"},
    {"symbol": "sz300750", "name": "宁德时代"},
    {"symbol": "sh000001", "name": "上证指数"},
]


def mask_secret(secret: str) -> str:
    s = str(secret or "").strip()
    if not s:
        return ""
    if len(s) <= 8:
        return "***"
    return f"{s[:3]}***{s[-4:]}"


class StateStore:
    def __init__(self, db_path: Path | None = None) -> None:
        self._path = db_path or (user_data_dir() / "yiwan_guanglian.db")
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self._path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _init_schema(self) -> None:
        with self._lock:
            cur = self._conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL;")
            cur.execute("PRAGMA foreign_keys=ON;")
            cur.executescript(
                """
                CREATE TABLE IF NOT EXISTS kv_store (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS strategies (
                    id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS data_sources (
                    id TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS alerts (
                    id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    rule_id TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    triggered_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_alerts_time ON alerts(triggered_at DESC);
                CREATE TABLE IF NOT EXISTS ai_sessions (
                    id TEXT PRIMARY KEY,
                    symbol TEXT NOT NULL,
                    title TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_ai_sessions_updated ON ai_sessions(updated_at DESC);
                CREATE TABLE IF NOT EXISTS ai_messages (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    context_summary TEXT NOT NULL DEFAULT '',
                    created_at INTEGER NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES ai_sessions(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON ai_messages(session_id, created_at ASC);
                """
            )
            now = int(time.time() * 1000)
            if cur.execute("SELECT 1 FROM kv_store WHERE key = 'watchlist'").fetchone() is None:
                cur.execute(
                    "INSERT INTO kv_store(key, value, updated_at) VALUES(?, ?, ?)",
                    ("watchlist", json.dumps(DEFAULT_WATCHLIST, ensure_ascii=False), now),
                )
            if cur.execute("SELECT 1 FROM kv_store WHERE key = 'webhook'").fetchone() is None:
                cur.execute(
                    "INSERT INTO kv_store(key, value, updated_at) VALUES(?, ?, ?)",
                    ("webhook", json.dumps(DEFAULT_WEBHOOK, ensure_ascii=False), now),
                )
            if cur.execute("SELECT 1 FROM kv_store WHERE key = 'ai_config'").fetchone() is None:
                cur.execute(
                    "INSERT INTO kv_store(key, value, updated_at) VALUES(?, ?, ?)",
                    ("ai_config", json.dumps(DEFAULT_AI_CONFIG, ensure_ascii=False), now),
                )
            for src in BUILTIN_SOURCES:
                if cur.execute("SELECT 1 FROM data_sources WHERE id = ?", (src["id"],)).fetchone() is None:
                    cur.execute(
                        "INSERT INTO data_sources(id, payload, updated_at) VALUES(?, ?, ?)",
                        (src["id"], json.dumps(src, ensure_ascii=False), now),
                    )
            self._conn.commit()

    # ---- watchlist ----
    def get_watchlist(self) -> list[dict[str, str]]:
        with self._lock:
            row = self._conn.execute("SELECT value FROM kv_store WHERE key = 'watchlist'").fetchone()
            return json.loads(row["value"]) if row else []

    def save_watchlist(self, items: list[dict[str, Any]]) -> list[dict[str, str]]:
        cleaned: list[dict[str, str]] = []
        seen: set[str] = set()
        for item in items:
            sym = normalize_symbol(str(item.get("symbol") or ""))
            if sym in seen:
                continue
            seen.add(sym)
            cleaned.append({"symbol": sym, "name": str(item.get("name") or sym).strip()})
        now = int(time.time() * 1000)
        with self._lock:
            self._conn.execute(
                "INSERT OR REPLACE INTO kv_store(key, value, updated_at) VALUES('watchlist', ?, ?)",
                (json.dumps(cleaned, ensure_ascii=False), now),
            )
            self._conn.commit()
        return cleaned

    # ---- strategies ----
    def list_strategies(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute("SELECT payload FROM strategies ORDER BY updated_at DESC").fetchall()
            return [json.loads(r["payload"]) for r in rows]

    def create_strategy(self, data: dict[str, Any]) -> dict[str, Any]:
        rule = self._normalize_strategy(data, rule_id=f"rule_{uuid.uuid4().hex[:10]}")
        now = int(time.time() * 1000)
        with self._lock:
            self._conn.execute(
                "INSERT INTO strategies(id, payload, updated_at) VALUES(?, ?, ?)",
                (rule["id"], json.dumps(rule, ensure_ascii=False), now),
            )
            self._conn.commit()
        return rule

    def update_strategy(self, rule_id: str, data: dict[str, Any]) -> dict[str, Any] | None:
        with self._lock:
            existing = self._conn.execute("SELECT payload FROM strategies WHERE id = ?", (rule_id,)).fetchone()
            if existing is None:
                return None
            prev = json.loads(existing["payload"])
            rule = self._normalize_strategy(data, rule_id=rule_id, prev=prev)
            now = int(time.time() * 1000)
            self._conn.execute(
                "UPDATE strategies SET payload = ?, updated_at = ? WHERE id = ?",
                (json.dumps(rule, ensure_ascii=False), now, rule_id),
            )
            self._conn.commit()
            return rule

    def delete_strategy(self, rule_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM strategies WHERE id = ?", (rule_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def touch_strategy_triggered(self, rule_id: str, ts_ms: int) -> None:
        with self._lock:
            row = self._conn.execute("SELECT payload FROM strategies WHERE id = ?", (rule_id,)).fetchone()
            if row is None:
                return
            rule = json.loads(row["payload"])
            rule["lastTriggeredAt"] = ts_ms
            self._conn.execute(
                "UPDATE strategies SET payload = ?, updated_at = ? WHERE id = ?",
                (json.dumps(rule, ensure_ascii=False), ts_ms, rule_id),
            )
            self._conn.commit()

    def _normalize_strategy(
        self,
        data: dict[str, Any],
        *,
        rule_id: str,
        prev: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        symbol = normalize_symbol(str(data.get("symbol") or ""))
        name = str(data.get("name") or "").strip() or f"{symbol} 策略"
        metric = str(data.get("metric") or "price")
        if metric not in ("price", "changePct", "volume", "bid1Vol", "ask1Vol"):
            raise ValueError(f"不支持的监控指标: {metric}")
        operator = str(data.get("operator") or ">=")
        if operator not in (">=", "<=", ">", "<"):
            raise ValueError(f"不支持的比较符: {operator}")
        threshold = float(data["threshold"])
        cooldown = max(5, min(86400, int(data.get("cooldownSec", 60))))
        enabled = bool(data.get("enabled", True))
        notify_webhook = bool(data.get("notifyWebhook", True))
        return {
            "id": rule_id,
            "name": name,
            "symbol": symbol,
            "metric": metric,
            "operator": operator,
            "threshold": threshold,
            "cooldownSec": cooldown,
            "enabled": enabled,
            "notifyWebhook": notify_webhook,
            "lastTriggeredAt": (prev or {}).get("lastTriggeredAt", 0),
        }

    # ---- alerts ----
    def add_alert(self, alert: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO alerts(id, symbol, rule_id, payload, triggered_at) VALUES(?, ?, ?, ?, ?)",
                (
                    alert["id"],
                    alert["symbol"],
                    alert["ruleId"],
                    json.dumps(alert, ensure_ascii=False),
                    int(alert["triggeredAt"]),
                ),
            )
            self._conn.commit()

    def list_alerts(self, limit: int = 100) -> list[dict[str, Any]]:
        clamped = max(1, min(500, int(limit)))
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload FROM alerts ORDER BY triggered_at DESC LIMIT ?",
                (clamped,),
            ).fetchall()
            return [json.loads(r["payload"]) for r in rows]

    # ---- data sources ----
    def list_sources(self, *, mask_tokens: bool = False) -> list[DataSourceConfig]:
        with self._lock:
            rows = self._conn.execute("SELECT payload FROM data_sources ORDER BY updated_at ASC").fetchall()
            items: list[DataSourceConfig] = [json.loads(r["payload"]) for r in rows]
        order = {"tencent": 0, "eastmoney": 1, "sina": 2, "mairui": 3}
        items.sort(key=lambda s: (0 if s.get("kind") == "builtin" else 1, order.get(str(s.get("id")), 99), str(s.get("name"))))
        if mask_tokens:
            masked_items: list[DataSourceConfig] = []
            for item in items:
                copy = dict(item)
                raw_tok = str(copy.get("token") or "")
                copy["hasToken"] = bool(raw_tok)  # type: ignore[typeddict-unknown-key]
                copy["token"] = mask_secret(raw_tok)
                masked_items.append(copy)  # type: ignore[arg-type]
            return masked_items
        return items

    def get_source(self, source_id: str) -> DataSourceConfig | None:
        with self._lock:
            row = self._conn.execute("SELECT payload FROM data_sources WHERE id = ?", (source_id,)).fetchone()
            return json.loads(row["payload"]) if row else None

    def create_custom_source(self, data: dict[str, Any]) -> DataSourceConfig:
        sid = f"custom_{uuid.uuid4().hex[:8]}"
        src = self._normalize_source(data, source_id=sid, kind="custom", prev=None)
        now = int(time.time() * 1000)
        with self._lock:
            if src.get("isDefaultRealtime"):
                self._clear_default_flag("isDefaultRealtime")
            self._conn.execute(
                "INSERT INTO data_sources(id, payload, updated_at) VALUES(?, ?, ?)",
                (sid, json.dumps(src, ensure_ascii=False), now),
            )
            self._conn.commit()
        return src

    def update_source(self, source_id: str, data: dict[str, Any]) -> DataSourceConfig | None:
        with self._lock:
            row = self._conn.execute("SELECT payload FROM data_sources WHERE id = ?", (source_id,)).fetchone()
            if row is None:
                return None
            prev: DataSourceConfig = json.loads(row["payload"])
            kind = "builtin" if prev.get("kind") == "builtin" else "custom"
            src = self._normalize_source(data, source_id=source_id, kind=kind, prev=prev)
            if src.get("isDefaultRealtime"):
                self._clear_default_flag("isDefaultRealtime", exclude_id=source_id)
            if src.get("isDefaultHistory"):
                self._clear_default_flag("isDefaultHistory", exclude_id=source_id)
            now = int(time.time() * 1000)
            self._conn.execute(
                "UPDATE data_sources SET payload = ?, updated_at = ? WHERE id = ?",
                (json.dumps(src, ensure_ascii=False), now, source_id),
            )
            self._conn.commit()
            return src

    def delete_custom_source(self, source_id: str) -> bool:
        with self._lock:
            row = self._conn.execute("SELECT payload FROM data_sources WHERE id = ?", (source_id,)).fetchone()
            if row is None:
                return False
            prev = json.loads(row["payload"])
            if prev.get("kind") == "builtin":
                raise ValueError("内置数据源不可删除")
            cur = self._conn.execute("DELETE FROM data_sources WHERE id = ?", (source_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def _clear_default_flag(self, flag: str, exclude_id: str | None = None) -> None:
        rows = self._conn.execute("SELECT id, payload FROM data_sources").fetchall()
        now = int(time.time() * 1000)
        for row in rows:
            if exclude_id and row["id"] == exclude_id:
                continue
            item = json.loads(row["payload"])
            if item.get(flag):
                item[flag] = False
                self._conn.execute(
                    "UPDATE data_sources SET payload = ?, updated_at = ? WHERE id = ?",
                    (json.dumps(item, ensure_ascii=False), now, row["id"]),
                )

    def _normalize_source(
        self,
        data: dict[str, Any],
        *,
        source_id: str,
        kind: str,
        prev: DataSourceConfig | None,
    ) -> DataSourceConfig:
        name = str(data.get("name") or (prev or {}).get("name") or "").strip()
        if not name:
            raise ValueError("数据源名称不能为空")
        adapter = str((prev or {}).get("adapter") or "custom") if kind == "builtin" else "custom"
        url_tpl = str(data.get("urlTemplate") if "urlTemplate" in data else (prev or {}).get("urlTemplate", "")).strip()
        if kind == "custom" and not url_tpl.startswith(("http://", "https://")):
            raise ValueError("自定义数据源 URL 模板必须以 http:// 或 https:// 开头")

        incoming_token = data.get("token")
        if incoming_token is None or "***" in str(incoming_token):
            token = str((prev or {}).get("token") or "")
        else:
            token = str(incoming_token).strip()

        parser_type = str(data.get("parserType") or (prev or {}).get("parserType") or "json")
        if parser_type not in ("json", "splitter"):
            raise ValueError("parserType 仅支持 json 或 splitter")

        return {
            "id": source_id,
            "name": name,
            "kind": "builtin" if kind == "builtin" else "custom",
            "adapter": adapter,  # type: ignore[typeddict-item]
            "enabled": bool(data.get("enabled", (prev or {}).get("enabled", True))),
            "isDefaultRealtime": bool(data.get("isDefaultRealtime", (prev or {}).get("isDefaultRealtime", False))),
            "isDefaultHistory": bool(data.get("isDefaultHistory", (prev or {}).get("isDefaultHistory", False))),
            "urlTemplate": url_tpl,
            "encoding": str(data.get("encoding") or (prev or {}).get("encoding") or "utf-8"),
            "parserType": parser_type,  # type: ignore[typeddict-item]
            "delimiter": str(data.get("delimiter") or (prev or {}).get("delimiter") or ","),
            "priceScale": float(data.get("priceScale", (prev or {}).get("priceScale", 1.0)) or 1.0),
            "token": token,
            "headers": dict(data.get("headers") if isinstance(data.get("headers"), dict) else (prev or {}).get("headers", {})),
            "fieldMapping": dict(
                data.get("fieldMapping")
                if isinstance(data.get("fieldMapping"), dict)
                else (prev or {}).get("fieldMapping", {})
            ),
            "description": str(data.get("description") if "description" in data else (prev or {}).get("description", "")),
        }

    # ---- webhook ----
    def get_webhook(self, *, mask: bool = False) -> dict[str, Any]:
        with self._lock:
            row = self._conn.execute("SELECT value FROM kv_store WHERE key = 'webhook'").fetchone()
            cfg = json.loads(row["value"]) if row else dict(DEFAULT_WEBHOOK)
        if mask:
            out = dict(cfg)
            out["hasSecret"] = bool(out.get("secret"))
            out["secret"] = mask_secret(str(out.get("secret") or ""))
            return out
        return cfg

    def save_webhook(self, data: dict[str, Any]) -> dict[str, Any]:
        prev = self.get_webhook(mask=False)
        url = str(data.get("url") or "").strip()
        enabled = bool(data.get("enabled", False))
        incoming_secret = data.get("secret")
        if incoming_secret is None or "***" in str(incoming_secret):
            secret = str(prev.get("secret") or "")
        else:
            secret = str(incoming_secret).strip()
        cfg = {"url": url, "enabled": enabled, "secret": secret}
        now = int(time.time() * 1000)
        with self._lock:
            self._conn.execute(
                "INSERT OR REPLACE INTO kv_store(key, value, updated_at) VALUES('webhook', ?, ?)",
                (json.dumps(cfg, ensure_ascii=False), now),
            )
            self._conn.commit()
        return self.get_webhook(mask=True)

    # ---- AI config & sessions ----
    def get_ai_config(self, *, mask: bool = False) -> dict[str, Any]:
        with self._lock:
            row = self._conn.execute("SELECT value FROM kv_store WHERE key = 'ai_config'").fetchone()
            cfg = json.loads(row["value"]) if row else dict(DEFAULT_AI_CONFIG)
        if mask:
            out = dict(cfg)
            out["hasApiKey"] = bool(out.get("apiKey"))
            out["apiKey"] = mask_secret(str(out.get("apiKey") or ""))
            return out
        return cfg

    def save_ai_config(self, data: dict[str, Any]) -> dict[str, Any]:
        prev = self.get_ai_config(mask=False)
        base_url = str(data.get("baseUrl") or prev.get("baseUrl") or "").strip().rstrip("/")
        model = str(data.get("model") or prev.get("model") or "").strip()
        if not base_url.startswith(("http://", "https://")):
            raise ValueError("AI Base URL 必须以 http:// 或 https:// 开头")
        if not model:
            raise ValueError("AI 模型名称不能为空")
        incoming_key = data.get("apiKey")
        if incoming_key is None or "***" in str(incoming_key):
            api_key = str(prev.get("apiKey") or "")
        else:
            api_key = str(incoming_key).strip()
        cfg = {
            "baseUrl": base_url,
            "apiKey": api_key,
            "model": model,
            "temperature": max(0.0, min(2.0, float(data.get("temperature", prev.get("temperature", 0.3))))),
            "maxTokens": max(128, min(16384, int(data.get("maxTokens", prev.get("maxTokens", 2048))))),
            "systemPrompt": str(data.get("systemPrompt") if "systemPrompt" in data else prev.get("systemPrompt", "")),
        }
        now = int(time.time() * 1000)
        with self._lock:
            self._conn.execute(
                "INSERT OR REPLACE INTO kv_store(key, value, updated_at) VALUES('ai_config', ?, ?)",
                (json.dumps(cfg, ensure_ascii=False), now),
            )
            self._conn.commit()
        return self.get_ai_config(mask=True)

    def create_ai_session(self, symbol: str, title: str) -> dict[str, Any]:
        sid = f"ai_{uuid.uuid4().hex[:10]}"
        now = int(time.time() * 1000)
        clean_title = (title.strip()[:48] or f"{symbol} 分析")
        with self._lock:
            self._conn.execute(
                "INSERT INTO ai_sessions(id, symbol, title, created_at, updated_at) VALUES(?, ?, ?, ?, ?)",
                (sid, symbol, clean_title, now, now),
            )
            self._conn.commit()
        return {"id": sid, "symbol": symbol, "title": clean_title, "createdAt": now, "updatedAt": now}

    def list_ai_sessions(self, symbol: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if symbol:
                rows = self._conn.execute(
                    "SELECT id, symbol, title, created_at, updated_at FROM ai_sessions WHERE symbol = ? ORDER BY updated_at DESC LIMIT 50",
                    (symbol,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT id, symbol, title, created_at, updated_at FROM ai_sessions ORDER BY updated_at DESC LIMIT 50"
                ).fetchall()
        return [
            {
                "id": r["id"],
                "symbol": r["symbol"],
                "title": r["title"],
                "createdAt": r["created_at"],
                "updatedAt": r["updated_at"],
            }
            for r in rows
        ]

    def get_ai_session(self, session_id: str) -> tuple[dict[str, Any], list[dict[str, Any]]] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT id, symbol, title, created_at, updated_at FROM ai_sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
            if row is None:
                return None
            msg_rows = self._conn.execute(
                "SELECT id, role, content, context_summary, created_at FROM ai_messages WHERE session_id = ? ORDER BY created_at ASC",
                (session_id,),
            ).fetchall()
        session = {
            "id": row["id"],
            "symbol": row["symbol"],
            "title": row["title"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
        messages = [
            {
                "id": m["id"],
                "role": m["role"],
                "content": m["content"],
                "contextSummary": m["context_summary"],
                "createdAt": m["created_at"],
            }
            for m in msg_rows
        ]
        return session, messages

    def add_ai_message(
        self,
        session_id: str,
        role: str,
        content: str,
        context_summary: str = "",
    ) -> dict[str, Any]:
        mid = f"msg_{uuid.uuid4().hex[:10]}"
        now = int(time.time() * 1000)
        with self._lock:
            self._conn.execute(
                "INSERT INTO ai_messages(id, session_id, role, content, context_summary, created_at) VALUES(?, ?, ?, ?, ?, ?)",
                (mid, session_id, role, content, context_summary, now),
            )
            self._conn.execute(
                "UPDATE ai_sessions SET updated_at = ? WHERE id = ?",
                (now, session_id),
            )
            self._conn.commit()
        return {
            "id": mid,
            "role": role,
            "content": content,
            "contextSummary": context_summary,
            "createdAt": now,
        }

    def delete_ai_session(self, session_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM ai_sessions WHERE id = ?", (session_id,))
            self._conn.commit()
            return cur.rowcount > 0
