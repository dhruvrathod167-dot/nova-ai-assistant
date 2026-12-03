import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getUserFromRequest } from '@/lib/auth';
import {
  getDefaultModel,
  isValidModel,
  normalizeModelId,
  resolveOpenRouterApiKey,
} from '@/lib/models';
import { ensureDb } from '@/lib/ensure-db';

interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

class OpenRouterProviderError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'OpenRouterProviderError';
    this.statusCode = statusCode;
  }
}

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          'text' in part &&
          typeof (part as { text?: unknown }).text === 'string'
        ) {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

function parseProviderErrorMessage(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    };
    if (
      parsed.error &&
      typeof parsed.error === 'object' &&
      typeof parsed.error.message === 'string' &&
      parsed.error.message.trim()
    ) {
      return parsed.error.message.trim();
    }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message.trim();
    }
  } catch {
    /* ignore non-JSON upstream body */
  }

  switch (status) {
    case 401:
      return 'OpenRouter authentication failed (invalid or rejected OPENROUTER_API_KEY).';
    case 402:
      return 'OpenRouter account has insufficient credits for this model.';
    case 404:
      return 'Configured OpenRouter model was not found.';
    case 429:
      return 'OpenRouter rate limit reached. Please retry in a moment.';
    default:
      return `OpenRouter request failed with status ${status}.`;
  }
}

async function callOpenRouterAI(
  messages: OpenRouterMessage[],
  model: string,
  temperature: number,
  maxTokens: number,
  refererOrigin: string
): Promise<string> {
  const { key: apiKey, source } = resolveOpenRouterApiKey();
  if (!apiKey) {
    throw new OpenRouterProviderError(
      'OpenRouter API key is not configured. Set OPENROUTER_API_KEY in Render Environment Variables.',
      503
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': refererOrigin,
          'X-Title': 'NOVA AI',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: false,
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeoutId);

    const rawText = await response.text();
    // Never log the API key or Authorization header — status and key source only.
    console.log('OpenRouter status:', response.status, 'model:', model, 'keySource:', source);

    if (!response.ok) {
      const safeDetail = parseProviderErrorMessage(rawText, response.status);
      const mappedStatus =
        response.status === 401 || response.status === 429
          ? response.status
          : 502;
      throw new OpenRouterProviderError(safeDetail, mappedStatus);
    }

    let data: {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new OpenRouterProviderError(
        `OpenRouter returned invalid JSON (status ${response.status}).`,
        502
      );
    }

    if (data?.error?.message) {
      throw new OpenRouterProviderError(data.error.message, 502);
    }

    const content = extractMessageText(data?.choices?.[0]?.message?.content).trim();
    if (!content) {
      throw new OpenRouterProviderError(
        'OpenRouter returned an empty response for this model.',
        502
      );
    }

    return content;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof OpenRouterProviderError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new OpenRouterProviderError(
        'AI request timed out after 45 seconds. Please try again.',
        504
      );
    }
    throw new OpenRouterProviderError(
      error instanceof Error
        ? `Unable to reach OpenRouter: ${error.message}`
        : 'Unable to reach OpenRouter.',
      502
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDb();
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { detail: 'Your session has expired or is invalid. Please sign out and sign in again.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { detail: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const conversationId =
      typeof body.conversation_id === 'string'
        ? body.conversation_id
        : typeof body.conversationId === 'string'
          ? body.conversationId
          : null;
    const requestedModel =
      typeof body.model === 'string' ? body.model.trim() : null;

    if (!message) {
      return NextResponse.json(
        { detail: 'Message is required' },
        { status: 400 }
      );
    }

    let settings = await db.userSettings.findUnique({
      where: { userId: user.id },
    });
    if (!settings) {
      settings = await db.userSettings.create({
        data: {
          userId: user.id,
          aiProvider: 'openrouter',
          aiModel: getDefaultModel(),
          temperature: 0.7,
          maxTokens: 1000,
        },
      });
    }

    const normalizedRequested = requestedModel
      ? normalizeModelId(requestedModel)
      : null;
    const selectedModel =
      (normalizedRequested && isValidModel(normalizedRequested) && normalizedRequested) ||
      normalizeModelId(settings.aiModel) ||
      getDefaultModel();

    const systemPrompt =
      settings.systemPrompt ||
      'You are NOVA AI, a professional general-purpose AI assistant. Answer clearly, explain technical topics accurately, write and debug code, summarize documents, and follow user instructions. Admit uncertainty instead of inventing facts.';

    let conversation = null;
    if (conversationId) {
      conversation = await db.conversation.findFirst({
        where: { id: conversationId, userId: user.id },
      });
    }

    const priorMessages = conversation
      ? await db.message.findMany({
          where: { conversationId: conversation.id },
          orderBy: { createdAt: 'asc' },
          take: 20,
        })
      : [];

    const openRouterMessages: OpenRouterMessage[] = [
      { role: 'system', content: systemPrompt },
      ...priorMessages.map((m) => ({
        role: (m.sender === 'assistant' ? 'assistant' : 'user') as
          | 'assistant'
          | 'user',
        content: m.content,
      })),
      { role: 'user', content: message },
    ];

    console.log('Processing chat message:', {
      conversationId: conversation?.id ?? 'new',
      userId: user.id,
      model: selectedModel,
    });

    const refererOrigin =
      process.env.NEXTAUTH_URL?.trim() ||
      request.nextUrl.origin ||
      'https://nova-ai-assistant-2.onrender.com';

    const aiResponse = await callOpenRouterAI(
      openRouterMessages,
      selectedModel,
      settings.temperature ?? 0.7,
      settings.maxTokens ?? 1000,
      refererOrigin
    );

    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          title:
            message.length > 30 ? `${message.substring(0, 27)}...` : message,
          userId: user.id,
        },
      });
    }

    await db.message.create({
      data: {
        conversationId: conversation.id,
        userId: user.id,
        sender: 'user',
        content: message,
      },
    });

    const aiMessage = await db.message.create({
      data: {
        conversationId: conversation.id,
        userId: user.id,
        sender: 'assistant',
        content: aiResponse,
      },
    });

    await db.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      status: 'done',
      response: aiResponse,
      content: aiResponse,
      message: aiResponse,
      id: aiMessage.id,
      message_id: aiMessage.id,
      conversation_id: conversation.id,
      model: selectedModel,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Chat error:', error);
    const statusCode =
      error instanceof OpenRouterProviderError ? error.statusCode : 500;
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error occurred';

    return NextResponse.json(
      {
        status: 'error',
        error: errorMessage,
        detail: errorMessage,
        content: `⚠️ **Error:** ${errorMessage}`,
      },
      { status: statusCode }
    );
  }
}
