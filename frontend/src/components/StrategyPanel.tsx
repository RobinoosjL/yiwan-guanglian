import { useState } from 'react';
import { Bell, Plus, Power, Trash2 } from 'lucide-react';
import type { MetricType, OperatorType, StrategyRule, WatchlistItem } from '../types/domain';

interface Props {
  watchlist: WatchlistItem[];
  strategies: StrategyRule[];
  onCreate: (rule: Omit<StrategyRule, 'id' | 'lastTriggeredAt'>) => Promise<void>;
  onToggle: (rule: StrategyRule) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const METRIC_OPTIONS: { value: MetricType; label: string }[] = [
  { value: 'price', label: '最新价 (元)' },
  { value: 'changePct', label: '涨跌幅 (%)' },
  { value: 'volume', label: '成交量 (手)' },
  { value: 'bid1Vol', label: '买一量 (手)' },
  { value: 'ask1Vol', label: '卖一量 (手)' },
];

export function StrategyPanel({ watchlist, strategies, onCreate, onToggle, onDelete }: Props) {
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState(watchlist[0]?.symbol ?? 'sh600519');
  const [metric, setMetric] = useState<MetricType>('price');
  const [operator, setOperator] = useState<OperatorType>('>=');
  const [threshold, setThreshold] = useState('100');
  const [cooldownSec, setCooldownSec] = useState('60');
  const [notifyWebhook, setNotifyWebhook] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = Number(threshold);
    if (Number.isNaN(num)) {
      setError('阈值必须是有效数字');
      return;
    }
    setSaving(true);
    try {
      await onCreate({
        name: name.trim() || `${symbol} ${metric} ${operator} ${num}`,
        symbol: symbol.trim(),
        metric,
        operator,
        threshold: num,
        cooldownSec: Math.max(5, Number(cooldownSec) || 60),
        enabled: true,
        notifyWebhook,
      });
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建策略失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
      >
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Bell className="h-4 w-4 text-sky-400" />
          新建监控策略规则
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="策略名称（可选）"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 md:col-span-2"
          />
          <input
            type="text"
            list="watchlist-symbols"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="股票代码如 sh600519"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-sm text-slate-100"
          />
          <datalist id="watchlist-symbols">
            {watchlist.map((w) => (
              <option key={w.symbol} value={w.symbol}>
                {w.name}
              </option>
            ))}
          </datalist>
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as MetricType)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"
          >
            {METRIC_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <div className="flex gap-1.5">
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value as OperatorType)}
              className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-slate-100"
            >
              <option value=">=">&gt;=</option>
              <option value="<=">&lt;=</option>
              <option value=">">&gt;</option>
              <option value="<">&lt;</option>
            </select>
            <input
              type="number"
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder="阈值"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100"
            />
          </div>
          <input
            type="number"
            min={5}
            value={cooldownSec}
            onChange={(e) => setCooldownSec(e.target.value)}
            placeholder="冷却(秒)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={notifyWebhook}
              onChange={(e) => setNotifyWebhook(e.target.checked)}
              className="accent-sky-500"
            />
            触发时同步推送 Webhook
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            添加策略
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      </form>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-300">
          已配置策略（{strategies.length}）
        </div>
        <div className="divide-y divide-slate-800/70">
          {strategies.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-100">{r.name}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-sky-300">
                    {r.symbol}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] ${
                      r.enabled
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {r.enabled ? '运行中' : '已停用'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-slate-400">
                  条件：{r.metric} {r.operator} {r.threshold} · 冷却 {r.cooldownSec}s · Webhook{' '}
                  {r.notifyWebhook ? '开' : '关'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggle(r)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Power className="mr-1 inline h-3.5 w-3.5" />
                  {r.enabled ? '停用' : '启用'}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(r.id)}
                  className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {strategies.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              尚未创建策略规则，可在上方快速添加
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
