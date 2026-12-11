"""线程安全配置加载：远程回退 + 本地 config.json."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

from .http_client import fetch_text
from .paths import local_config_path

CONFIG_URLS = (
    "https://gitee.com/yualgo/stock_algorithmic_sentinel_open/raw/master/config.json",
    "https://stocksentinel.cupwx.com/config.json",
)
CONFIG_ALLOWED_HOSTS = frozenset({"gitee.com", "stocksentinel.cupwx.com"})

DEFAULT_CONFIG: dict[str, Any] = {
    "dataSource": "web",
    "marketData": {
        "defaults": {"realtime": "tencent", "history": "tencent"},
        "updateInterval": {"realtime": 3000, "history": 60000},
    },
}


class ConfigStore:
    def __init__(self, ttl_seconds: float = 120.0) -> None:
        self._ttl = ttl_seconds
        self._lock = threading.Lock()
        self._data: dict[str, Any] | None = None
        self._ts: float = 0.0
        self._server_date: str = ""

    def load(self, force: bool = False, allow_remote: bool = True) -> tuple[dict[str, Any], str]:
        now = time.time()
        with self._lock:
            if not force and self._data is not None and (now - self._ts) < self._ttl:
                return dict(self._data), self._server_date

        data: dict[str, Any] | None = None
        server_date = ""

        if allow_remote:
            for url in CONFIG_URLS:
                try:
                    text, date = fetch_text(url, allowed_hosts=CONFIG_ALLOWED_HOSTS, timeout=6)
                    parsed = json.loads(text)
                    if isinstance(parsed, dict):
                        data = parsed
                        server_date = date
                        break
                except Exception:
                    continue

        if data is None:
            cfg_path = local_config_path()
            if cfg_path.is_file():
                with cfg_path.open("r", encoding="utf-8") as fh:
                    parsed = json.load(fh)
                if isinstance(parsed, dict):
                    data = parsed

        if data is None:
            data = dict(DEFAULT_CONFIG)

        with self._lock:
            self._data = data
            self._ts = now
            self._server_date = server_date
            return dict(data), server_date


config_store = ConfigStore()
