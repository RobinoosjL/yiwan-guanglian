import { useState } from 'react';
import { Send, Webhook } from 'lucide-react';
import { api } from '../api/client';
import type { AlertEvent, WebhookConfig } from '../types/domain';

interface Props {
  webhook: WebhookConfig;
  alerts: AlertEvent[];
  onSaveWebhook: (cfg: WebhookConfig) => Promise<void>;
}

export function AlertLogPanel({ webhook, alerts, onSaveWebhook }: Props) {
  const [url, setUrl] = useState(webhook.url);
  const [secret, setSecret] = useState(webhook.secret);
  const [enabled, setEnabled] = useState(webhook.enabled);
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    setBusy(true);
    setStatusMsg('');
    setIsError(false);
    try {
      await onSaveWebhook({ url: url.trim(), secret: secret.trim(), enabled });
      setStatusMsg('Webhook 配置已保存');
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setStatusMsg('');
    setIsError(false);
    try {
      const res = await api.testWebhook({ url: url.trim(), secret: secret.trim() });
      setStatusMsg(`测试推送成功（HTTP ${res.statusCode}）`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : '测试推送失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Webhook className="h-4 w-4 text-sky-400" />
          Webhook 告警推送配置（支持钉钉 / 飞书 / 企微 / 自定义）
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://oapi.dingtalk.com/robot/send?access_token=..."
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 md:col-span-2"
          />
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={webhook.hasSecret ? '已配置密钥（留空不改）' : '可选签名密钥'}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="accent-sky-500"
            />
            启用自动 Webhook 推送
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleTest}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              测试推送
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              保存配置
            </button>
          </div>
        </div>
        {statusMsg && (
          <p className={`mt-2 text-xs ${isError ? 'text-rose-400' : 'text-emerald-400'}`}>
            {statusMsg}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-300">
          历史告警记录（最近 {alerts.length} 条）
        </div>
        <div className="max-h-96 divide-y divide-slate-800/70 overflow-y-auto">
          {alerts.map((a) => (
            <div key={a.id} className="px-4 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-slate-200">
                <span className="font-medium">{a.message}</span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {new Date(a.triggeredAt).toLocaleString()}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Webhook 状态：{a.webhookStatus}
              </div>
            </div>
          ))}
          {alerts.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-slate-500">暂无告警记录</div>
          )}
        </div>
      </div>
    </div>
  );
}
