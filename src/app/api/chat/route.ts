import OpenAI from 'openai';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getUserFromRequest } from '@/lib/auth';
import { getDefaultModel, isValidModel, normalizeModelId } from '@/lib/models';
import { ensureDb } from '@/lib/ensure-db';

interface ChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

class OpenAIProviderError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'OpenAIProviderError';
    this.statusCode = statusCode;
  }
}

function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new OpenAIProviderError(
      'OpenAI API key is not configured. Set OPENAI_API_KEY in Render Environment Variables.',
      503
    );
  }

  return new OpenAI({
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL?.trim() || undefined,
    timeout: 45_000,
    maxRetries: 1,
  });
}

async function callOpenAI(
  messages: ChatMessageInput[],
  model: string,
  temperature: number,
  maxTokens: number
): Promise<string> {
  const client = getOpenAIClient();

  try {
    const completion = await client.chat.completions.create({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    });

    console.log('OpenAI completion OK, model:', completion.model || model);

    const content = completion.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new OpenAIProviderError(
        'OpenAI returned an empty response for this model.',
        502
      );
    }

    return content;
  } catch (error) {
    if (error instanceof OpenAIProviderError) {
      throw error;
    }

    if (error instanceof OpenAI.APIConnectionTimeoutError) {
      throw new OpenAIProviderError(
        'OpenAI request timed out after 45 seconds. Please try again.',
        504
      );
    }

    if (error instanceof OpenAI.APIConnectionError) {
      throw new OpenAIProviderError(
        'Unable to reach OpenAI API. Please retry shortly.',
        502
      );
    }

    if (error instanceof OpenAI.APIError) {
      const status = error.status ?? 502;
      const code = error.code ?? '';
      // Never log API keys — log status and code only.
      console.error('OpenAI API error:', { status, code, model });

      if (status === 401) {
        throw new OpenAIProviderError(
          'OpenAI authentication failed. Check that OPENAI_API_KEY is valid.',
          401
        );
      }
      if (status === 429) {
        if (code === 'insufficient_quota') {
          throw new OpenAIProviderError(
            'OpenAI API quota exceeded or billing is not active on your OpenAI account.',
            429
          );
        }
        throw new OpenAIProviderError(
          'OpenAI rate limit reached. Please retry in a moment.',
          429
        );
      }
      if (status === 404) {
        throw new OpenAIProviderError(
          `OpenAI model "${model}" is unavailable for this API key.`,
          502
        );
      }
      throw new OpenAIProviderError(
        error.message || `OpenAI API returned status ${status}.`,
        status >= 500 ? 502 : status
      );
    }

    throw new OpenAIProviderError(
      error instanceof Error ? error.message : 'OpenAI request failed.',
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
        { detail: 'Missing or invalid authorization header' },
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
      typeof body.model === 'string' ? body.model.trim().replace(/^openai\//, '') : null;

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
          aiProvider: 'openai',
          aiModel: getDefaultModel(),
          temperature: 0.7,
          maxTokens: 1000,
        },
      });
    }

    const selectedModel =
      (requestedModel && isValidModel(requestedModel) && requestedModel) ||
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

    const openAiMessages: ChatMessageInput[] = [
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

    const aiResponse = await callOpenAI(
      openAiMessages,
      selectedModel,
      settings.temperature ?? 0.7,
      settings.maxTokens ?? 1000
    );

    // Only create a new conversation once the OpenAI response succeeds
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
      error instanceof OpenAIProviderError ? error.statusCode : 500;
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
