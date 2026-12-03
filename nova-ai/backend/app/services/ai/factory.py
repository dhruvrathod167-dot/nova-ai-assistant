import logging
from app.services.ai.base import AIProvider
from app.services.ai.ollama import OllamaProvider
from app.services.ai.openai import OpenAICompatibleProvider
from app.services.ai.gemini import GeminiProvider
from app.models.models import UserSettings
from app.core.config import settings

logger = logging.getLogger(__name__)


def _is_dummy_key(key: str | None) -> bool:
    """Check if an API key looks like a placeholder or dummy value."""
    if not key:
        return True
    k = key.strip()
    if not k or k in ["123456", "12345678", "test", "dummy", "undefined", "null", "none"]:
        return True
    return False


def _normalize_openai_model(raw_model: str) -> str:
    m = (raw_model or "").strip()
    if m.startswith("openai/"):
        m = m[len("openai/"):]
    # Migrate any legacy OpenRouter free-tier model strings cleanly to gpt-4o-mini
    if not m or ":free" in m or "/" in m:
        return settings.OPENAI_MODEL or "gpt-4o-mini"
    return m


def get_ai_provider(user_settings: UserSettings) -> AIProvider:
    """
    Returns the appropriate AIProvider based on user settings and environment configuration.
    Supports official OpenAI (default), Gemini, and Ollama.
    """
    provider = (user_settings.provider or settings.AI_PROVIDER or "openai").lower().strip()
    if provider == "openrouter":
        provider = "openai"

    model = (user_settings.model or "").strip()
    user_key = (user_settings.api_key or "").strip() or None

    if _is_dummy_key(user_key) or (user_key and user_key.startswith("sk-or-")):
        user_key = None

    if provider == "gemini":
        gemini_key = user_key or (settings.GEMINI_API_KEY.strip() if settings.GEMINI_API_KEY else None)
        target_model = model or settings.GEMINI_MODEL or "gemini-3.5-flash-lite"
        logger.info("Using GeminiProvider: model=%s, has_key=%s", target_model, bool(gemini_key))
        return GeminiProvider(
            base_url=settings.GEMINI_BASE_URL,
            api_key=gemini_key,
            model=target_model,
        )

    if provider == "ollama":
        target_model = model or settings.OLLAMA_MODEL or "llama3"
        logger.info("Using OllamaProvider: base_url=%s, model=%s", settings.OLLAMA_BASE_URL, target_model)
        return OllamaProvider(
            base_url=settings.OLLAMA_BASE_URL,
            model=target_model,
        )

    # Official OpenAI API
    openai_key = user_key or (settings.OPENAI_API_KEY.strip() if settings.OPENAI_API_KEY else None)
    target_model = _normalize_openai_model(model)
    logger.info(
        "Using OpenAICompatibleProvider: base_url=%s, model=%s, has_key=%s",
        settings.OPENAI_BASE_URL,
        target_model,
        bool(openai_key),
    )
    return OpenAICompatibleProvider(
        base_url=settings.OPENAI_BASE_URL,
        api_key=openai_key,
        model=target_model,
    )
