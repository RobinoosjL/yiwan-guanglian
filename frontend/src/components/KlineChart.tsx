import { useMemo } from 'react';
import type { Bar } from '../types/domain';

interface Props {
  bars: Bar[];
  mode: 'intraday' | 'history';
  days: number;
  preClose?: number;
  loading: boolean;
  onModeChange: (mode: 'intraday' | 'history') => void;
  onDaysChange: (days: number) => void;
}

export function KlineChart({
  bars,
  mode,
  days,
  preClose,
  loading,
  onModeChange,
  onDaysChange,
}: Props) {
  const stats = useMemo(() => {
    if (bars.length === 0) return null;
    const highs = bars.map((b) => b.high || b.close);
    const lows = bars.map((b) => b.low || b.close);
    let minP = Math.min(...lows);
    let maxP = Math.max(...highs);
    if (minP === maxP) {
      minP *= 0.99;
      maxP *= 1.01;
    }
    const maxV = Math.max(1, ...bars.map((b) => b.volume || 0));
    return { minP, maxP, maxV };
  }, [bars]);

  const W = 760;
  const H = 260;
  const PAD_X = 12;
  const PAD_Y = 16;
  const PRICE_H = 185;
  const VOL_TOP = 205;
  const VOL_H = 44;

  const yForPrice = (p: number) => {
    if (!stats) return H / 2;
    const ratio = (p - stats.minP) / (stats.maxP - stats.minP);
    return PAD_Y + (1 - ratio) * (PRICE_H - PAD_Y);
  };

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onModeChange('intraday')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              mode === 'intraday'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            分时走势
          </button>
          <button
            type="button"
            onClick={() => onModeChange('history')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              mode === 'history'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            多日 K 线
          </button>
          {mode === 'history' && (
            <div className="ml-2 flex items-center gap-1">
              {[5, 15, 30, 60].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDaysChange(d)}
                  className={`rounded px-2 py-0.5 text-xs ${
                    days === d ? 'bg-slate-700 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d}日
                </button>
              ))}
            </div>
          )}
        </div>
        {stats && (
          <div className="font-mono text-xs text-slate-400">
            高 {stats.maxP.toFixed(2)} · 低 {stats.minP.toFixed(2)} · {bars.length} 根
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex h-[260px] items-center justify-center text-xs text-slate-400">
          正在加载行情曲线…
        </div>
      ) : !stats || bars.length === 0 ? (
        <div className="flex h-[260px] items-center justify-center text-xs text-slate-500">
          暂无图表数据
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[260px] w-full select-none">
          {/* 昨收虚线 */}
          {mode === 'intraday' && preClose && preClose >= stats.minP && preClose <= stats.maxP && (
            <line
              x1={PAD_X}
              y1={yForPrice(preClose)}
              x2={W - PAD_X}
              y2={yForPrice(preClose)}
              stroke="#475569"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
          )}

          {mode === 'intraday' ? (
            <>
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.8"
                points={bars
                  .map((b, i) => {
                    const x = PAD_X + (i / Math.max(1, bars.length - 1)) * (W - PAD_X * 2);
                    return `${x.toFixed(1)},${yForPrice(b.close).toFixed(1)}`;
                  })
                  .join(' ')}
              />
            </>
          ) : (
            bars.map((b, i) => {
              const step = (W - PAD_X * 2) / Math.max(1, bars.length);
              const cx = PAD_X + i * step + step / 2;
              const candleW = Math.max(1.5, Math.min(8, step * 0.65));
              const up = b.close >= b.open;
              const color = up ? '#fb7185' : '#34d399';
              const yOpen = yForPrice(b.open);
              const yClose = yForPrice(b.close);
              const yHigh = yForPrice(b.high);
              const yLow = yForPrice(b.low);
              return (
                <g key={`${b.time}-${i}`}>
                  <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1" />
                  <rect
                    x={cx - candleW / 2}
                    y={Math.min(yOpen, yClose)}
                    width={candleW}
                    height={Math.max(1, Math.abs(yClose - yOpen))}
                    fill={color}
                  />
                </g>
              );
            })
          )}

          {/* 成交量柱 */}
          {bars.map((b, i) => {
            const step = (W - PAD_X * 2) / Math.max(1, bars.length);
            const x = PAD_X + i * step;
            const vh = (b.volume / stats.maxV) * VOL_H;
            const up = b.close >= b.open;
            return (
              <rect
                key={`v-${b.time}-${i}`}
                x={x}
                y={VOL_TOP + (VOL_H - vh)}
                width={Math.max(1, step * 0.65)}
                height={Math.max(1, vh)}
                fill={up ? 'rgba(251,113,133,0.45)' : 'rgba(52,211,153,0.45)'}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}
