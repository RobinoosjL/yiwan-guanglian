import { Sparkles, Trash2 } from 'lucide-react';
import type { QuoteSnapshot, WatchlistItem } from '../types/domain';

interface Props {
  watchlist: WatchlistItem[];
  snapshots: Record<string, QuoteSnapshot>;
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
  onRemove: (symbol: string) => void;
  onAskAi: (symbol: string) => void;
}

export function WatchlistTable({
  watchlist,
  snapshots,
  selectedSymbol,
  onSelect,
  onRemove,
  onAskAi,
}: Props) {
  return (
    <div className="flex-1 overflow-y-auto rounded-xl border border-slate-800/90 bg-slate-900/60">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-slate-900/95 text-xs text-slate-400">
          <tr className="border-b border-slate-800">
            <th className="px-3 py-2.5 font-medium">标的</th>
            <th className="px-2 py-2.5 text-right font-medium">最新价</th>
            <th className="px-2 py-2.5 text-right font-medium">涨跌幅</th>
            <th className="px-2 py-2.5 text-right font-medium">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60">
          {watchlist.map((item) => {
            const snap = snapshots[item.symbol];
            const price = snap?.price ?? 0;
            const pre = snap?.preClose ?? 0;
            const pct = pre > 0 ? ((price - pre) / pre) * 100 : 0;
            const color =
              pct > 0 ? 'text-rose-400' : pct < 0 ? 'text-emerald-400' : 'text-slate-300';
            const isSelected = selectedSymbol === item.symbol;

            return (
              <tr
                key={item.symbol}
                onClick={() => onSelect(item.symbol)}
                className={`cursor-pointer transition-colors ${
                  isSelected ? 'bg-sky-500/15' : 'hover:bg-slate-800/50'
                }`}
              >
                <td className="px-3 py-2.5">
                  <div className="font-medium text-slate-100">{snap?.name || item.name}</div>
                  <div className="font-mono text-xs text-slate-400">{item.symbol}</div>
                </td>
                <td className={`px-2 py-2.5 text-right font-mono font-semibold ${color}`}>
                  {snap ? price.toFixed(2) : '--'}
                </td>
                <td className={`px-2 py-2.5 text-right font-mono text-xs ${color}`}>
                  {snap ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` : '--'}
                </td>
                <td className="px-2 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      title="AI 深度诊断"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAskAi(item.symbol);
                      }}
                      className="rounded p-1 text-sky-400 hover:bg-sky-500/20"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="移出自选"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(item.symbol);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
          {watchlist.length === 0 && (
            <tr>
              <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                暂无自选股，请在上方搜索框添加标的
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
