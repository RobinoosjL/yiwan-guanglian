import type { QuoteSnapshot } from '../types/domain';

interface Props {
  snapshot?: QuoteSnapshot;
}

export function OrderBookPanel({ snapshot }: Props) {
  const asks = (snapshot?.asks ?? []).slice(0, 5).reverse();
  const bids = (snapshot?.bids ?? []).slice(0, 5);
  const pre = snapshot?.preClose ?? 0;

  const maxVol = Math.max(
    1,
    ...asks.map((x) => x[1] || 0),
    ...bids.map((x) => x[1] || 0),
  );

  const priceColor = (p: number) =>
    pre > 0 ? (p > pre ? 'text-rose-400' : p < pre ? 'text-emerald-400' : 'text-slate-300') : 'text-slate-200';

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-wide text-slate-300">五档盘口</h3>
        <span className="text-[11px] text-slate-500">单位：手</span>
      </div>

      {!snapshot || (asks.length === 0 && bids.length === 0) ? (
        <div className="py-10 text-center text-xs text-slate-500">当前数据源暂无五档数据</div>
      ) : (
        <div className="space-y-1 font-mono text-xs">
          {asks.map((level, idx) => {
            const rank = asks.length - idx;
            const widthPct = Math.min(100, (level[1] / maxVol) * 100);
            return (
              <div key={`ask-${rank}`} className="relative flex items-center justify-between px-2 py-0.5">
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 rounded bg-emerald-500/12"
                  style={{ width: `${widthPct}%` }}
                />
                <span className="z-10 text-slate-400">卖{rank}</span>
                <span className={`z-10 ${priceColor(level[0])}`}>{level[0].toFixed(2)}</span>
                <span className="z-10 text-slate-300">{level[1]}</span>
              </div>
            );
          })}

          <div className="my-1.5 border-t border-slate-800" />

          {bids.map((level, idx) => {
            const rank = idx + 1;
            const widthPct = Math.min(100, (level[1] / maxVol) * 100);
            return (
              <div key={`bid-${rank}`} className="relative flex items-center justify-between px-2 py-0.5">
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 rounded bg-rose-500/12"
                  style={{ width: `${widthPct}%` }}
                />
                <span className="z-10 text-slate-400">买{rank}</span>
                <span className={`z-10 ${priceColor(level[0])}`}>{level[0].toFixed(2)}</span>
                <span className="z-10 text-slate-300">{level[1]}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
