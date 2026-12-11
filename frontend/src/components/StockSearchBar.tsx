import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { api } from '../api/client';
import type { StockSearchItem } from '../types/domain';

interface Props {
  sourceId: string;
  onAdd: (item: { symbol: string; name: string }) => void;
}

export function StockSearchBar({ sourceId, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StockSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchStocks(q, sourceId);
        setResults(res.items);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query, sourceId]);

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 focus-within:border-sky-500/70">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="搜索股票代码 / 名称 / 拼音（如 600519 / 茅台）"
          className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        {loading && <span className="text-xs text-slate-400">搜索中…</span>}
      </div>

      {open && results.length > 0 && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-2xl">
          {results.map((item) => (
            <button
              key={item.symbol}
              type="button"
              onClick={() => {
                onAdd({ symbol: item.symbol, name: item.name });
                setQuery('');
                setResults([]);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-800"
            >
              <div>
                <span className="font-medium text-slate-100">{item.name}</span>
                <span className="ml-2 font-mono text-xs text-slate-400">{item.symbol}</span>
                {item.typeLabel && (
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {item.typeLabel}
                  </span>
                )}
              </div>
              <Plus className="h-4 w-4 text-sky-400" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
