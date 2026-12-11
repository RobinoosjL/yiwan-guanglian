export interface WatchlistItem {
  symbol: string;
  name: string;
}

export interface QuoteSnapshot {
  symbol: string;
  name: string;
  code: string;
  price: number;
  preClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  time: number;
  asks: [number, number][];
  bids: [number, number][];
  orderBookQuantityType: string;
  orderBookQuantityUnit: string;
  status: string;
}

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  amount: number;
}

export interface StockSearchItem {
  symbol: string;
  code: string;
  name: string;
  market: string;
  marketType: string;
  pinyin: string;
  typeLabel: string;
  securityType: string;
}

export type MetricType = 'price' | 'changePct' | 'volume' | 'bid1Vol' | 'ask1Vol';
export type OperatorType = '>=' | '<=' | '>' | '<';

export interface StrategyRule {
  id: string;
  name: string;
  symbol: string;
  metric: MetricType;
  operator: OperatorType;
  threshold: number;
  cooldownSec: number;
  enabled: boolean;
  notifyWebhook: boolean;
  lastTriggeredAt: number;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  ruleName: string;
  symbol: string;
  stockName: string;
  metric: string;
  operator: string;
  threshold: number;
  actualValue: number;
  message: string;
  triggeredAt: number;
  webhookStatus: string;
}

export interface DataSourceConfig {
  id: string;
  name: string;
  kind: 'builtin' | 'custom';
  adapter: 'tencent' | 'sina' | 'eastmoney' | 'mairui' | 'custom';
  enabled: boolean;
  isDefaultRealtime: boolean;
  isDefaultHistory: boolean;
  urlTemplate: string;
  encoding: string;
  parserType: 'json' | 'splitter';
  delimiter: string;
  priceScale: number;
  token: string;
  hasToken?: boolean;
  headers: Record<string, string>;
  fieldMapping: Record<string, string | number>;
  description: string;
}

export interface WebhookConfig {
  url: string;
  enabled: boolean;
  secret: string;
  hasSecret?: boolean;
}

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  hasApiKey?: boolean;
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
}

export interface AiSession {
  id: string;
  symbol: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  contextSummary: string;
  createdAt: number;
}

export interface AppStateResponse {
  appName: string;
  version: string;
  watchlist: WatchlistItem[];
  strategies: StrategyRule[];
  sources: DataSourceConfig[];
  webhook: WebhookConfig;
  aiConfig: AiConfig;
  alerts: AlertEvent[];
}
