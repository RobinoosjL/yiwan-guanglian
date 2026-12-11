"""路径定位：兼容源码运行与 PyInstaller 单文件打包."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from . import APP_SLUG

BASE_DIR = Path(__file__).resolve().parent.parent


def resource_path(rel: str) -> Path:
    """定位只读打包资源（web/、config.json）."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(getattr(sys, "_MEIPASS")) / rel
    return BASE_DIR / rel


def user_data_dir() -> Path:
    """定位持久化用户数据目录，确保单文件 exe 运行后数据不丢."""
    override = os.environ.get("YIWAN_DATA_DIR", "").strip()
    if override:
        target = Path(override)
    elif os.name == "nt":
        appdata = os.environ.get("APPDATA", "").strip()
        target = (Path(appdata) / APP_SLUG) if appdata else (Path.home() / f".{APP_SLUG.lower()}")
    else:
        target = Path.home() / f".{APP_SLUG.lower()}"
    target.mkdir(parents=True, exist_ok=True)
    return target


def web_dir() -> Path:
    return resource_path("web")


def local_config_path() -> Path:
    return resource_path("config.json")
