"""AI 分析模块数据结构."""

from __future__ import annotations

from typing import TypedDict


class AiProviderConfig(TypedDict):
    baseUrl: str
    apiKey: str
    model: str
    temperature: float
    maxTokens: int
    systemPrompt: str


class AiSession(TypedDict):
    id: str
    symbol: str
    title: str
    createdAt: int
    updatedAt: int


class AiMessage(TypedDict):
    id: str
    role: str
    content: str
    contextSummary: str
    createdAt: int
