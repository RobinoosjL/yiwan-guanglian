# ADR-001：纯标准库后端、独立应用窗口、自定义数据源与流式 AI 架构

## 状态
已采纳

## 决策
1. **后端零第三方运行依赖**：全部基于 Python 3.11 标准库（`http.server`、`sqlite3`、`urllib`/`http.client`、`ipaddress`、`ctypes`），显著降低 PyInstaller 单文件打包体积与环境冲突。
2. **独立桌面窗口承接**：通过 Windows 命名互斥量 `Global\YiwanGuanglianSingleInstance` 防多开，默认 `--port 0` 自动申请空闲端口，优先唤起本机 Edge/Chrome `--app` 无框窗口（无则回退默认浏览器）。
3. **声明式自定义数据接口**：在内置腾讯、东方财富、新浪、麦蕊智数 4 源之外，提供 URL 模板 + JSON 点路径/分隔符映射引擎，并配套 `/api/sources/test` 在线试跑，无需改代码即可接入新行情源。
4. **OpenAI 兼容流式 AI 协议**：统一对接 `/chat/completions`（`stream: true`），经后端 SSE 透传至前端，天然兼容 DeepSeek、通义千问、OpenAI 与本地 Ollama。
