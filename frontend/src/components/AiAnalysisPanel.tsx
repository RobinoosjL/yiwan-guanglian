import { useEffect, useRef, useState } from 'react';
import { Bot, Plus, Send, Settings2, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { AiConfig, AiMessage, AiSession, WatchlistItem } from '../types/domain';

interface Props {
  selectedSymbol: string;
  watchlist: WatchlistItem[];
  aiConfig: AiConfig;
  onSaveConfig: (cfg: Partial<AiConfig>) => Promise<void>;
}

const PRESETS = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  {
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
];

export function AiAnalysisPanel({ selectedSymbol, watchlist, aiConfig, onSaveConfig }: Props) {
  const [sessions, setSessions] = useState<AiSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [targetSymbol, setTargetSymbol] = useState(selectedSymbol || 'sh600519');
  const [input, setInput] = useState('');
  const [includeCtx, setIncludeCtx] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [showConfig, setShowConfig] = useState(false);

  // config form
  const [baseUrl, setBaseUrl] = useState(aiConfig.baseUrl);
  const [apiKey, setApiKey] = useState(aiConfig.apiKey);
  const [model, setModel] = useState(aiConfig.model);
  const [temperature, setTemperature] = useState(String(aiConfig.temperature));
  const [cfgMsg, setCfgMsg] = useState('');
  const [cfgErr, setCfgErr] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedSymbol) setTargetSymbol(selectedSymbol);
  }, [selectedSymbol]);

  const loadSessions = async () => {
    try {
      const res = await api.listAiSessions();
      setSessions(res.items);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const selectSession = async (sid: string) => {
    setActiveSessionId(sid);
    setStreamError('');
    try {
      const res = await api.getAiSession(sid);
      setTargetSymbol(res.session.symbol);
      setMessages(res.messages);
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : '加载会话失败');
    }
  };

  const handleDeleteSession = async (sid: string) => {
    await api.deleteAiSession(sid);
    if (activeSessionId === sid) {
      setActiveSessionId('');
      setMessages([]);
    }
    await loadSessions();
  };

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || streaming) return;
    setStreaming(true);
    setStreamError('');

    const tempUserId = `tmp-u-${Date.now()}`;
    const tempBotId = `tmp-a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: q, contextSummary: '', createdAt: Date.now() },
      { id: tempBotId, role: 'assistant', content: '', contextSummary: '', createdAt: Date.now() },
    ]);
    setInput('');

    try {
      await api.streamAiChat(
        {
          sessionId: activeSessionId || undefined,
          symbol: targetSymbol,
          question: q,
          includeMarketContext: includeCtx,
        },
        {
          onMeta: (meta) => {
            setActiveSessionId(meta.sessionId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempUserId ? { ...m, contextSummary: meta.contextSummary } : m,
              ),
            );
          },
          onDelta: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempBotId ? { ...m, content: m.content + chunk } : m)),
            );
          },
          onDone: async () => {
            await loadSessions();
          },
          onError: (err) => {
            setStreamError(err);
          },
        },
      );
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'AI 请求失败');
    } finally {
      setStreaming(false);
    }
  };

  const handleSaveConfig = async () => {
    setCfgMsg('');
    setCfgErr(false);
    try {
      await onSaveConfig({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        model: model.trim(),
        temperature: Number(temperature) || 0.3,
      });
      setCfgMsg('AI 模型配置已保存');
    } catch (err) {
      setCfgErr(true);
      setCfgMsg(err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleTestAi = async () => {
    setCfgMsg('');
    setCfgErr(false);
    try {
      const res = await api.testAiConnection({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        model: model.trim(),
      });
      setCfgMsg(`连通成功（${res.latencyMs}ms）：${res.reply}`);
    } catch (err) {
      setCfgErr(true);
      setCfgMsg(err instanceof Error ? err.message : '连通测试失败');
    }
  };

  return (
    <div className="grid h-[calc(100vh-116px)] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 左侧会话列表 */}
      <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-3 lg:col-span-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">分析历史</span>
          <button
            type="button"
            onClick={() => {
              setActiveSessionId('');
              setMessages([]);
              setStreamError('');
            }}
            className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs text-sky-300 hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            新对话
          </button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto">
          {sessions.map((s) => (
            <div
              key={s.id}
              onClick={() => selectSession(s.id)}
              className={`group flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs ${
                activeSessionId === s.id
                  ? 'bg-sky-500/15 text-sky-200'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{s.title}</div>
                <div className="font-mono text-[10px] text-slate-500">{s.symbol}</div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteSession(s.id);
                }}
                className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {sessions.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500">暂无 AI 分析记录</div>
          )}
        </div>
      </div>

      {/* 右侧对话与模型设置 */}
      <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-sky-400" />
            <span className="text-sm font-semibold text-slate-100">亿万光联 · AI 深度分析</span>
            <select
              value={targetSymbol}
              onChange={(e) => setTargetSymbol(e.target.value)}
              className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-sky-300"
            >
              {watchlist.map((w) => (
                <option key={w.symbol} value={w.symbol}>
                  {w.name} ({w.symbol})
                </option>
              ))}
              {!watchlist.some((w) => w.symbol === targetSymbol) && (
                <option value={targetSymbol}>{targetSymbol}</option>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={streaming}
              onClick={() =>
                sendQuestion(
                  '请结合当前实时五档盘口、分时走势与近期K线统计，从趋势结构、量价配合、关键支撑阻力位及风险点四个维度给出深度诊断。',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              一键深度诊断
            </button>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Settings2 className="h-3.5 w-3.5" />
              模型配置
            </button>
          </div>
        </div>

        {showConfig && (
          <div className="border-b border-slate-800 bg-slate-950/80 p-4">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400">快捷预设：</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setBaseUrl(p.baseUrl);
                    setModel(p.model);
                  }}
                  className="rounded bg-slate-800 px-2 py-0.5 text-xs text-sky-300 hover:bg-slate-700"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="OpenAI 兼容 Base URL"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 md:col-span-2"
              />
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={aiConfig.hasApiKey ? '已配置 API Key（留空不改）' : 'API Key（本地 Ollama 可留空）'}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
              />
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="模型名称如 deepseek-chat"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-400">
                温度 Temperature:
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-100"
                />
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestAi}
                  className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  测试连通
                </button>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  保存模型设置
                </button>
              </div>
            </div>
            {cfgMsg && (
              <p className={`mt-2 text-xs ${cfgErr ? 'text-rose-400' : 'text-emerald-400'}`}>
                {cfgMsg}
              </p>
            )}
          </div>
        )}

        {/* 对话内容区 */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <Sparkles className="mb-2 h-8 w-8 text-sky-500/60" />
              <p className="text-sm text-slate-300">选择标的并点击「一键深度诊断」，或在下方自由追问</p>
              <p className="mt-1 text-xs">
                自动附带当前标的五档盘口、分时/K 线统计与关联策略状态（兼容 DeepSeek / 通义千问 / OpenAI / 本地 Ollama）
              </p>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-sky-500/20 text-sky-100'
                    : 'border border-slate-800 bg-slate-950/80 text-slate-200'
                }`}
              >
                {m.content || (streaming ? '正在生成研判…' : '')}
              </div>
              {m.contextSummary && (
                <details className="mt-1 max-w-[85%] text-[11px] text-slate-400">
                  <summary className="cursor-pointer hover:text-slate-200">查看附带的行情上下文快照</summary>
                  <pre className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] text-slate-300">
                    {m.contextSummary}
                  </pre>
                </details>
              )}
            </div>
          ))}
          {streamError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              AI 分析失败：{streamError}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* 底部输入框 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="border-t border-slate-800 p-3"
        >
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={includeCtx}
                onChange={(e) => setIncludeCtx(e.target.checked)}
                className="accent-sky-500"
              />
              自动注入 {targetSymbol} 实时盘口与 K 线上下文
            </label>
            <span className="text-[11px] text-slate-500">当前模型：{aiConfig.model}</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="输入分析问题或继续追问，例如：当前卖压是否偏重？短线关键支撑在哪？"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              发送
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
