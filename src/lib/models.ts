/**
 * Configured OpenRouter models for NOVA AI.
 * Verified against OpenRouter /api/v1/models — do not invent IDs.
 */

export type OpenRouterModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  category: string;
  is_free: boolean;
  supports_images: boolean;
};

export const OPENROUTER_MODELS: OpenRouterModel[] = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'OpenRouter',
    description: "OpenAI's fast, cost-efficient GPT-4o model via OpenRouter",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'openrouter/free',
    name: 'Free Models Router',
    provider: 'OpenRouter',
    description: 'OpenRouter automatic free model router',
    category: 'general',
    is_free: true,
    supports_images: false,
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    name: 'NVIDIA Nemotron 3.5 Lightning (free)',
    provider: 'OpenRouter',
    description: 'Fast free model hosted on OpenRouter',
    category: 'general',
    is_free: true,
    supports_images: false,
  },
  {
    id: 'openai/gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenRouter',
    description: "OpenAI's flagship multimodal GPT-4o model via OpenRouter",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'openai/gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'OpenRouter',
    description: "OpenAI's balanced GPT-4.1 mini model via OpenRouter",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'openai/gpt-4.1',
    name: 'GPT-4.1',
    provider: 'OpenRouter',
    description: "OpenAI's advanced GPT-4.1 reasoning and coding model via OpenRouter",
    category: 'coding',
    is_free: false,
    supports_images: true,
  },
];

const UNPREFIXED_MAP: Record<string, string> = {
  'gpt-4o-mini': 'openai/gpt-4o-mini',
  'gpt-4o': 'openai/gpt-4o',
  'gpt-4.1-mini': 'openai/gpt-4.1-mini',
  'gpt-4.1': 'openai/gpt-4.1',
};

export const DEFAULT_MODEL =
  process.env.OPENROUTER_MODEL?.trim() || 'openai/gpt-4o-mini';

export function getAvailableModels(): OpenRouterModel[] {
  const models = [...OPENROUTER_MODELS];
  const envModel = process.env.OPENROUTER_MODEL?.trim();

  if (envModel && !models.some((m) => m.id === envModel)) {
    models.unshift({
      id: envModel,
      name: envModel,
      provider: 'OpenRouter',
      description: 'Configured via OPENROUTER_MODEL',
      category: 'general',
      is_free: envModel.endsWith(':free') || envModel === 'openrouter/free',
      supports_images: false,
    });
  }

  return models;
}

export function getDefaultModel(): string {
  const models = getAvailableModels();
  if (models.some((m) => m.id === DEFAULT_MODEL)) {
    return DEFAULT_MODEL;
  }
  return models[0]?.id || 'openai/gpt-4o-mini';
}

export function getModelById(modelId: string): OpenRouterModel | undefined {
  return getAvailableModels().find((m) => m.id === modelId);
}

export function isValidModel(modelId: string): boolean {
  return Boolean(getModelById(modelId));
}

export function normalizeModelId(modelId?: string | null): string {
  if (!modelId || typeof modelId !== 'string') {
    return getDefaultModel();
  }
  const trimmed = modelId.trim();
  const mapped = UNPREFIXED_MAP[trimmed] || trimmed;
  return isValidModel(mapped) ? mapped : getDefaultModel();
}

export function getModelDisplayName(modelId: string): string {
  return getModelById(modelId)?.name || modelId;
}

export function sanitizeOpenRouterKey(raw?: string): string | null {
  if (!raw) return null;
  let cleaned = raw
    .replace(/[\r\n]/g, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  // Strip accidental duplicate "Bearer " if pasted directly into env var
  cleaned = cleaned.replace(/^bearer\s+/i, '').trim();
  if (
    !cleaned ||
    ['undefined', 'null', 'none', 'your_openrouter_api_key'].includes(
      cleaned.toLowerCase()
    )
  ) {
    return null;
  }
  return cleaned;
}

export function resolveOpenRouterApiKey(): {
  key: string | null;
  source: string;
} {
  const fromPrimary = sanitizeOpenRouterKey(process.env.OPENROUTER_API_KEY);
  if (fromPrimary) {
    return { key: fromPrimary, source: 'OPENROUTER_API_KEY' };
  }

  const fromAlt = sanitizeOpenRouterKey(process.env.OPENROUTER_KEY);
  if (fromAlt) {
    return { key: fromAlt, source: 'OPENROUTER_KEY' };
  }

  const fromOpenAiVar = sanitizeOpenRouterKey(process.env.OPENAI_API_KEY);
  if (fromOpenAiVar && fromOpenAiVar.startsWith('sk-or-')) {
    return { key: fromOpenAiVar, source: 'OPENAI_API_KEY(sk-or)' };
  }

  return { key: null, source: 'unset' };
}
