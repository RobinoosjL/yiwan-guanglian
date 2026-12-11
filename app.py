#!/usr/bin/env python3
"""亿万光联 — 本地量化盯盘、多数据源与 AI 分析桌面应用入口."""

from __future__ import annotations

import argparse
import sys
import threading

from yiwan import APP_NAME, APP_VERSION
from yiwan.launcher import open_app_window
from yiwan.server import create_server
from yiwan.single_instance import (
    SingleInstanceGuard,
    clear_runtime_info,
    read_running_instance,
    write_runtime_info,
)
from yiwan.storage import StateStore


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=f"{APP_NAME} v{APP_VERSION}")
    parser.add_argument("--port", type=int, default=0, help="监听端口，默认 0 自动分配空闲端口")
    parser.add_argument("--no-open", action="store_true", help="仅启动服务，不自动打开桌面窗口")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    guard = SingleInstanceGuard()
    if not guard.acquire():
        existing = read_running_instance()
        if existing and existing.get("port"):
            url = f"http://127.0.0.1:{existing['port']}/"
            print(f"{APP_NAME} 已在运行中: {url}")
            if not args.no_open:
                open_app_window(url)
            return 0
        print(f"{APP_NAME} 已有实例正在启动，请稍候重试。", file=sys.stderr)
        return 0

    store = StateStore()
    server = create_server(args.port, store=store)
    actual_port = server.server_address[1]
    url = f"http://127.0.0.1:{actual_port}/"
    write_runtime_info(actual_port)
    print(f"{APP_NAME} v{APP_VERSION} 已启动: {url}")

    if not args.no_open:
        threading.Timer(0.25, lambda: open_app_window(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        clear_runtime_info()
        server.server_close()
        store.close()
        guard.release()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
