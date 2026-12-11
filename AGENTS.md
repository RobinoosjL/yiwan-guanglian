# AGENTS.md

## 隐性约束与外部接口细节
- 腾讯 (`qt.gtimg.cn`) 与新浪 (`hq.sinajs.cn`) 实时接口返回 GBK 编码；新浪五档字段为 `10=买一量(股), 11=买一价 ... 18/19=买五`，`20=卖一量(股), 21=卖一价 ... 28/29=卖五`，日期在 `30` 列、时间在 `31` 列（详见 `yiwan/market/sina.py`）。
- 东方财富公开快照接口 (`push2.eastmoney.com/api/qt/stock/get`) 使用 `1.<code>`（沪）/`0.<code>`（深/北）作为 `secid`，价格字段以分为单位需除以 `100`（详见 `yiwan/market/eastmoney.py`）。
- 麦蕊智数 (`api.mairui.club`) 需要用户本地配置 `licence`，不内置在仓库中（详见 `yiwan/market/mairui.py`）。
- PyInstaller 单文件运行时只读静态资源位于 `sys._MEIPASS`，用户持久化 SQLite 数据库位于 `%APPDATA%/YiwanGuanglian/yiwan_guanglian.db`（可通过环境变量 `YIWAN_DATA_DIR` 覆盖，详见 `yiwan/paths.py`）。
- `yiwan/http_client.py` 对外部数据源与 Webhook 拦截私网与回环 IP；AI 接口单独允许 `127.0.0.1`/`localhost`（支持本地 Ollama），仍拦截 `169.254.0.0/16` 与局域网私网段。

## 关键真实路径
- 入口：`app.py`
- 后端服务与 API：`yiwan/server.py`、`yiwan/storage.py`
- 行情适配：`yiwan/market/tencent.py`、`yiwan/market/sina.py`、`yiwan/market/eastmoney.py`、`yiwan/market/mairui.py`、`yiwan/market/custom.py`
- AI 模块：`yiwan/ai/context.py`、`yiwan/ai/client.py`
- 前端运行目录：`web/`（保留原版策略与回测前端，通过 `web/tauri_bridge.js` 对接 `/__invoke`，通过 `web/yiwan_studio.js` 注入亿万光联品牌、AI 深度分析与自定义数据源抽屉）
- 独立新版前端源码参考：`frontend/src/App.tsx`
- 测试：`tests/`
- 打包配置：`build.spec`
