import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Database,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { api } from './api/client';
import { AiAnalysisPanel } from './components/AiAnalysisPanel';
import { AlertLogPanel } from './components/AlertLogPanel';
import { DataSourcePanel } from './components/DataSourcePanel';
import { KlineChart } from './components/KlineChart';
import { OrderBookPanel } from './components/OrderBookPanel';
import { StockSearchBar } from './components/StockSearchBar';
import { StrategyPanel } from './components/StrategyPanel';
import { WatchlistTable } from './components/WatchlistTable';
import type {
  AiConfig,
  AlertEvent,
  Bar,
  DataSourceConfig,
  QuoteSnapshot,
  StrategyRule,
  WatchlistItem,
  WebhookConfig,
} from './types/domain';

type TabKey = 'monitor' | 'strategy' | 'ai' | 'sources';

export default function App() {
  const [tab, setTab] = useState<TabKey>('monitor');
  const [appName, setAppName] = useState('亿万光联');
  const [version, setVersion] = useState('4.0.0');
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [strategies, setStrategies] = useState<StrategyRule[]>([]);
  const [sources, setSources] = useState<DataSourceConfig[]>([]);
  const [webhook, setWebhook] = useState<WebhookConfig>({ url: '', enabled: false, secret: '' });
  const [aiConfig, setAiConfig] = useState<AiConfig>({
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.3,
    maxTokens: 2048,
    systemPrompt: '',
  });
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);

  const [selectedSymbol, setSelectedSymbol] = useState('sh600519');
  const [activeSourceId, setActiveSourceId] = useState('tencent');
  const [effectiveSource, setEffectiveSource] = useState('tencent');
  const [isFallback, setIsFallback] = useState(false);
  const [polling, setPolling] = useState(true);
  const [snapshots, setSnapshots] = useState<Record<string, QuoteSnapshot>>({});
  const [marketError, setMarketError] = useState('');

  const [chartMode, setChartMode] = useState<'intraday' | 'history'>('intraday');
  const [historyDays, setHistoryDays] = useState(5);
  const [bars, setBars] = useState<Bar[]>([]);
  const [chartLoading, setChartLoading] = useState(false);

  const loadState = useCallback(async () => {
    const st = await api.getState();
    setAppName(st.appName || '亿万光联');
    setVersion(st.version || '4.0.0');
    setWatchlist(st.watchlist);
    setStrategies(st.strategies);
    setSources(st.sources);
    setWebhook(st.webhook);
    setAiConfig(st.aiConfig);
    setAlerts(st.alerts);
    const def = st.sources.find((s) => s.isDefaultRealtime);
    if (def) setActiveSourceId(def.id);
    if (st.watchlist.length > 0) {
      setSelectedSymbol((prev) =>
        st.watchlist.some((w) => w.symbol === prev) ? prev : st.watchlist[0].symbol,
      );
    }
  }, []);

  useEffect(() => {
    loadState().catch((err) => setMarketError(err instanceof Error ? err.message : '初始化失败'));
  }, [loadState]);

  const fetchQuotes = useCallback(async () => {
    if (watchlist.length === 0) return;
    try {
      const res = await api.getSnapshots(
        watchlist.map((w) => w.symbol),
        activeSourceId,
      );
      setEffectiveSource(res.sourceUsed);
      setIsFallback(res.fallback);
      setMarketError('');
      const map: Record<string, QuoteSnapshot> = {};
      for (const item of res.items) {
        map[item.symbol] = item;
      }
      setSnapshots(map);

      if (strategies.some((s) => s.enabled)) {
        const evalRes = await api.evaluateStrategies(res.items);
        if (evalRes.triggered.length > 0) {
          setAlerts((prev) => [...evalRes.triggered, ...prev].slice(0, 100));
        }
      }
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : '行情拉取失败');
    }
  }, [watchlist, activeSourceId, strategies]);

  useEffect(() => {
    fetchQuotes();
    if (!polling) return;
    const id = window.setInterval(fetchQuotes, 3000);
    return () => window.clearInterval(id);
  }, [fetchQuotes, polling]);

  useEffect(() => {
    if (!selectedSymbol) return;
    let cancelled = false;
    setChartLoading(true);
    const run =
      chartMode === 'intraday'
        ? api.getIntraday(selectedSymbol, activeSourceId)
        : api.getHistory(selectedSymbol, historyDays, activeSourceId);
    run
      .then((res) => {
        if (!cancelled) setBars(res.items);
      })
      .catch(() => {
        if (!cancelled) setBars([]);
      })
      .finally(() => {
        if (!cancelled) setChartLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, chartMode, historyDays, activeSourceId]);

  const handleAddWatch = async (item: WatchlistItem) => {
    if (watchlist.some((w) => w.symbol === item.symbol)) {
      setSelectedSymbol(item.symbol);
      return;
    }
    const next = [...watchlist, item];
    const res = await api.saveWatchlist(next);
    setWatchlist(res.items);
    setSelectedSymbol(item.symbol);
  };

  const handleRemoveWatch = async (symbol: string) => {
    const next = watchlist.filter((w) => w.symbol !== symbol);
    const res = await api.saveWatchlist(next);
    setWatchlist(res.items);
    if (selectedSymbol === symbol && res.items[0]) {
      setSelectedSymbol(res.items[0].symbol);
    }
  };

  const currentSnap = snapshots[selectedSymbol];
  const currentPct =
    currentSnap && currentSnap.preClose > 0
      ? ((currentSnap.price - currentSnap.preClose) / currentSnap.preClose) * 100
      : 0;
  const currentColor =
    currentPct > 0 ? 'text-rose-400' : currentPct < 0 ? 'text-emerald-400' : 'text-slate-200';

  const navItems: { key: TabKey; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'monitor', label: '盯盘工作台', icon: <Activity className="h-4 w-4" /> },
    {
      key: 'strategy',
      label: '多策略与告警',
      icon: <Bell className="h-4 w-4" />,
      badge: alerts.length > 0 ? alerts.length : undefined,
    },
    { key: 'ai', label: 'AI 深度分析', icon: <Bot className="h-4 w-4" /> },
    { key: 'sources', label: '数据源管理', icon: <Database className="h-4 w-4" /> },
  ];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      {/* 顶部品牌与导航栏 */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-slate-900/80 px-4 py-2.5">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 font-bold text-slate-950 shadow">
              亿
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-slate-100">{appName}</div>
              <div className="text-[10px] text-slate-400">量化多策略盯盘 · AI 研判 v{version}</div>
            </div>
          </div>

          <nav className="flex items-center gap-1">
            {navItems.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setTab(n.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === n.key
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {n.icon}
                {n.label}
                {n.badge !== undefined && (
                  <span className="rounded-full bg-rose-500/20 px-1.5 text-[10px] text-rose-300">
                    {n.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={activeSourceId}
            onChange={(e) => setActiveSourceId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
          >
            {sources
              .filter((s) => s.enabled || s.id === activeSourceId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  源：{s.name}
                </option>
              ))}
          </select>
          {isFallback && (
            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-300">
              已降级至 {effectiveSource}
            </span>
          )}
          <button
            type="button"
            onClick={() => setPolling((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
          >
            {polling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {polling ? '暂停轮询' : '恢复轮询'}
          </button>
          <button
            type="button"
            onClick={() => fetchQuotes()}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            title="立即刷新"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 主内容区 */}
      <main className="flex-1 overflow-y-auto p-4">
        {marketError && (
          <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {marketError}
          </div>
        )}

        {tab === 'monitor' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* 左列：搜索 + 自选股 */}
            <div className="flex h-[calc(100vh-124px)] flex-col gap-3 lg:col-span-4">
              <StockSearchBar sourceId={activeSourceId} onAdd={handleAddWatch} />
              <WatchlistTable
                watchlist={watchlist}
                snapshots={snapshots}
                selectedSymbol={selectedSymbol}
                onSelect={setSelectedSymbol}
                onRemove={handleRemoveWatch}
                onAskAi={(sym) => {
                  setSelectedSymbol(sym);
                  setTab('ai');
                }}
              />
            </div>

            {/* 右列：标的概览 + K线 + 五档盘口 */}
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-lg font-bold text-slate-100">
                      {currentSnap?.name || selectedSymbol}
                    </h2>
                    <span className="font-mono text-xs text-slate-400">{selectedSymbol}</span>
                    <span className={`font-mono text-2xl font-bold ${currentColor}`}>
                      {currentSnap ? currentSnap.price.toFixed(2) : '--'}
                    </span>
                    <span className={`font-mono text-sm font-medium ${currentColor}`}>
                      {currentSnap
                        ? `${currentPct >= 0 ? '+' : ''}${currentPct.toFixed(2)}%`
                        : ''}
                    </span>
                  </div>
                  {currentSnap && (
                    <div className="mt-1.5 flex flex-wrap gap-4 font-mono text-xs text-slate-400">
                      <span>今开 {currentSnap.open.toFixed(2)}</span>
                      <span>昨收 {currentSnap.preClose.toFixed(2)}</span>
                      <span>最高 {currentSnap.high.toFixed(2)}</span>
                      <span>最低 {currentSnap.low.toFixed(2)}</span>
                      <span>成交量 {currentSnap.volume} 手</span>
                      <span>更新 {new Date(currentSnap.time).toLocaleTimeString()}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setTab('ai')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI 深度分析此标的
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="xl:col-span-8">
                  <KlineChart
                    bars={bars}
                    mode={chartMode}
                    days={historyDays}
                    preClose={currentSnap?.preClose}
                    loading={chartLoading}
                    onModeChange={setChartMode}
                    onDaysChange={setHistoryDays}
                  />
                </div>
                <div className="xl:col-span-4">
                  <OrderBookPanel snapshot={currentSnap} />
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'strategy' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <StrategyPanel
                watchlist={watchlist}
                strategies={strategies}
                onCreate={async (rule) => {
                  const res = await api.createStrategy(rule);
                  setStrategies((prev) => [res.rule, ...prev]);
                }}
                onToggle={async (rule) => {
                  const res = await api.updateStrategy(rule.id, {
                    ...rule,
                    enabled: !rule.enabled,
                  });
                  setStrategies((prev) => prev.map((r) => (r.id === rule.id ? res.rule : r)));
                }}
                onDelete={async (id) => {
                  await api.deleteStrategy(id);
                  setStrategies((prev) => prev.filter((r) => r.id !== id));
                }}
              />
            </div>
            <div className="xl:col-span-5">
              <AlertLogPanel
                webhook={webhook}
                alerts={alerts}
                onSaveWebhook={async (cfg) => {
                  const res = await api.saveWebhook(cfg);
                  setWebhook(res.webhook);
                }}
              />
            </div>
          </div>
        )}

        {tab === 'ai' && (
          <AiAnalysisPanel
            selectedSymbol={selectedSymbol}
            watchlist={watchlist}
            aiConfig={aiConfig}
            onSaveConfig={async (cfg) => {
              const res = await api.saveAiConfig(cfg);
              setAiConfig(res.aiConfig);
            }}
          />
        )}

        {tab === 'sources' && <DataSourcePanel sources={sources} onRefresh={loadState} />}
      </main>
    </div>
  );
}
