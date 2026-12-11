import type {
  AiConfig,
  AiMessage,
  AiSession,
  AlertEvent,
  AppStateResponse,
  Bar,
  DataSourceConfig,
  QuoteSnapshot,
  StockSearchItem,
  StrategyRule,
  WatchlistItem,
  WebhookConfig,
} from '../types/domain';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (resp.status === 204) {
    return undefined as T;
  }
  const text = await resp.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { error: text };
  }
  if (!resp.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : `HTTP ${resp.status}`;
    throw new ApiError(resp.status, errMsg);
  }
  return parsed as T;
}

export const api = {
  getState: () => request<AppStateResponse>('/api/state'),

  searchStocks: (q: string, sourceId?: string) => {
    const params = new URLSearchParams({ q });
    if (sourceId) params.set('sourceId', sourceId);
    return request<{ items: StockSearchItem[] }>(`/api/market/search?${params.toString()}`);
  },

  getSnapshots: (symbols: string[], sourceId?: string) =>
    request<{ sourceUsed: string; fallback: boolean; items: QuoteSnapshot[] }>(
      '/api/market/snapshots',
      {
        method: 'POST',
        body: JSON.stringify({ symbols, sourceId }),
      },
    ),

  getIntraday: (symbol: string, sourceId?: string) => {
    const params = new URLSearchParams({ symbol });
    if (sourceId) params.set('sourceId', sourceId);
    return request<{ sourceUsed: string; items: Bar[] }>(
      `/api/market/intraday?${params.toString()}`,
    );
  },

  getHistory: (symbol: string, days: number, sourceId?: string) => {
    const params = new URLSearchParams({ symbol, days: String(days) });
    if (sourceId) params.set('sourceId', sourceId);
    return request<{ sourceUsed: string; items: Bar[] }>(
      `/api/market/history?${params.toString()}`,
    );
  },

  saveWatchlist: (items: WatchlistItem[]) =>
    request<{ items: WatchlistItem[] }>('/api/watchlist', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),

  createStrategy: (rule: Omit<StrategyRule, 'id' | 'lastTriggeredAt'>) =>
    request<{ rule: StrategyRule }>('/api/strategies', {
      method: 'POST',
      body: JSON.stringify(rule),
    }),

  updateStrategy: (id: string, rule: Partial<StrategyRule>) =>
    request<{ rule: StrategyRule }>(`/api/strategies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(rule),
    }),

  deleteStrategy: (id: string) =>
    request<void>(`/api/strategies/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  evaluateStrategies: (snapshots: QuoteSnapshot[]) =>
    request<{ triggered: AlertEvent[] }>('/api/strategies/evaluate', {
      method: 'POST',
      body: JSON.stringify({ snapshots }),
    }),

  getAlerts: (limit = 100) => request<{ items: AlertEvent[] }>(`/api/alerts?limit=${limit}`),

  saveWebhook: (cfg: WebhookConfig) =>
    request<{ webhook: WebhookConfig }>('/api/webhook', {
      method: 'PUT',
      body: JSON.stringify(cfg),
    }),

  testWebhook: (payload: { url?: string; secret?: string; title?: string; content?: string }) =>
    request<{ ok: boolean; statusCode: number; body: string }>('/api/webhook/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSources: () => request<{ items: DataSourceConfig[] }>('/api/sources'),

  createSource: (source: Partial<DataSourceConfig>) =>
    request<{ source: DataSourceConfig }>('/api/sources', {
      method: 'POST',
      body: JSON.stringify(source),
    }),

  updateSource: (id: string, source: Partial<DataSourceConfig>) =>
    request<{ source: DataSourceConfig }>(`/api/sources/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(source),
    }),

  deleteSource: (id: string) =>
    request<void>(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  testSource: (source: Partial<DataSourceConfig>, symbol = 'sh600519') =>
    request<{ ok: boolean; latencyMs: number; snapshot: QuoteSnapshot }>('/api/sources/test', {
      method: 'POST',
      body: JSON.stringify({ source, symbol }),
    }),

  saveAiConfig: (cfg: Partial<AiConfig>) =>
    request<{ aiConfig: AiConfig }>('/api/ai/config', {
      method: 'PUT',
      body: JSON.stringify(cfg),
    }),

  testAiConnection: (cfg: { baseUrl?: string; apiKey?: string; model?: string }) =>
    request<{ ok: boolean; latencyMs: number; reply: string }>('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify(cfg),
    }),

  listAiSessions: (symbol?: string) => {
    const q = symbol ? `?symbol=${encodeURIComponent(symbol)}` : '';
    return request<{ items: AiSession[] }>(`/api/ai/sessions${q}`);
  },

  getAiSession: (id: string) =>
    request<{ session: AiSession; messages: AiMessage[] }>(
      `/api/ai/sessions/${encodeURIComponent(id)}`,
    ),

  deleteAiSession: (id: string) =>
    request<void>(`/api/ai/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  streamAiChat: async (
    payload: {
      sessionId?: string;
      symbol: string;
      question: string;
      includeMarketContext?: boolean;
    },
    handlers: {
      onMeta?: (meta: { sessionId: string; symbol: string; contextSummary: string }) => void;
      onDelta?: (chunk: string) => void;
      onDone?: (info: { sessionId: string; messageId: string }) => void;
      onError?: (err: string) => void;
    },
  ) => {
    const resp = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const text = await resp.text();
      let msg = `HTTP ${resp.status}`;
      try {
        const j = JSON.parse(text);
        if (j?.error) msg = String(j.error);
      } catch {
        if (text) msg = text;
      }
      throw new ApiError(resp.status, msg);
    }
    if (!resp.body) {
      throw new Error('浏览器不支持流式响应');
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let currentEvent = 'message';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';

      for (const block of parts) {
        currentEvent = 'message';
        let dataLine = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLine += line.slice(5).trim();
          }
        }
        if (!dataLine) continue;
        try {
          const obj = JSON.parse(dataLine);
          if (currentEvent === 'meta') handlers.onMeta?.(obj);
          else if (currentEvent === 'delta') handlers.onDelta?.(String(obj.content ?? ''));
          else if (currentEvent === 'done') handlers.onDone?.(obj);
          else if (currentEvent === 'error') handlers.onError?.(String(obj.error ?? '流式输出异常'));
        } catch {
          // 忽略无法解析的非结构化心跳帧
        }
      }
    }
  },
};
