# 亿万光联（Yiwan Guanglian）v4.0.0

本地运行的 A 股量化多策略盯盘、多数据源接入与 AI 深度分析桌面应用。后端基于 **纯 Python 3.11+ 标准库**（零第三方运行依赖），本地 SQLite 持久化，隐私与密钥不上传云端。

## 核心特性

- **量化多策略与回测工作台**：内置神奇九转、主力虚假撤单、主力托压单、异动哨兵与自定义策略编辑器，支持快速回测、回测报告、五档盘口与 `VOL / MACD / KDJ / RSI / CCI` 副图，不限监控标的数量。
- **独立可折叠「自选股列表」侧栏**：位于界面最左侧，内置股票搜索添加、3 秒实时行情刷新与红涨绿跌展示，点击一键切换主界面标的。
- **AI 深度分析（OpenAI 兼容流式协议）**：
  - 兼容 DeepSeek、通义千问、硅基流动、OpenAI 及本地 Ollama。
  - 自动汇总当前标的的实时五档、分时/K 线统计、页面已启用策略与实时信号流，支持 SSE 流式输出、Markdown 排版、多轮追问与会话持久化。
- **多数据源与自定义数据接口**：
  - 内置 **腾讯行情**、**东方财富公开接口**、**新浪行情**、**麦蕊智数**（本地填写 Licence 启用）四源，支持主备源自动降级。
  - 支持声明式通用自定义数据接口（URL 模板 `{symbol}/{market}/{code}/{token}`、JSON 点路径 / 分隔符映射、价格缩放因子、自定义请求头）与在线试跑。
- **本地桌面与安全边界**：
  - 仅监听 `127.0.0.1` 随机空闲端口，Windows 命名互斥量防多开。
  - 优先唤起本机 Edge / Chrome `--app` 独立无框窗口（强制中文且禁用翻译弹窗），无则回退默认浏览器。
  - 外联数据源与 Webhook 经 DNS 解析拦截私网、回环及云元数据 IP（SSRF 防护）；API Key / Licence 本地加密脱敏展示。

## 快速运行

### 环境要求
- Python `>= 3.11`（无需额外 `pip install` 第三方运行依赖）

### 源码启动
```bash
python app.py
```

常用参数：
- `--port <端口>`：指定监听端口（默认 `0` 自动分配空闲端口）
- `--no-open`：仅启动本地服务，不自动弹出应用窗口

## 运行测试

```bash
python -m unittest discover -s tests -v
```

## 打包为 Windows 单文件 `.exe`

安装开发期打包工具 `PyInstaller` 后执行：

```bash
pip install pyinstaller
pyinstaller --clean -y build.spec
```

打包产物位于 `dist/亿万光联.exe`。

## 数据存储目录

运行期用户数据（自选股、AI 配置与历史会话、自定义数据源、Webhook 设置）保存在本机：
- Windows：`%APPDATA%\YiwanGuanglian\yiwan_guanglian.db`
- Linux / macOS：`~/.yiwan_guanglian/yiwan_guanglian.db`
- 可通过环境变量 `YIWAN_DATA_DIR` 自定义目录。

## 免责声明

本项目仅供量化技术学习与研究交流使用，不接入券商实盘下单，AI 分析与策略信号不构成任何投资建议。股市有风险，决策需谨慎。
