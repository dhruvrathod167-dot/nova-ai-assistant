/**
 * Configured OpenAI models for NOVA AI.
 */

export type OpenAIModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  category: string;
  is_free: boolean;
  supports_images: boolean;
};

export const OPENAI_MODELS: OpenAIModel[] = [
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'OpenAI',
    description: "OpenAI's fast, cost-efficient GPT-4o model",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    description: "OpenAI's flagship multimodal GPT-4o model",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'OpenAI',
    description: "OpenAI's balanced GPT-4.1 mini model",
    category: 'general',
    is_free: false,
    supports_images: true,
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'OpenAI',
    description: "OpenAI's advanced GPT-4.1 reasoning and coding model",
    category: 'coding',
    is_free: false,
    supports_images: true,
  },
];

export const DEFAULT_MODEL =
  process.env.OPENAI_MODEL?.trim().replace(/^openai\//, '') || 'gpt-4o-mini';

export function getAvailableModels(): OpenAIModel[] {
  const models = [...OPENAI_MODELS];
  const envModel = process.env.OPENAI_MODEL?.trim().replace(/^openai\//, '');

  if (envModel && !models.some((m) => m.id === envModel)) {
    models.unshift({
      id: envModel,
      name: envModel,
      provider: 'OpenAI',
      description: 'Configured via OPENAI_MODEL',
      category: 'general',
      is_free: false,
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
  return models[0]?.id || 'gpt-4o-mini';
}

export function getModelById(modelId: string): OpenAIModel | undefined {
  return getAvailableModels().find((m) => m.id === modelId);
}

export function isValidModel(modelId: string): boolean {
  return Boolean(getModelById(modelId));
}

/** Normalize legacy provider-prefixed IDs (e.g. "openai/gpt-4o-mini" -> "gpt-4o-mini"). */
export function normalizeModelId(modelId?: string | null): string {
  if (!modelId || typeof modelId !== 'string') {
    return getDefaultModel();
  }
  const stripped = modelId.trim().replace(/^openai\//, '');
  return isValidModel(stripped) ? stripped : getDefaultModel();
}

export function getModelDisplayName(modelId: string): string {
  return getModelById(modelId)?.name || modelId;
}
