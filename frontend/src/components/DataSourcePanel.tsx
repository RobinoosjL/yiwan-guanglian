import { useState } from 'react';
import { CheckCircle2, Database, Play, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { DataSourceConfig } from '../types/domain';

interface Props {
  sources: DataSourceConfig[];
  onRefresh: () => Promise<void>;
}

const DEFAULT_MAPPING_JSON = JSON.stringify(
  { name: 'data.name', price: 'data.price', preClose: 'data.preClose', volume: 'data.volume' },
  null,
  2,
);

export function DataSourcePanel({ sources, onRefresh }: Props) {
  const [mairuiToken, setMairuiToken] = useState(
    sources.find((s) => s.id === 'mairui')?.token ?? '',
  );
  const [testSymbol, setTestSymbol] = useState('sh600519');
  const [feedback, setFeedback] = useState('');
  const [isError, setIsError] = useState(false);

  // 新建自定义源表单
  const [name, setName] = useState('');
  const [urlTemplate, setUrlTemplate] = useState('');
  const [parserType, setParserType] = useState<'json' | 'splitter'>('json');
  const [delimiter, setDelimiter] = useState(',');
  const [encoding, setEncoding] = useState('utf-8');
  const [priceScale, setPriceScale] = useState('1');
  const [token, setToken] = useState('');
  const [headersJson, setHeadersJson] = useState('{}');
  const [mappingJson, setMappingJson] = useState(DEFAULT_MAPPING_JSON);

  const showMsg = (msg: string, err = false) => {
    setFeedback(msg);
    setIsError(err);
  };

  const handleSetDefault = async (src: DataSourceConfig) => {
    try {
      await api.updateSource(src.id, { isDefaultRealtime: true, enabled: true });
      await onRefresh();
      showMsg(`已将「${src.name}」设为默认实时行情源`);
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '设置失败', true);
    }
  };

  const handleSaveMairui = async (src: DataSourceConfig) => {
    try {
      await api.updateSource(src.id, {
        token: mairuiToken.trim(),
        enabled: Boolean(mairuiToken.trim()),
      });
      await onRefresh();
      showMsg('麦蕊智数 Licence 已保存');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '保存失败', true);
    }
  };

  const handleTestExisting = async (src: DataSourceConfig) => {
    try {
      const payload = src.id === 'mairui' ? { ...src, token: mairuiToken.trim() } : src;
      const res = await api.testSource(payload, testSymbol);
      showMsg(
        `测试通过（${res.latencyMs}ms）：${res.snapshot.name}(${res.snapshot.symbol}) 最新价 ${res.snapshot.price.toFixed(2)}`,
      );
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '测试失败', true);
    }
  };

  const buildCustomPayload = (): Partial<DataSourceConfig> => {
    const headers = JSON.parse(headersJson || '{}');
    const fieldMapping = JSON.parse(mappingJson || '{}');
    return {
      name: name.trim(),
      urlTemplate: urlTemplate.trim(),
      parserType,
      delimiter,
      encoding,
      priceScale: Number(priceScale) || 1,
      token: token.trim(),
      headers,
      fieldMapping,
      enabled: true,
    };
  };

  const handleTestCustom = async () => {
    try {
      const payload = buildCustomPayload();
      const res = await api.testSource(payload, testSymbol);
      showMsg(
        `自定义源试跑成功（${res.latencyMs}ms）：${res.snapshot.name} 价格 ${res.snapshot.price.toFixed(2)}`,
      );
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '试跑失败', true);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = buildCustomPayload();
      await api.createSource(payload);
      setName('');
      setUrlTemplate('');
      setToken('');
      await onRefresh();
      showMsg('自定义数据源已创建并保存');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '创建失败', true);
    }
  };

  const handleDeleteCustom = async (id: string) => {
    try {
      await api.deleteSource(id);
      await onRefresh();
      showMsg('自定义数据源已删除');
    } catch (err) {
      showMsg(err instanceof Error ? err.message : '删除失败', true);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            isError
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {feedback}
        </div>
      )}

      {/* 内置与已有数据源 */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Database className="h-4 w-4 text-sky-400" />
            已配置数据源（内置 4 源 + 自定义源）
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            试跑标的：
            <input
              type="text"
              value={testSymbol}
              onChange={(e) => setTestSymbol(e.target.value)}
              className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sources.map((src) => (
            <div
              key={src.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{src.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {src.kind === 'builtin' ? '内置' : '自定义'}
                    </span>
                    {src.isDefaultRealtime && (
                      <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                        <CheckCircle2 className="h-3 w-3" />
                        默认实时源
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {src.description || src.urlTemplate}
                </p>

                {src.id === 'mairui' && (
                  <div className="mt-2.5 flex gap-2">
                    <input
                      type="password"
                      value={mairuiToken}
                      onChange={(e) => setMairuiToken(e.target.value)}
                      placeholder={
                        src.hasToken ? '已配置 Licence（留空不改）' : '输入麦蕊智数 Licence'
                      }
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveMairui(src)}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-sky-300 hover:bg-slate-700"
                    >
                      保存 Licence
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestExisting(src)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <Play className="h-3 w-3" />
                    在线试跑
                  </button>
                  {!src.isDefaultRealtime && (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(src)}
                      className="rounded-md bg-sky-500/15 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/25"
                    >
                      设为默认实时源
                    </button>
                  )}
                </div>
                {src.kind === 'custom' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustom(src.id)}
                    className="rounded p-1 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 新增通用自定义数据接口 */}
      <form
        onSubmit={handleCreateCustom}
        className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
      >
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Plus className="h-4 w-4 text-sky-400" />
          添加自定义数据接口（支持 JSON 点路径 / 分隔符列映射）
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="接口名称（如：东方财富自定义/第三方行情）"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
          />
          <input
            type="url"
            required
            value={urlTemplate}
            onChange={(e) => setUrlTemplate(e.target.value)}
            placeholder="URL 模板，支持 {symbol} {market} {code} {token}"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 md:col-span-2"
          />
          <select
            value={parserType}
            onChange={(e) => setParserType(e.target.value as 'json' | 'splitter')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
          >
            <option value="json">JSON 点路径解析</option>
            <option value="splitter">分隔符切分解析</option>
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={delimiter}
              onChange={(e) => setDelimiter(e.target.value)}
              placeholder="分隔符"
              className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
            />
            <input
              type="text"
              value={encoding}
              onChange={(e) => setEncoding(e.target.value)}
              placeholder="编码 utf-8/gbk"
              className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
            />
            <input
              type="number"
              step="any"
              value={priceScale}
              onChange={(e) => setPriceScale(e.target.value)}
              placeholder="缩放"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
            />
          </div>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="可选 Token / Licence（替换 {token}）"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-400">字段映射 JSON（name/price/preClose/open/high/low/volume/amount）</label>
            <textarea
              rows={4}
              value={mappingJson}
              onChange={(e) => setMappingJson(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-200"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">自定义请求头 JSON（如 Referer / Authorization）</label>
            <textarea
              rows={4}
              value={headersJson}
              onChange={(e) => setHeadersJson(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-200"
            />
          </div>
        </div>

        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleTestCustom}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Play className="h-3.5 w-3.5" />
            用 {testSymbol} 试跑解析
          </button>
          <button
            type="submit"
            className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            保存自定义接口
          </button>
        </div>
      </form>
    </div>
  );
}
