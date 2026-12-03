import logging
from typing import AsyncIterator, Dict, List
import httpx
from fastapi import HTTPException, status
from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AsyncOpenAI,
    AuthenticationError,
    NotFoundError,
    RateLimitError,
)
from app.core.config import settings
from app.services.ai.base import AIProvider

logger = logging.getLogger(__name__)

DEFAULT_OPENAI_MODELS = ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"]


class OpenAICompatibleProvider(AIProvider):
    def __init__(self, base_url: str = None, api_key: str = None, model: str = None):
        raw_base = (base_url or settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
        self.base_url = raw_base
        self.api_key = (
            (api_key.strip() if api_key and api_key.strip() else None)
            or (settings.OPENAI_API_KEY.strip() if settings.OPENAI_API_KEY else None)
        )
        raw_model = (model or settings.OPENAI_MODEL or "gpt-4o-mini").strip()
        if raw_model.startswith("openai/"):
            raw_model = raw_model[len("openai/"):]
        self.model = raw_model or "gpt-4o-mini"
        logger.info(
            "OpenAICompatibleProvider initialized: base_url=%s, model=%s, has_key=%s",
            self.base_url,
            self.model,
            bool(self.api_key),
        )

    def _get_client(self) -> AsyncOpenAI:
        if not self.api_key or not self.api_key.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="OPENAI_API_KEY is missing. Set OPENAI_API_KEY in Render Environment Variables or Settings.",
            )
        clean_key = self.api_key.strip()
        if clean_key.lower() in {"undefined", "null", "none", "test", "dummy"}:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid OPENAI_API_KEY. Configure a valid OpenAI API key.",
            )
        return AsyncOpenAI(
            api_key=clean_key,
            base_url=self.base_url,
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=10.0, pool=10.0),
            max_retries=1,
        )

    async def generate_stream(
        self,
        messages: List[Dict[str, str]],
        system_prompt: str,
        temperature: float,
        max_tokens: int,
    ) -> AsyncIterator[str]:
        client = self._get_client()

        full_messages: List[Dict[str, str]] = []
        if system_prompt and system_prompt.strip():
            full_messages.append({"role": "system", "content": system_prompt.strip()})
        full_messages.extend(messages)

        try:
            stream = await client.chat.completions.create(
                model=self.model,
                messages=full_messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=True,
            )
            async for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                content = getattr(delta, "content", None)
                if content:
                    yield content
        except AuthenticationError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="OpenAI authentication failed. Check that OPENAI_API_KEY is valid.",
            )
        except RateLimitError as e:
            err_msg = str(e)
            detail = (
                "OpenAI API quota exceeded or billing is not active on your OpenAI account."
                if "insufficient_quota" in err_msg
                else "OpenAI rate limit reached. Please retry in a moment."
            )
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=detail)
        except NotFoundError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f'OpenAI model "{self.model}" was not found or is unavailable for this API key.',
            )
        except APITimeoutError:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="OpenAI request timed out. Please try again.",
            )
        except APIConnectionError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"OpenAI API at {self.base_url} is unreachable.",
            )
        except APIStatusError as e:
            logger.error("OpenAI API returned status %s", e.status_code)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"OpenAI API returned status {e.status_code}.",
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Unexpected OpenAI communication error: %s", str(e))
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"OpenAI communication failed: {str(e)}",
            )

    async def generate_embeddings(self, text: str) -> List[float]:
        try:
            client = self._get_client()
            resp = await client.embeddings.create(
                model="text-embedding-3-small",
                input=text,
            )
            if resp.data:
                return list(resp.data[0].embedding)
            return []
        except Exception as e:
            logger.warning("OpenAI embedding generation failed: %s", str(e))
            return []

    async def list_models(self) -> List[str]:
        if not self.api_key:
            return list(DEFAULT_OPENAI_MODELS)
        try:
            client = self._get_client()
            page = await client.models.list()
            gpt_ids = [
                m.id
                for m in page.data
                if m.id.startswith(("gpt-4o", "gpt-4.1", "gpt-4", "o1", "o3", "o4"))
            ]
            ordered = [m for m in DEFAULT_OPENAI_MODELS if m in gpt_ids or not gpt_ids]
            for mid in gpt_ids:
                if mid not in ordered:
                    ordered.append(mid)
            return ordered[:25] if ordered else list(DEFAULT_OPENAI_MODELS)
        except Exception:
            return list(DEFAULT_OPENAI_MODELS)
