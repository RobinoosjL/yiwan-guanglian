"""独立桌面窗口启动器：优先 Edge/Chrome --app 模式，无则回退默认浏览器."""

from __future__ import annotations

import os
import shutil
import subprocess
import webbrowser
from pathlib import Path

from .paths import user_data_dir


def _find_chromium_browser() -> str | None:
    candidates: list[str] = []
    if os.name == "nt":
        program_files = [
            os.environ.get("PROGRAMFILES(X86)", ""),
            os.environ.get("PROGRAMFILES", ""),
            os.environ.get("LOCALAPPDATA", ""),
        ]
        rel_paths = [
            r"Microsoft\Edge\Application\msedge.exe",
            r"Google\Chrome\Application\chrome.exe",
        ]
        for base in program_files:
            if not base:
                continue
            for rel in rel_paths:
                p = Path(base) / rel
                if p.is_file():
                    candidates.append(str(p))
    for name in ("msedge", "chrome", "google-chrome", "chromium"):
        found = shutil.which(name)
        if found:
            candidates.append(found)
    return candidates[0] if candidates else None


def open_app_window(url: str, *, width: int = 1480, height: int = 940) -> str:
    """打开应用窗口并返回实际使用的打开方式（'app-window' 或 'browser'）."""
    browser_exe = _find_chromium_browser()
    if browser_exe:
        profile_dir = user_data_dir() / "browser_profile"
        profile_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            browser_exe,
            f"--app={url}",
            f"--window-size={width},{height}",
            f"--user-data-dir={profile_dir}",
            "--lang=zh-CN",
            "--disable-features=Translate",
            "--disable-translate",
            "--no-first-run",
            "--no-default-browser-check",
        ]
        try:
            subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return "app-window"
        except OSError:
            pass
    webbrowser.open(url)
    return "browser"
