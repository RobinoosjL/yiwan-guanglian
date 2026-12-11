"""单实例防多开互斥锁与运行态端口记录."""

from __future__ import annotations

import json
import os
import urllib.request
from pathlib import Path
from typing import Any

from .paths import user_data_dir

MUTEX_NAME = "Global\\YiwanGuanglianSingleInstance"
ERROR_ALREADY_EXISTS = 183


def runtime_file_path() -> Path:
    return user_data_dir() / "runtime.json"


def read_running_instance() -> dict[str, Any] | None:
    path = runtime_file_path()
    if not path.is_file():
        return None
    try:
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        port = int(data.get("port") or 0)
        if port <= 0:
            return None
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1.5) as resp:
            if resp.status == 200:
                return data
    except Exception:
        return None
    return None


def write_runtime_info(port: int) -> None:
    path = runtime_file_path()
    payload = {"pid": os.getpid(), "port": port}
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh)
    tmp.replace(path)


def clear_runtime_info() -> None:
    path = runtime_file_path()
    try:
        if path.is_file():
            path.unlink()
    except OSError:
        pass


class SingleInstanceGuard:
    """Windows 下使用命名互斥量防多开，非 Windows 依赖 runtime.json 健康探测."""

    def __init__(self, mutex_name: str = MUTEX_NAME) -> None:
        self._mutex_name = mutex_name
        self._handle: int | None = None
        self.already_running: bool = False

    def acquire(self) -> bool:
        if os.name == "nt":
            import ctypes

            kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
            handle = kernel32.CreateMutexW(None, False, self._mutex_name)
            last_err = ctypes.get_last_error()
            if not handle:
                return False
            self._handle = int(handle)
            if last_err == ERROR_ALREADY_EXISTS:
                self.already_running = True
                return False
            return True

        existing = read_running_instance()
        if existing is not None:
            self.already_running = True
            return False
        return True

    def release(self) -> None:
        if os.name == "nt" and self._handle:
            import ctypes

            kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel32.CloseHandle(self._handle)
            self._handle = None
